# Hostel Manager release implementation

This release extends both existing repositories. Existing uncommitted changes and `.env` are preserved.

## Scope

- Organization and branch isolation; owner/manager/staff permissions; CLI owner bootstrap.
- Transactional bed allocation, transfers, student edits, notice and checkout with deposit settlement.
- Monthly fees, append-only partial payments, printable receipts and reminder outbox.
- Reports and CSV exports, expenses, admissions, complaints, notices, menus, meal opt-outs, visitors and leave.
- Student login and self-service portal; English/Telugu navigation; installable, privacy-preserving PWA.
- Deployment examples, migration dry-run, backup/restore guidance and automated regression checks.

## Deployment dependencies

MongoDB must support transactions (Atlas or a replica set). Existing data must be inspected and migrated with the supplied CLI before production. SMTP delivery needs operator-provided SMTP settings. WhatsApp/SMS and online payment gateways need provider accounts and are not represented as active integrations. Publication needs a real backend/database deployment and selected hosting destination; no production data is modified by implementation or offline tests.

## Verification

Verified on 2026-11-17:

- Backend offline suite: 15 passed; integration entry is skipped unless an explicit test URI is supplied.
- Real MongoDB 7.0 replica-set suite: 10 passed (parent plus nine scenarios), including concurrency, branch/role isolation, payment idempotency, portal access, checkout, credential revocation, migration dry-run/apply and encrypted backup/recovery. Only generated loopback test databases were used and dropped.
- Frontend: 20 passed in the actual sibling checkout; production build passed.
- Backend production dependency audit and full frontend audit: zero reported vulnerabilities after patched backend dependencies were installed.
- Backend syntax check passed.
- 43 frontend files applied; a content comparison confirms staging and the sibling checkout match. Original modified frontend files are retained under ignored `.work/frontend-before`.

No production migration, account bootstrap, SMTP delivery, external payment, repository publication or hosting deployment was performed. Browser layout/mobile installability still need a real browser check in staging. Hosting/account details were requested; they are not available in the session. See `RELEASE.md` for exact operational/accounting limits and launch steps.
