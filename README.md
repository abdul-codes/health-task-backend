# MedicTask API

Backend API for **MedicTask**, a healthcare task-management platform for hospital teams. It covers staff accounts and admin approval, patients and medical history, task assignment and tracking, and notifications.

- **Mobile client:** https://github.com/abdul-codes/health-task-mobile

---

## Features

- **Authentication** — register, login, refresh token, logout, and `GET /me`. Passwords are hashed with bcrypt; the API issues a short-lived JWT access token plus a refresh token (sent as an httpOnly cookie).
- **Admin approval workflow** — new accounts are created unapproved; admins list pending users, approve or reject them, and view user statistics.
- **Role-based access control** — four roles (`ADMIN`, `DOCTOR`, `NURSE`, `LABTECH`) enforced per route with `authenticateUser`, `authorizeAdmin` and `authorizeRoles(...)` middleware.
- **Patients** — create, list, fetch, update and delete patients (update/delete are admin-only), plus a dropdown endpoint and staff-to-patient access checks.
- **Medical history** — per-patient timeline of events (diagnosis, prescription, lab result, vital signs, allergy, surgery, vaccination, emergency, admission, discharge) with severity and file attachments.
- **Tasks** — create tasks against a patient, assign/unassign staff, update status through `PENDING → IN_PROGRESS → COMPLETED / CANCELLED`, set priority (`LOW`–`CRITICAL`) and due dates; `my-tasks` and `created-by-me` views.
- **Notifications** — in-app notifications with read/unread state, Expo push tokens, and transactional email via Nodemailer.
- **API hardening** — request validation (`express-validator`), rate limiting, gzip compression, centralized error handler and CORS.

---

## Tech Stack

| Layer | Technology |
| --- | --- |
| Runtime / language | Node.js, TypeScript |
| Web framework | Express |
| Database | PostgreSQL via Prisma ORM |
| Auth | JWT (access + refresh), bcryptjs |
| Validation | express-validator |
| Notifications | expo-server-sdk (Expo push), Nodemailer, Socket.IO helper |
| Security / ops | express-rate-limit, compression, CORS |
| Deployment | Vercel (`vercel.json`) |

---

## Project Structure

```
src/
├── controller/      # request handlers (auth, users, patients, tasks, notifications)
├── middleware/      # auth/role guards, error handler, rate limiter, async wrapper
├── routes/          # Express routers mounted under /api/*
├── utils/           # JWT helpers, email, OTP, push notifications, socket, file upload
├── validation/      # express-validator schemas per resource
└── index.ts         # app entry point
prisma/
├── schema.prisma    # data model
└── migrations/      # SQL migrations
```

---

## Data Model

| Model | Purpose |
| --- | --- |
| `User` | Staff account: role, department, approval state (`isApproved`, `approvedBy`, `approvedAt`), optional Expo push token |
| `Patient` | Patient record with room number, medical record notes, creator, assigned staff |
| `Task` | Assigned clinical task with status, priority, due date, optional patient |
| `MedicalHistory` | Patient timeline event with type, severity, description and attachments |
| `MedicalAttachment` | File attached to a medical-history event (document, image, video, audio, X-ray, scan) |
| `Notification` | User notification with read state |
| `Department` | Hospital department a user belongs to |

---

## API Overview

All routes are prefixed with `/api`. Routes below call `authenticateUser` unless marked **Public**.

### Auth — `/api/auth`

| Method | Path | Access |
| --- | --- | --- |
| `POST` | `/register` | Public |
| `POST` | `/login` | Public |
| `POST` | `/refresh` | Public (refresh cookie) |
| `POST` | `/logout` | Public (clears refresh cookie) |
| `GET` | `/me` | Authenticated |

### Users — `/api/users`

All routes require authentication.

| Method | Path | Notes |
| --- | --- | --- |
| `GET` | `/` | List users |
| `GET` | `/dropdown` | Lightweight list for assignment dropdowns |
| `GET` | `/userprofile` | Current user's profile |
| `PUT` | `/userprofile` | Update profile |
| `PUT` | `/password` | Change password |
| `DELETE` | `/account` | Delete own account |
| `GET` | `/pending` | Admin only |
| `PUT` | `/approve/:userId` | Admin only |
| `DELETE` | `/reject/:userId` | Admin only |
| `GET` | `/statistics` | User counts / stats |
| `POST` | `/push-token` | Save Expo push token |

