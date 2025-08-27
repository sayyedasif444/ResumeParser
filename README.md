# Resume-Helper

UI-only app with separate Node backend. Uses existing auth from `auth-builder` via token validation.

Setup:

1) Backend
- Copy `Resume-Helper/backend/.env.example` to `.env` and set values
- Ensure Postgres is running and `DATABASE_URL` points to a database
- Start: `cd Resume-Helper/backend && npm i && npm run dev`

2) Frontend
- Copy `Resume-Helper/frontend/.env.example` to `.env`
- Start: `cd Resume-Helper/frontend && npm i && npm run dev`

Auth
- Obtain tokens by logging into `auth-builder` and store the `accessToken` in browser storage. The frontend login form calls `auth-builder` directly.

Endpoints
- POST `/api/analyze` (auth) multipart form with `file` (pdf) and `jobDescription`
- GET `/api/analyses` (auth) list of insights
