# GoNow: Project Progress & Architecture Report

This document provides a comprehensive analysis of the **GoNow Hyperlocal Activity Platform** codebase. It outlines the current state of development, breaks down the internal flows of key systems (chat and matchmaking), lists Redis caching details, evaluates current implementations, highlights limitations, and details the steps required to complete and deploy the project to AWS.

---

## 1. Project Overview & Progress Status

The GoNow platform is designed as a hyperlocal, real-time activity coordination service. The codebase is organized into three primary layers:

1. **Backend (`/backend`)**: A TypeScript & Express.js application backed by Prisma ORM (PostgreSQL) and Redis (for queuing, caching, and rate limiting).
2. **Client SDK (`/client-sdk`)**: A typed SDK that encapsulates HTTP requests to the backend endpoints, serving as a clean integration layer for client applications.
3. **Frontend (`/frontend`)**: A Next.js (App Router) web application utilizing TailwindCSS, shadcn/ui components, MapLibre/MapTiler for maps, and Socket.io-client for chat.

### Feature Completion Matrix

| Component | Feature | Status | Notes |
| :--- | :--- | :--- | :--- |
| **Auth** | User signup/login & token generation | **Done** | Basic email/password authentication using bcrypt and JWT. |
| **Activities** | Hyperlocal discovery & CRUD | **Done** | Bounding box spatial queries and distance ranking. |
| **Commitment** | Escrow deposit & forfeiture | **Partial** | Prisma transactions mock locking/releasing funds; no actual payment integration. |
| **Check-In** | GPS check-in & Peer validation | **Done** | Uses geodesic distance checks and Redis-backed peer voting quorum. |
| **Chat** | Real-time Group Chat | **Done (With Bugs)** | Real-time chat via Socket.io. Messages are persisted in PostgreSQL. |
| **Matching** | Instant/Flexible matching queue | **Incomplete** | Matching API and Redis queue logic are built, but the backend background workers are not scheduled/triggered, and the UI uses mock timers. |
| **Decisions** | Option proposing, voting & consensus | **Incomplete** | Consensus engine built in service layer but bypassed by controllers; routing configuration is broken. |

---

## 2. Chatting System Flow

The group chatting system allows members of a formed activity group to message each other in real-time.

```mermaid
sequenceDiagram
    participant Client as Frontend (ChatBox)
    participant Server as Express & Socket.io Server
    participant DB as PostgreSQL (Prisma)

    Note over Client, Server: Room Initialization
    Client->>Server: HTTP GET /activity/:id/messages
    Server->>DB: Fetch historical messages
    DB-->>Server: Return messages (with User details)
    Server-->>Client: Load historical messages in UI
    Client->>Server: Socket.io Emit "joinRoom" { activityId }
    Server->>Server: Join socket to socket-room "activity:{id}"

    Note over Client, DB: Real-Time Message Exchange
    Client->>Server: Socket.io Emit "sendMessage" { activityId, message, userId }
    Server->>DB: Message.create({ activityId, userId, content })
    DB-->>Server: Message saved
    Server->>Server: Broadcast to room "activity:{id}"
    Server-->>Client: Socket.io Broadcast "message" { id, content, userId, userName, createdAt }
```

