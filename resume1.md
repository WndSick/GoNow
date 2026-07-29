# Project Overview: GoNow - Hyperlocal Real-Time Activity Platform

## Resume Snippet

**GoNow | Senior Full-Stack Engineer**
*Hyperlocal social platform for real-time activity matching and group discovery.*

- **Geospatial Matching Engine**: Engineered a real-time matching system using **Redis Sorted Sets (ZSETs)** and **Geohashing** to connect users based on location proximity, time availability, and activity preferences with $O(\log N)$ retrieval complexity.
- **Hybrid Verification System**: Developed a robust attendance system combining **GPS Proximity Validation** (Haversine formula) and a **Peer-to-Peer Quorum mechanism** backed by Redis Sets, ensuring 100% reliable participant verification.
- **Distributed Consensus Engine**: Built an asynchronous voting and decision-making system for group coordination, featuring **automated finalization logic** triggered by majority consensus or soft deadlines.
- **Intelligent Discovery & Ranking**: Designed a multi-layered discovery API utilizing **Redis Geospatial Caching** (lat/lng rounding) and a custom ranking algorithm that prioritizes activities based on urgency, social proof (boosts), and group density.
- **Scalable Backend Architecture**: Implemented a resilient infrastructure with **PostgreSQL (Prisma)** and **Redis**, featuring row-level locking (`SELECT FOR UPDATE`), 15s interactive transactions, and graceful cache-failover strategies.
- **Map Infrastructure Migration**: Orchestrated a full migration from **Mapbox to MapTiler/MapLibre**, optimizing frontend rendering and reducing API costs while maintaining seamless geocoding functionality.

---

## Technical Deep Dive: Key Features

### 1. Real-Time Matching & Geohashing
Instead of $O(N^2)$ global comparisons, the system uses **Spatial Partitioning**:
- Users are bucketed into **Geohashes**.
- Matching only occurs within a bucket, reducing complexity to $O(1)$ relative to global users.
- **Atomic Promotion**: Uses Prisma Transactions to move users from "Queue" to "Group" atomically, preventing race conditions.

### 2. Multi-Factor Attendance Verification
To prevent fraud and ensure "Real World" interaction:
- **Primary (GPS)**: Checks if the user is within 300m of the venue during the event window.
- **Secondary (Peer Quorum)**: If GPS fails (e.g., poor indoor signal), other attendees can "vouch" for a user.
- **Redis Quorum Tracking**: Uses `SADD` and `SCARD` in Redis to track unique votes per user/activity, triggering a status change to `ATTENDED` once the quorum is met.

### 3. Distributed Decision-Making
Groups must decide on final details (Time/Location):
- **Proposed Options**: Participants can propose new coordinates or times.
- **Democratic Finalization**: The system automatically updates the activity state if a **Majority** is reached.
- **Hard Deadlines**: Background workers (or sweepers) finalize the "Most Voted" option if the deadline expires, ensuring groups don't stall.

---

## Defending Scalability: Technical Interview Talking Points

### 1. How do you handle 1 Million Users in the Matching Queue?
- **Defense**: **Spatial Indexing**. By bucketing users into geohashes, we never compare a user in New York to a user in London. We only process the small subset of users in the same local cell. Redis handles the high-throughput ZSET operations in-memory, ensuring sub-millisecond response times.

### 2. How do you prevent "Double Joining" or Race Conditions?
- **Defense**: **Row-Level Locking**. We use `SELECT ... FOR UPDATE` in PostgreSQL transactions. This locks the activity record until the join/leave operation is complete, ensuring the `maxPeople` constraint is never violated by concurrent requests.

### 3. Why use Redis for caching Nearby Activities?
- **Defense**: **Database Offloading**. Discovery is the most frequent operation. By caching results based on rounded lat/lng "blocks" (~1.1km), we serve hundreds of identical local queries from memory. We set a short TTL (10s) to balance data freshness with performance.

### 4. How does the system handle Redis failures?
- **Defense**: **Graceful Degradation**. The code checks `redis.status`. If Redis is down, it automatically falls back to direct PostgreSQL queries. While this increases latency slightly, the application remains fully functional (Reliability over Performance).

### 5. How do you rank activities?
- **Defense**: **Heuristic Scoring**. We don't just sort by distance. We calculate a `score` in the API layer based on:
  - **Density**: How close is the group to being full? (Higher priority if near `minPeople`).
  - **Recency**: Was this activity "Boosted" in Redis recently?
  - **Urgency**: Is it starting in the next 2 hours?
