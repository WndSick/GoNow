# GoNow Architecture Overview

This project is a Hyperlocal Activity Coordination Platform structured into a clean multi-layer architecture.

## Folder Structure

```
root/
├── backend/          # API Server
│   ├── src/          # Node.js + Express + Prisma backend
│   ├── prisma/       # Database schemas & migrations
│   ├── .env          # Backend specific secrets and environment vars
│   └── package.json  # Backend dependencies and scripts
│
├── client-sdk/       # API Integration Layer
│   ├── src/          # TypeScript fetch wrapper and service hooks
│   └── README.md     # SDK documentation and usage guide
│
└── frontend/         # (Future) UI App
```

### 1. Backend (`/backend`)
Contains the core business logic, matching engine, and Prisma ORM configurations for PostgreSQL and Redis.
To run the backend independently:
```bash
cd backend
npm install
npm run dev
```

### 2. Client SDK (`/client-sdk`)
A fully typed API client wrapping all backend endpoints. It handles standardizing fetch requests, token interception, and ensuring `success/data/error` structures match the frontend expectations. This SDK should be used by the upcoming frontend app via `process.env.NEXT_PUBLIC_API_URL`.