### Flow Breakdown
1. **Mounting & Loading History**: 
   When the [ChatBox](file:///c:/Users/anish/Desktop/GoNow/frontend/src/components/chat-box.tsx) component is mounted, it fetches the message history using `GET /activity/:id/messages`. The API returns an array of messages with user structures containing `{ id, name, trustScore }`.
2. **Establishing Connection**:
   The frontend connects to the Socket.io server and emits the `joinRoom` event with the `activityId`. The server maps this to a room ID and adds the client socket to it.
3. **Sending a Message**:
   When a user submits a message, the client emits `sendMessage` with `{ activityId, message, userId }`.
4. **Persistence**:
   The backend socket handler creates a record in the `Message` table in PostgreSQL.
5. **Real-time Broadcast**:
   The backend retrieves the sender's details and broadcasts a `message` event containing the raw message properties and the sender's username to everyone in the room.

### ⚠️ Critical Socket.io Chat Bug
In [socketServer.ts](file:///c:/Users/anish/Desktop/GoNow/backend/src/sockets/socketServer.ts#L40-L48), the broadcasted payload maps the user's name but omits the `userId` in the inner user object:
```typescript
io.to(activityRoom(activityId)).emit("message", {
  id: savedMessage.id,
  activityId,
  content: message,
  userId,
  userName: savedMessage.user.name, // Emitted at top-level
  createdAt: savedMessage.createdAt,
});
```
The frontend [chat-box.tsx](file:///c:/Users/anish/Desktop/GoNow/frontend/src/components/chat-box.tsx#L47-L58) maps this payload as:
```typescript
setMessages((prev) => [
  ...prev,
  {
    id: msg.id,
    content: msg.content,
    userId: msg.userId,
    createdAt: msg.createdAt,
    user: { name: msg.userName } // Note: 'id' is missing inside 'user'!
  }
]);
```
However, the UI renders messages aligned to the right (sender) or left (others) based on this comparison:
```typescript
msg.user.id === user?.id
```
Because `msg.user.id` is `undefined` for incoming socket messages, **all real-time messages are rendered on the left in gray boxes, even if sent by the current user**. The message only aligns properly to the right after the user refreshes the page and it is loaded from the REST API database query.

---

## 3. Live Matchmaking System Analysis

The matchmaking system is designed to automatically pair users in close proximity who share similar activity preferences and time availability.

### Why the Live Matching System is NOT Working

1. **Disconnected Frontend Logic**:
   In [page.tsx](file:///c:/Users/anish/Desktop/GoNow/frontend/src/app/match/page.tsx#L11-L33), the matchmaking screen calls `GoNowAPI.match.joinQueue` (which adds the user to the queue in Redis), but immediately mocks the outcome using a static `setTimeout`:
   ```typescript
   setTimeout(() => {
     setIsSearching(false);
     alert("Match found! Check your notifications.");
   }, 3000);
   ```
   The client does not request `GoNowAPI.match.findMatches` nor does it maintain a persistent socket connection to await a pairing decision.
2. **Missing Queue Trigger**:
   When a user hits `/match/queue`, the backend simply writes their matching payload into a Redis Sorted Set (using `zadd`). There is no automated hook or trigger that fires `findMatches` when the queue updates.
3. **Unused Background Worker Queues**:
   The backend defines BullMQ queues (`matchingQueue`, `reminderQueue`, `recoveryQueue`) and initializes workers in [workers.ts](file:///c:/Users/anish/Desktop/GoNow/backend/src/jobs/workers.ts), but **nothing in the entire backend code actually adds jobs to these queues**. Therefore, the background worker threads sit idle, and the matchmaking engine never triggers scheduled sweeps.

---

## 4. Redis Caching & Time-To-Live (TTL)

Redis is utilized throughout the backend for rate limiting, active queues, activity boosting, caching nearby searches, and validating check-in votes.

| Cache Key / Pattern | Data Structure | Purpose | TTL | Code Location |
| :--- | :--- | :--- | :--- | :--- |
| `nearby:${lat.toFixed(2)}_${lng.toFixed(2)}:${radiusKm}:${statusStr}` | `String` (JSON) | Caches nearby activities for users in similar geo blocks. Coordinates are rounded to 2 decimal places (~1.1km) to protect privacy and group cache hits. | **10 seconds** | [activity.service.ts](file:///c:/Users/anish/Desktop/GoNow/backend/src/services/activity.service.ts#L462) |
| `match:${activityType}:${geohash}` | `Sorted Set` | The matchmaking queue. Members are stringified user data, and the score is the availability `startTime` timestamp. | **1 hour** (3600s) | [matching.service.ts](file:///c:/Users/anish/Desktop/GoNow/backend/src/services/matching.service.ts#L45) |
| `boosted_activities` | `Set` | Stores IDs of activities that are close to reaching the minimum participant threshold (`minPeople - 1`). | **10 minutes** (600s) | [execution.service.ts](file:///c:/Users/anish/Desktop/GoNow/backend/src/services/execution.service.ts#L160) |
| `checkin_votes:${activityId}:${targetUserId}` | `Set` | Stores the IDs of users who have validated a participant's check-in to prevent voter fraud. | **24 hours** (86400s) | [checkin.service.ts](file:///c:/Users/anish/Desktop/GoNow/backend/src/services/checkin.service.ts#L93) |
| `ratelimit:${url}:${userId_or_IP}` | `String` (Counter) | Stores the request counter for the Express rate limiter middleware. | **Dynamic** (Passed as `windowSeconds`) | [rateLimiter.ts](file:///c:/Users/anish/Desktop/GoNow/backend/src/middleware/rateLimiter.ts#L14) |

---

## 5. Codebase Strengths (Done Properly)

- **Clean Decoupled Architecture**: Routes map directly to Controllers, which delegate all query and logic computations to Services. Models are cleanly abstracted using Prisma.
- **Robust Geolocation Queries**: The bounding box calculation (`boundingBoxKm`) combined with Haversine distance computations (`distanceKm`) provides a robust database-agnostic solution for hyperlocal matching.
- **Transactional Consistency**: High-stakes operations, such as locking commitments, forming temporary groups, and executing peer check-in quorums, use Prisma transactions (`prisma.$transaction`) to prevent dirty reads and race conditions.
- **Strict Payload Validations**: All incoming payloads are validated using schemas defined via **Zod**, preventing SQL injections or malformed parameter structures.
- **Fallback Configurations**: Critical service dependencies (e.g., Redis down) have graceful fallbacks (e.g. bypass caching, directly form a single-user group in matchmaking, or bypass rate-limiting check) to prevent the server from crashing.

---

## 6. Current Limitations & Code Vulnerabilities

1. **Unauthenticated Websockets**:
   The Socket.io server does not hook into a JWT verification handshake. Any client can connect, join any activity room, and broadcast messages by supplying an arbitrary `userId` in the WebSocket payload.
2. **Bypassed Decision Engine**:
   The file [decision.routes.ts](file:///c:/Users/anish/Desktop/GoNow/backend/src/routes/decision.routes.ts) is an orphaned route file with broken imports. The actual voting endpoints are mounted under `activityRouter` but they point to controllers that read/write directly to the database. They bypass the consensus mechanics (majority logic, time deadlines, participant verification) coded in [decision.service.ts](file:///c:/Users/anish/Desktop/GoNow/backend/src/services/decision.service.ts).
3. **Mock Payment Integration**:
   The commitment system locks funds purely as database state (`HELD`, `REFUNDED`, `FORFEITED`) without integrating a payments gateway (e.g., Stripe, Adyen).
4. **Development Auth Stub**:
   The token validation middleware is named `authStub` and falls back to a hardcoded JWT secret `"super-secret-jwt-key"`, which is insecure for production environments.

---

## 7. How to Complete the Project Before Deploying to AWS

Before deploying GoNow to AWS, the following technical tasks must be completed to ensure a secure, scalable, and fully functional production application.

### Phase 1: Code Fixes & Integration (Local Sandbox)

#### 1. Implement Live Matchmaking
*   **Websocket matchmaking notification**: Set up a socket connection in `/match` screen.
*   **Trigger matches on queue join**: Modify `addToQueueHandler` to automatically call `findMatches` in the background, or schedule matching queue workers in BullMQ when a member joins the queue.
*   **Socket Emit**: When `findMatches` forms a group, emit a socket event (`matchSuccess`) to the matched user rooms, prompting them to redirect to the new activity room.

#### 2. Secure Websockets (JWT Authentication)
*   Add a Socket.io middleware to verify the JWT token passed in the socket handshakes:
    ```typescript
    io.use((socket, next) => {
      const token = socket.handshake.auth.token;
      // verify token, attach user to socket.data
    });
    ```

#### 3. Align Decision Router with Business Logic
*   Refactor `proposeDecisionHandler` and `finalizeDecisionHandler` in the controllers to use the services defined in [decision.service.ts](file:///c:/Users/anish/Desktop/GoNow/backend/src/services/decision.service.ts) (`proposeOption`, `voteOption`, `finalizeDecision`) to enforce strict consensus logic and participant validation.

#### 4. Fix real-time chat payload matching
*   Update the backend socket `sendMessage` emitter in [socketServer.ts](file:///c:/Users/anish/Desktop/GoNow/backend/src/sockets/socketServer.ts) to emit `userId` inside the nested `user` object (`user: { id: savedMessage.userId, name: savedMessage.user.name }`) to align with the client UI renderer comparison criteria.

---

### Phase 2: Dockerization & Production Configs

1.  **Configure Docker Containers**:
    Create a `Dockerfile` for the backend and frontend, and a root `docker-compose.yml` to define multi-container setup containing:
    *   Express Server Container
    *   Next.js App Container
    *   PostgreSQL Database Container
    *   Redis Cache Container
2.  **Externalize Secrets**:
    Configure AWS Systems Manager Parameter Store or AWS Secrets Manager to handle production secrets (`DATABASE_URL`, `REDIS_URL`, `JWT_SECRET`, `MAPTILER_API_KEY`). Ensure node uses environment variables without hardcoded default values.

---

### Phase 3: Infrastructure Setup on AWS

```mermaid
graph TD
    User([End User]) -->|HTTPS / WSS| ALB[AWS Application Load Balancer]
    ALB -->|Sticky Sessions| ECS[AWS ECS Fargate Cluster]
    ECS -->|Read/Write| RDS[(AWS RDS PostgreSQL)]
    ECS -->|PubSub / Queue / Cache| Cache[(AWS ElastiCache Redis)]
    Next[Next.js Frontend] -->|Static Hosting| Amplify[AWS Amplify / CloudFront]
```

#### 1. Database & Cache
*   **Database**: Provision an **AWS RDS PostgreSQL** instance. Run `npx prisma migrate deploy` in your CI/CD pipeline to deploy schema migrations.
*   **Queue & Cache**: Set up an **AWS ElastiCache Redis** server.

#### 2. Scalable WebSocket Hosting (ECS Fargate)
*   Deploy the backend container on **AWS ECS (Fargate)**.
*   Place the container tasks behind an **AWS Application Load Balancer (ALB)**.
*   **CRITICAL**: Because WebSockets require persistent connections:
    *   Enable **Sticky Sessions** (Session Affinity) on the ALB target group.
    *   Configure a **Redis Adapter** for Socket.io (`socket.io-redis`) in the backend code. This allows socket instances running on different ECS containers to synchronize and broadcast messages to each other's clients.

#### 3. Static Hosting
*   Deploy the Next.js frontend to **AWS Amplify** or build and host on AWS S3 bucket distributed globally via **Amazon CloudFront**.

#### 4. CI/CD Pipeline
*   Use **GitHub Actions** or **AWS CodePipeline** to lint the TypeScript code, run automated tests, compile assets, build Docker images, push them to **AWS ECR (Elastic Container Registry)**, and trigger an ECS service update.
