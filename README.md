# Transaction-Safe Virtual Wallet API

Backend-focused virtual wallet project built with **Node.js, TypeScript, Express, PostgreSQL, Redis and Docker**.

The project demonstrates financial backend concerns beyond basic CRUD: atomic balance updates, transaction history, idempotency keys, concurrency-aware transfers, JWT authentication and integration tests. A lightweight React/Vite frontend is included only as a demo client.

## Why It Matters

This API models the kinds of problems backend teams face in payment and wallet systems:

- Prevent duplicate financial operations when clients retry requests.
- Keep balances consistent under concurrent deposits and transfers.
- Use PostgreSQL transactions and row-level locks for critical money movement.
- Retry transient PostgreSQL transaction failures such as deadlocks or serialization errors.
- Validate request contracts at the API boundary.

## Tech Stack

| Area | Technologies |
| --- | --- |
| Backend | Node.js, TypeScript, Express |
| Database | PostgreSQL 16 |
| Cache / infra support | Redis 7 |
| Auth / validation | JWT, bcrypt, Zod |
| Tests | Jest, Supertest |
| Local environment | Docker, Docker Compose |
| Demo UI | React, Vite |

## Key Backend Features

- JWT-based registration/login flow with password hashing.
- User accounts created with an initial zero balance.
- Deposits and account-to-account transfers.
- Transaction history for incoming and outgoing transfers.
- Zod validation for request bodies and route params.
- PostgreSQL transaction wrapper with rollback on failure.
- `SELECT ... FOR UPDATE` row locking in transfer account reads.
- Idempotency-key table used by deposit and transfer endpoints.
- Retry helper for retryable PostgreSQL errors: `40001`, `40P01`, `55P03`.
- Redis-backed rate-limit middleware on auth and transaction write endpoints, skipped when `ENVIRONMENT=test`.

## Architecture Overview

```txt
Route -> Middleware -> Controller -> Service -> Repository -> PostgreSQL
```

Controllers keep HTTP handling thin. Services own business rules and transaction orchestration. Repositories isolate SQL. Middleware handles authentication, authorization, validation and errors.

## Critical Backend Logic

- **Deposits:** run inside a PostgreSQL transaction, require an `Idempotency-Key`, update balance and persist a successful transaction record.
- **Transfers:** run inside a PostgreSQL transaction, lock both account rows in deterministic ID order, check funds, update both balances and write the transaction record.
- **Idempotency:** duplicate deposit keys return the saved completed response; duplicate or conflicting in-flight keys are rejected to avoid double processing.
- **Retries:** transaction wrappers retry only known transient PostgreSQL failures with exponential backoff and jitter.

## Demo

### Wallet Demo

Lightweight frontend for manually testing deposits, transfers, transaction history and balance updates.

![Wallet demo](./docs/images/wallet-demo.png)

### Mini Technical Lab

Small checks that make backend behavior visible: idempotency, conflicting repeated keys and concurrent deposits.

![Mini Technical Lab](./docs/images/technical-lab.png)

### Tests Running in Docker

Integration tests running inside the Dockerized backend environment.

![Tests passing](./docs/images/tests-passing.png)

## Running With Docker

```bash
docker compose up --build
```

| Service | URL / Port |
| --- | --- |
| Backend API | `http://localhost:3000` |
| Frontend demo | `http://localhost:5173` |
| PostgreSQL | `localhost:5432` |
| PostgreSQL tests | `localhost:5433` |
| Redis | `localhost:6379` |

Docker Compose starts:

- `backend` on port `3000`
- `frontend` on port `5173`
- `postgres:16-alpine`
- `postgres_tests` on port `5433`, mapped to PostgreSQL's internal `5432`
- `redis:7-alpine`

## Running Tests

The backend uses Jest and Supertest for API/integration coverage.

```bash
cd backend
npm install
npm test
```

When the Docker services are running, the same test command can be executed inside the backend container:

```bash
npm run test:docker
```

Test runs should use `ENVIRONMENT=test` so the rate limiter is bypassed and the test database configuration is used.

Covered behavior includes registration/login, accounts, deposits, transfers, validation errors, idempotency handling, concurrent requests and deadlock-oriented transfer scenarios.

<details>
<summary>API Overview</summary>

Base URL: `http://localhost:3000`

| Method | Endpoint | Auth | Notes |
| --- | --- | --- | --- |
| `POST` | `/api/user/register` | No | Creates user and account |
| `POST` | `/api/user/login` | No | Returns JWT |
| `GET` | `/api/user/all` | Yes | Lists users |
| `DELETE` | `/api/user/:userId` | Admin | Soft-deletes user |
| `GET` | `/api/account/me` | Yes | Current user's account |
| `GET` | `/api/account/user/:userId` | Admin | Account by user ID |
| `GET` | `/api/account/account/:accountId` | Admin | Account by account ID |
| `POST` | `/api/transaction/deposit` | Yes | Requires `Idempotency-Key` |
| `POST` | `/api/transaction/transfer/:accountId` | Yes | Requires `Idempotency-Key` |
| `GET` | `/api/transaction/myOutgoing` | Yes | Current user's outgoing transfers |
| `GET` | `/api/transaction/myIncoming` | Yes | Current user's incoming transfers |
| `GET` | `/api/transaction/outgoing/:accountId` | Admin | Outgoing transfers by account |
| `GET` | `/api/transaction/incoming/:accountId` | Admin | Incoming transfers by account |

</details>

<details>
<summary>Environment Variables</summary>

Backend variables used by the code:

```env
PORT=3000
JWT_SECRET=
PG_HOST=
PG_DATABASE=
PG_TEST_HOST=
PG_TESTDATABASE=
PG_USERNAME=
PG_PASSWORD=
PG_PORT=5432
ENVIRONMENT=
REDIS_HOST=
REDIS_PORT=6379
```

Frontend demo:

```env
VITE_API_URL=http://localhost:3000/api
```

</details>

## Project Structure

```txt
.
+-- backend/              # Express API, services, repositories, tests
+-- frontend/             # Lightweight React/Vite demo client
+-- docker-compose.yaml   # Backend, frontend, PostgreSQL, test PostgreSQL and Redis
+-- README.md
```
