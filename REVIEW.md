# Code review

Historical review of the earlier baseline. The current implementation addresses public signup, role/branch authorization and transactional occupancy through the new API. See [RELEASE.md](RELEASE.md) for current behavior, deployment requirements and remaining boundaries.

## Fixed in this refactor

- Student identity, address, Aadhaar and payment records were publicly readable. Student reads now require authentication.
- Deleted admins retained access until their JWT expired. Authentication now checks that the admin exists.
- Student updates and deletes left room availability stale; room moves bypassed capacity checks. Shared occupancy logic now runs on these operations and excludes vacated students.
- Breakfast, lunch and dinner repeated controllers and schemas. Shared implementations preserve existing model names and successful response formats.
- Contact status updates were discarded because status was absent from the schema. Added the field, enum validation and the missing single-contact route.
- Several updates bypassed schema validators or accepted arbitrary update fields/operators. Added validation and allowlists.
- Fee generation used check-then-create queries, creating race failures and repeated room lookups. It now populates room amounts and uses unique upserts, handles duplicate insert races, validates billing periods and skips future joiners.
- Payment updates accepted negative or excessive amounts. Added range checks.
- Memory uploads were unlimited. Added size and MIME limits (MIME metadata is not content verification).
- Invalid IDs and validation failures returned 500, and handlers exposed internal errors. Added shared error classification and safe server error responses.
- The HTTP listener started before database readiness. Startup now waits, uses an explicit billing timezone, and handles shutdown.

## Remaining decisions and limitations

- **High: public admin signup.** `/admin/signup` still lets anyone create an administrator. Decide whether to use invitations, a bootstrap-only account or an operator-created account before exposing this server publicly. Existing signup behavior is retained.
- **High: authorization model.** Every authenticated admin can manage all records, including other admins. `adminId` is metadata rather than an enforced tenant boundary. Decide whether this is one shared hostel or separate hostels before adding owner filters that could hide existing records.
- **High: concurrent occupancy writes.** Capacity checks and student writes span multiple documents. Simultaneous admissions can still exceed capacity. Strict enforcement requires transactional allocation with a shared room write and retry logic on a replica set, plus reconciliation of existing room/student data. The refactor corrects sequential operations but does not claim atomic allocation.
- Room bed-count changes validate existing occupancy and refresh availability. Concurrent admissions and room edits still need transactional coordination. Direct status updates are supported for compatibility.
- Student deletion leaves historical fee references; room deletion is blocked while any student refers to it. Define archival and retention rules before introducing cascades.
- Fee generation bills only currently active students; historical backfills for vacated students need a defined billing policy. Partial-month proration is not implemented.
- List endpoints lack pagination. Login, signup and public contact submission lack rate limiting. CORS remains permissive for existing clients. Configure these for deployment.
- Phone fields remain numeric in student/payment schemas for existing data compatibility. Migrating to strings would preserve leading zeros and international formats.
- Existing database records and indexes have not been migrated or repaired. Existing contact documents receive the default on hydration, but stored status backfills require a migration if queried directly.
- Dependency versions were not upgraded or audited against a registry. No live MongoDB integration, load, or end-to-end deployment test was run.
- `src/models/blog.model.js` is an empty unused placeholder; retained rather than inventing a blog feature.

The workspace already contained uncommitted changes when this review began. Those changes were used as the working baseline; secrets in `.env` were not read or modified.
