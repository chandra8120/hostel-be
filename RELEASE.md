# Hostel Manager release

The API and sibling React frontend are upgraded together. Do not deploy one side against the old API. Implementation does not modify `.env`, run a data migration, send email, create production accounts or publish a production service.

## What is included

| Area | Delivered behavior |
| --- | --- |
| Identity | Public administrator signup disabled. CLI-created owner. Owner-created managers and staff. Password hashing, expiring JWTs, password-change session revocation, login throttling. |
| Branches | Owner-controlled branches; every business query includes organization and branch. Staff must have explicit branch access. Branch selector clears and refetches the displayed workspace. |
| Residents | Admission, profile editing, room transfer, named bed assignments, notice period and checkout. Transactions coordinate room updates, admissions and transfers. Directory omits Aadhaar, address and photos. Detailed identity access requires manager/owner. |
| Billing | Current-room monthly rent, idempotent fee generation, separate admission fee balance, partial payments, retry-safe payment IDs, append-only receipt records and printable receipts. Zero-rent fees are immediately paid. |
| Checkout | Releases bed, invalidates student portal access, preserves records and quotes deposit refund/payable from outstanding admission/monthly fees plus deductions. Checkout does not transfer cash or mark balances paid. |
| Reports | Monthly recorded collections, operating expenses, net cash flow, outstanding balances, occupancy, open complaints and active deposit liability. CSV student/payment/expense exports escape spreadsheet formulas. |
| Daily operations | Complaints and resolution notes, expiring announcements, weekly meals, next-day meal opt-outs and kitchen headcount estimates, visitor arrival/departure, leave requests/approvals/returns. |
| Admissions | Opt-in published hostel pages with facilities, HTTPS photos, contact details and a public enquiry form; staff follow-up statuses. Enquiries do not reserve a bed. |
| Student portal | Separate browser session, per-student password, own fees, payments, receipts, announcements, menu, complaints, meal opt-outs and leave requests. No administrator API access. |
| Reminders | Deduplicated monthly email reminder outbox, explicit send action, delivery status, configuration status and sanitized failures. SMTP required. |
| Mobile/language | Responsive management screens, English/Telugu navigation and common form labels. Descriptive help text and backend errors remain English. PWA manifest, branded icons, offline connection screen. API/private records are never cached by the service worker. |
| Operations | Liveness/readiness, production CORS/secret validation, non-root Docker image, encrypted backup utility, guarded recovery utility, legacy migration dry-run and index CLI. |

## Business rules to review before launch

- `totalAmount` is the **one-time admission/opening fee**, not monthly rent. Monthly rent comes from the assigned room. Do not enter the same charge twice. Older records need the owner's review of this accounting interpretation before migration.
- Fee generation bills active residents for a whole calendar month and skips future joiners. No partial-month proration, backfill for departed residents or automatic offline-month recovery. Scheduler checks the current month daily at 00:05 in `TZ` and at startup; use Generate for explicit historical periods. Historical generation uses current active residents and current rent, not a historical tariff ledger.
- Payment rows record money received by the office. `online` is a manually verified method, not a payment gateway. No UPI transfer, card processing or bank webhook is simulated.
- Checkout produces a settlement calculation. Deposit collection/refund cash movements and deduction accounting require external reconciliation; they are not included in collections/net cash flow. Admission/monthly dues remain payable until payments are recorded. Deposit liability shown is for active residents; the checkout record retains departed residents' settlement quote.
- Payment/fee/student history cannot be deleted through the application. Corrections/refunds need an explicit audited adjustment feature before handling such cases through the product. Do not edit financial records directly during normal operations.
- Meal cancellation is allowed tomorrow through the next 30 days, using the branch-wide configured billing timezone. It changes meal estimates and never reduces rent.
- Rate limits are per API instance/IP. Configure a shared gateway limit before horizontal scaling. Do not enable Express `trust proxy` without configuring trusted proxies for your deployment.
- Lists currently load a branch's records, with client-side search/pagination. Large hostels will need server pagination, streaming exports and aggregate report queries. Reminder dispatch processes up to 50 queued emails per click; uncertain `sending` messages need provider-log reconciliation, not automatic retries.
- WhatsApp/SMS, online payment gateways and a custom production domain need provider accounts, credentials and a separate integration/deployment step. They are not enabled by this release.

## Existing data upgrade