### Patients — `/api/patients`

All routes require authentication.

| Method | Path | Access |
| --- | --- | --- |
| `POST` | `/` | Authenticated |
| `GET` | `/` | Authenticated |
| `GET` | `/dropdown` | Authenticated |
| `GET` | `/:id` | Authenticated |
| `PUT` | `/:id` | Admin |
| `DELETE` | `/:id` | Admin |
| `POST` | `/:id/medical-history` | Authenticated |
| `GET` | `/:id/medical-history` | Authenticated |
| `PUT` | `/:patientId/medical-history/:id` | Authenticated |
| `DELETE` | `/:patientId/medical-history/:id` | Authenticated |

### Tasks — `/api/tasks`

All routes require authentication.

| Method | Path | Access |
| --- | --- | --- |
| `GET` | `/my-tasks` | Assigned to current user |
| `GET` | `/created-by-me` | Created by current user |
| `GET` | `/` | Authenticated |
| `GET` | `/:id` | Authenticated |
| `POST` | `/` | `ADMIN`, `DOCTOR` |
| `PUT` | `/:id` | Authenticated |
| `DELETE` | `/:id` | `ADMIN`, `DOCTOR`, `NURSE` |
| `POST` | `/:id/assign` | `ADMIN`, `DOCTOR`, `NURSE` |
| `POST` | `/:id/unassign` | `ADMIN`, `DOCTOR`, `NURSE` |
| `PATCH` | `/:id/complete` | Authenticated |
| `PATCH` | `/:id/status` | Authenticated |

### Notifications — `/api/notifications`

| Method | Path | Access |
| --- | --- | --- |
| `GET` | `/` | Authenticated |
| `PATCH` | `/:id/read` | Authenticated |
| `PATCH` | `/read/all` | Authenticated |

---

## Getting Started

### Prerequisites

- Node.js 18+
- A PostgreSQL database (Neon, Supabase, or local)

### Setup

```bash
git clone https://github.com/abdul-codes/health-task-backend.git
cd health-task-backend
npm install

# Create .env with the variables below, then:
npx prisma generate
npx prisma migrate deploy   # or: npx prisma db push (fresh local DB)

npm run devs                # ts-node-dev hot reload, PORT (default 8000)
```

Build and run the compiled server:

```bash
npm run build
npm start
```

### Environment Variables

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection string (used by Prisma) |
| `PORT` | Server port (default `8000`) |
| `ACCESS_TOKEN_SECRET` | Secret for signing access JWTs |
| `REFRESH_TOKEN_SECRET` | Secret for signing refresh JWTs |
| `EMAIL_USER` | SMTP user for Nodemailer |
| `EMAIL_PASS` | SMTP password for Nodemailer |
| `FRONTEND_URL` | Allowed frontend origin / links |

### Scripts

| Command | Description |
| --- | --- |
| `npm run devs` | Hot-reload dev server (`ts-node-dev`) |
| `npm run dev` | Dev server with `nodemon` |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm start` | Run the compiled server |
| `npm test` | Run the Vitest suite (no database or SMTP needed) |

### Tests

```bash
npm test
```

Vitest covers the security-critical pieces without needing a database:

- **JWT helpers** — access token payload and 30-minute expiry, refresh token payload and 30-day expiry, and rejection when verified with the wrong secret.
- **OTP / reset tokens** — 6-digit OTP range and format, 64-char hex reset tokens, uniqueness.
- **Auth middleware** — missing token → 401, forged/expired token → 401, deleted user → 401, successful auth attaches `req.user`, and database failures → 500.
- **Role guards** — `authorizeAdmin` and `authorizeRoles` allow listed roles and return 403 otherwise.
- **Patient access rules** — admins bypass the lookup, doctors can access patients they created or are assigned to, nurses/labtechs only assigned patients, and `checkPatientAccess` throws a 403 `AppError`.
- **Request validation** — registration password policy (length, upper, lower, digit, special character), email and name checks, login validation.

---

## Deployment

The repo includes `vercel.json` for Vercel's Node serverless runtime (`src/index.ts`). Configure the environment variables above in the Vercel project, then run `npx prisma migrate deploy` against the production database.

---

## Related Projects

- [MedicTask Mobile](https://github.com/abdul-codes/health-task-mobile) — React Native / Expo client for this API.
