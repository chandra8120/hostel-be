# Current API

All paths are relative to the backend origin. JSON bodies use `Content-Type: application/json`. Administrator requests use `Authorization: Bearer <token>` and branch business endpoints additionally use `X-Branch-Id: <branch-id>`. Omitting that header uses the administrator's first assigned branch. The server verifies organization/branch membership independently of the client. Student tokens never grant admin access.

| Access | Endpoints |
| --- | --- |
| Public | `GET /health`, `GET /ready`, `POST /admin/login`, `POST /portal/login`, `GET /public/hostels/:slug`, `POST /public/hostels/:slug/admissions` |
| Admin, no branch selected | `GET /admin/me`, `GET /branches`, `POST /admin/password` |
| Owner | `POST /branches`, `PATCH /branches/:id`, `GET/POST /admin`, `PATCH/DELETE /admin/:id`, `POST /admin/:id/reset-password`, `GET /audit` |
| Branch admin | `GET /students`, `GET /rooms`, `GET /rooms/:id`, `GET /rooms/beds`, `GET /rooms/status/:status`, `GET /fees`, `GET /fees/pending`, `GET /fees/student/:studentId`, `GET /payments`, `GET /payments/:id/receipt` |
| Branch manager/owner | `GET/PATCH /students/:id`, `POST /students`, `POST /students/:id/portal-access`, `POST /students/:id/notice`, `POST /students/:id/checkout`, `POST /rooms`, `PATCH/DELETE /rooms/:id`, `POST /fees/generate`, `POST /payments` |
| Branch manager/owner | `GET/POST /expenses`, `GET /reports?month=11&year=2026`, `GET /exports/students`, `GET /exports/payments`, `GET /exports/expenses`, `GET /reminders`, `POST /reminders/queue`, `POST /reminders/send`, `GET /admissions`, `PATCH /admissions/:id` |
| Branch admin | `GET/POST /complaints`, `PATCH /complaints/:id`, `GET /notices`, `GET /menus`, `GET /meal-opt-outs?date=2026-11-18`, `GET/POST /visitors`, `POST /visitors/:id/checkout`, `GET/POST /leaves`, `PATCH /leaves/:id` |
| Branch manager/owner | `POST /notices`, `DELETE /notices/:id`, `PUT /menus/:day` |
| Student | `GET /portal/me`, `POST /portal/password`, `GET /portal/fees`, `GET /portal/payments`, `GET /portal/payments/:id/receipt`, `GET /portal/notices`, `GET /portal/menus`, `GET/POST /portal/complaints`, `GET/POST /portal/meal-opt-outs`, `DELETE /portal/meal-opt-outs/:id`, `GET/POST /portal/leaves` |

## Key contracts

- Admin login: `{ "phone": "9876543210", "password": "..." }` returns `{ token, user }`.
- Hostel registration: `POST /admin/signup` accepts `{ name, phone, password, branchName, address, branchPhone? }` and returns 201 after creating the owner and first private branch together. For local testing, set `ALLOW_LOCAL_HOSTEL_SIGNUP=true`. Production registration returns 403 until a verified signup flow is available.
- Student login: `{ "phone": "9876543210", "password": "..." }` returns `{ token, passwordChangeRequired }`. Include `"branch": "main-hostel"` when signing in through a hostel-specific link, which is required if the phone number matches multiple portal accounts. New student registration uses the registered phone number as the initial password for up to 48 hours. An owner or branch manager can issue a random temporary password with `POST /students/:id/portal-invite`, which revokes the student's previous sessions.
- First login: when `passwordChangeRequired` is true, the token permits `POST /portal/password/setup` with `{ password, confirmPassword }` or `POST /portal/password/defer`. Setup replaces the temporary password. Deferring returns a portal token subject to the temporary password's expiry. From the portal, `POST /portal/password` accepts `{ currentPassword, password }` and returns a replacement token after changing the password. Checkout revokes portal access.
- Create branch: `{ name, slug, address, phone, published, facilities: [], photos: [], noticeDays, paymentInstructions }`. Only published branches appear publicly.
- Create staff: `{ name, phone, password, role: "manager"|"staff", branchIds: [] }`. Permission update takes `{ role, branchIds }` and revokes old sessions.
- Register student: `{ name, phone, address, adharCard, photo?, email?, payType: "cash"|"online", totalAmount, paidAmount?, dueAmount?, deposit?, dateOfJoining, roomId, bedNo? }`. If paid is omitted, total minus due is recorded as the opening payment; if both are omitted, paid is zero. Total is the one-time admission fee. Bed defaults to the first available. No photo is required. Identity details are omitted from the directory.
- Student edit accepts profile/room/bed fields; admission fee and deposit cannot change after registration. Use payments to change balances. Do not submit `vacate`; use notice/checkout APIs.
- Record payment: `{ studentId, feeId?, amount, method: "cash"|"bank"|"online", reference?, requestId }`. Omit `feeId` for the admission balance. Amount is incremental; reuse a requestId only to retry the **same** request. A changed payload with a reused ID returns 409. Returns the payment/receipt record.
- Generate fees: `{ month, year }`, numeric calendar month/year. Repeated generation inserts no duplicates. Scope is the selected branch.
- Notice: `{ expectedVacateDate }`. Returns the configured notice days and short-notice indication.
- Checkout: `{ deductions, note? }`. Returns `{ summary, student }`; summary contains deposit, outstanding, deductions, refund and payable. This is a settlement quote, not a cash transfer.
- Expense: `{ title, category, amount, date, note? }`; categories: rent/electricity/groceries/salary/maintenance/other.
- Complaint: `{ studentId, title, description, category }`; student portal ignores external student IDs and uses the signed-in student. Status updates use open/in-progress/resolved and optional resolution.
- Notice: `{ title, message, expiresAt? }`. Menu: `{ breakfast, lunch, dinner }` at weekday monday–sunday.
- Live student notices use WebSocket `/portal/notice-socket` on the API host. The client sends its student session token as the first JSON message. It receives notice IDs for its own branch and retrieves notice content through the normal authenticated API. Notices remain available from `GET /portal/notices` after reconnecting. WebSocket fan-out is local to one backend instance.
- Meal opt-out: `{ date: "YYYY-MM-DD", meal: "breakfast"|"lunch"|"dinner" }`, tomorrow through the next 30 days. Duplicate submissions are idempotent.
- Visitor: `{ studentId, name, phone, purpose }`; checkout records current departure time.
- Leave: `{ studentId, reason, from, until }` (student portal supplies its own studentId); pending → approved/rejected, approved → returned.
- Admission: public `{ name, phone, email?, joiningDate?, message }`; follow-up statuses new/contacted/accepted/closed. No bed is reserved.

## Errors and retention

401 means missing, expired or revoked authentication; 403 means valid identity without permission; 404 means record unavailable in this scope; 409 means allocation/idempotency/state conflict. Schema/input errors are 400. Errors do not expose server internals. Rate-limited endpoints return 429 and Retry-After.

Financial history is append-only. Student DELETE, fee DELETE and the old cumulative `PATCH /fees/:id/pay` return 409. Authenticated legacy `/contact`, `/phonepay`, `/break-fast`, `/lunch`, `/dinner` return 410; use admissions/payments/menus. Existing archived documents are not deleted.