1. Stop writes during migration. Take a verified backup and retain the old application artifact.
2. Use an Atlas/replica-set database; the upgraded API refuses standalone MongoDB.
3. Set `MIGRATION_OWNER_PHONE`, `MIGRATION_BRANCH_SLUG` and branch name/address. `npm run migrate` is a dry-run and reports inconsistent balances, over-capacity rooms, missing references and duplicate active phone numbers. Resolve all problems first. The migration deliberately assigns **all unscoped legacy records/admins to one shared organization**, with the selected existing admin as owner and other admins as staff. For separate legacy hostels, prepare a custom mapping instead.
4. Review which legacy staff should retain access. Run `npm run migrate -- --apply` only after accepting that mapping. The migration transaction assigns scope and beds, seeds historical opening payment receipts, then replaces the old global room-number index with branch-local uniqueness.
5. Run `npm run indexes` while writes remain stopped, then start the upgraded API and frontend together. Confirm branch visibility, balances, room occupancy and receipt totals. Existing JWTs remain accepted only where account scope/role/session version permit; reset passwords to revoke them.
6. The new menus use `/menus`; legacy meal documents are not automatically imported. Existing PhonePe images/contact messages remain in the database/backup but their old routes return 410 after authentication. Re-enter needed weekly menus and handle old inquiries/attachments using your archive. No legacy data is deleted.

## New installation

Set `MONGODB_URI`, strong `JWT_SECRET`, `TZ` and `CORS_ORIGINS` using `.env.example`. Run `npm ci`, `npm run indexes`, then provide `OWNER_NAME`, `OWNER_PHONE` and `OWNER_PASSWORD` to `npm run bootstrap`. Remove the bootstrap password from your environment afterward. Sign in, create a branch in Settings, add rooms, then register residents. Managers set each student's portal password from their profile. Published branch pages use `/hostel/<slug>`; student access uses `/student`.

## Hosting

Backend: deploy this Dockerfile or use Node 24 with `npm ci --omit=dev` as the build command and `npm start` as the start command. Supply environment variables through the hosting secret manager. `PORT` defaults to 4000. Route HTTPS to the process, use `/ready` for readiness and `/health` for liveness, and retain process logs without request bodies/tokens. Production requires a random JWT secret of at least 32 characters and `CORS_ORIGINS` containing exact HTTPS frontend origins with no trailing slash. MongoDB must use credentials, restricted network access and transactions. Create indexes as a release step, not on every production startup.

Frontend: in `../hostel-frontend`, set `VITE_API_URL` to the backend HTTPS origin, run `npm ci` and `npm run build`, publish `dist` on a static host with SPA rewrites. `_redirects` supports Netlify-style hosting and `vercel.json` supplies Vercel rewrites. Do not serve `sw.js` with a long-lived cache header. The API must remain separately deployed; Sites/static hosting does not run this Express/MongoDB backend.

Keep the last known-good frontend/backend artifacts and a pre-migration backup together. Test a rollback in staging before promoting database changes; old releases do not understand branch scope/bed indexes.

The existing Git baseline tracks `.env` and `node_modules`. Ignoring them does not remove already tracked files. Before publishing a repository, remove those paths from tracking, rotate any credentials ever committed, and review the resulting commit. This implementation intentionally leaves the user's Git index untouched. Docker packaging excludes these paths.

## Backup and recovery

`npm run backup` uses `MONGODB_URI` and a base64 32-byte `BACKUP_KEY`. It takes a transaction snapshot of all non-system collections and writes an AES-256-GCM encrypted file under ignored `backups/`. Keep the encryption key in a separate secret manager and copy encrypted snapshots to separate storage. The utility holds the snapshot in memory; use your database platform's scheduled backup/PITR facilities for large datasets and automated retention.

To rehearse recovery, set `RESTORE_FILE`, the matching `BACKUP_KEY` and a **separate** `RESTORE_URI` whose database is named `hostel_restore_<unique-name>`. `npm run restore` authenticates/decrypts the complete backup before inserting documents, refuses non-empty targets, and never drops or overwrites a database. Recreate indexes with the recovery URI assigned to `MONGODB_URI` for the index command, then verify counts, identity access, balances and receipts before intentionally switching the application connection. A failed restore may leave a partial recovery database; use a new empty target for a retry.

## Verification commands

- Backend: `npm test`, `npm run check`.
- Optional real transactions: set `MONGOD_BINARY` to a local `mongod` executable and run `npm run test:replica`. It owns a separate loopback replica set on an available ephemeral port under `.work/test-mongodb`, verifies the server's data path, uses a unique `hostel_test_` database and drops only that test database. It never reads `.env`.
- Alternatively set `MONGODB_TEST_URI` explicitly to a unique loopback `hostel_test_` database with replica-set support and run `node --test test/integration.test.js`. The suite refuses other URI shapes.
- Frontend: `npm test`, `npm run build`. Native config loading (`--configLoader native`) is available on Node 24 when sandboxed package directories cannot accept Vite's temporary config bundle.

Production publication, real SMTP delivery, mobile installation and browser layout need verification in the chosen live environment. Automated DOM tests and a production bundle are not a substitute for those checks.
