# Community Hub Backend (Node.js + Express + TypeScript)

Converted from the Django multi-tenant backend (`backend-repo.zip`) to Node.js + Express + TypeScript with zero Docker requirement.

## Quick Start (No Docker)
1. Install dependencies:
   ```bash
   npm install
   ```
2. (Optional) Copy `.env.example` to `.env` and adjust values:
   ```bash
   cp .env.example .env
   ```
3. Start the server (builds TypeScript and runs `dist/server.js`):
   ```bash
   npm run start
   ```
   Or for hot-reload during development:
   ```bash
   npm run dev
   ```

The server listens on `http://localhost:8000` by default and automatically creates the first community (`BOOTSTRAP_*` env vars) with admin phone `9800000001` (`+919800000001`).

Until an SMS provider is connected, OTP codes and invite codes are printed to the server console logs.

## Endpoints
- `GET /health/`
- `GET /api/community/`
- `POST /api/auth/otp/request/`
- `POST /api/auth/otp/verify/`
- `POST /api/token/refresh/`
- `GET/POST /api/invites/`
- `POST /api/invites/preview/`
- `POST /api/invites/redeem/`
- `POST /api/invites/:id/revoke/`
- `POST /api/invites/:id/relation/`
- `GET /api/members/?q=`
- `GET /api/members/:id/`
- `GET/PATCH /api/me/`
- `GET /api/tree/?root=&up=&down=`
- `POST /api/me/minor-children/`
- `GET/POST /api/feed/`
- `PATCH/DELETE /api/feed/:id/`
- `POST /api/feed/:id/react/`
- `GET /api/feed/:id/reactions/`
- `GET /api/notifications/`
- `POST /api/notifications/read-all/`
- `GET /api/admin/dashboard/`
- `GET/PATCH /api/admin/settings/`
- `GET /api/admin/pending/`
- `POST /api/admin/pending/:id/:decision/`
- `GET /api/admin/members/`
- `POST /api/admin/members/:id/:action/`
- `POST /api/admin/import/`
- `GET /api/admin/disputes/`
- `POST /api/admin/disputes/:id/resolve/`

## Local Storage Note
To run immediately without Docker or PostgreSQL setup, data is persisted to `data/db.json` (zero native dependencies). When you are ready for Docker/PostgreSQL later, swap `src/config/db.ts` for Prisma/Drizzle + PostgreSQL.
