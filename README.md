# Hostel backend

Local testing kosam step-by-step guide: [Local verification flow](LOCAL-VERIFICATION-FLOW.md) — setup, demo values, screen navigation, expected balances, student portal, checkout and a manual test checklist.

**Current release:** see [RELEASE.md](RELEASE.md) for the upgraded branch/role/bed/payment APIs, frontend setup, migration, backup and deployment instructions. The older structure notes below describe the previous baseline; legacy contact/PhonePe/meal routes are retired by the current router. The fee scheduler now runs daily at 00:05 for current-month catch-up.

Express and Mongoose API. Requires Node.js 20+ and MongoDB.

## Setup

1. Run `npm install`.
2. Copy `.env.example` to `.env` and set a strong JWT secret and your MongoDB URI.
3. Run `npm run dev` or `npm start`.
4. Run `npm run check` and `npm test` to validate changes. On PowerShell systems that block npm.ps1, use `npm.cmd`.

## Structure

Application code lives in `src/`. Tests, development scripts, package files and environment files stay at the project root. Run npm commands from the project root so dotenv loads `.env`.

- `src/app.js`: HTTP middleware and routes, importable without connecting to MongoDB.
- `src/server.js`: environment loading, database connection, monthly scheduler and graceful shutdown.
- `src/config/`: validated environment settings and database connection helpers.
- `src/jobs/`: startup fee check and monthly cron scheduling.
- `src/routes/`: endpoint registration, authentication and ID validation.
- `src/controllers/`: request and response handling; shared meal CRUD lives in `src/controllers/shared/`.
- `src/services/`: fee generation and room occupancy rules.
- `src/models/`: database schemas; meal schemas share a schema factory, preserving existing collections.
- `src/middleware/`: JWT authentication, validation and error responses.
- `src/utils/`: small reusable helpers.
- `test/`: offline regression tests; these do not access your configured database.

Existing route prefixes remain `/contact`, `/students`, `/rooms`, `/break-fast`, `/admin`, `/phonepay`, `/lunch`, `/dinner`, and `/fees`. Student reads now require a Bearer token because they include identity and payment information. Image uploads accept PNG, JPEG and WebP up to 2 MiB. JSON requests are limited to 1 MiB. Contact status accepts `pending` or `resolved`.

Monthly fee generation uses the configured timezone (default Asia/Kolkata), runs after database connection and at 00:05 on the first day of the month, and uses unique student/month/year upserts. The fee payment endpoint sets the cumulative paid amount, rather than adding a payment. The unique fee index must exist in MongoDB before running multiple application instances.

See [REVIEW.md](REVIEW.md) for remaining deployment and data integrity concerns.

`src/server.js` is the executable entry point. It validates configuration, connects to MongoDB, checks monthly fees, schedules the job, then opens the HTTP listener. SIGINT and SIGTERM stop the job, close HTTP connections and disconnect MongoDB, with a ten-second shutdown deadline. Invalid configuration or startup failure exits with a nonzero status. `src/app.js` only configures Express; importing it does not start a listener, database connection or scheduler.
