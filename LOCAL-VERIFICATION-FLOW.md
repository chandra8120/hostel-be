# Hostel Manager — Local Verification Flow

Prepared: 17 November 2026  
Audience: owner, manager, staff and local tester  
Scope: backend + frontend local verification; deployment ee document lo cheyatledu.

Ee guide ni order lo follow avvu. Prathi section lo **Steps** chesi, **Expected result** match ayyindo check cheyyi. Demo kosam separate database use cheyyi; real student identity details enter cheyaku.

## 1. Complete application flow

```mermaid
flowchart TD
    A[Select fresh demo database or migrate existing data] --> B[Start backend and frontend]
    B --> C[Owner login]
    C --> D[Create branch and staff]
    D --> E[Add rooms]
    E --> F[Register student and allocate bed]
    F --> G[Generate monthly fees]
    G --> H[Record partial payment and print receipt]
    H --> I[Student portal and daily operations]
    I --> J[Reports and remaining payments]
    J --> K[Notice and checkout]
    K --> L[Confirm bed release and portal access revoked]
    D --> M[Publish hostel enquiry page]
    M --> N[Public enquiry]
    N --> O[Admission follow-up]
```

## 2. Prerequisites and folder locations

| Item | Requirement |
| --- | --- |
| Node.js | Node 24.15+ for this frontend toolchain; tested with Node 24 |
| Database | MongoDB Atlas or a running local replica set; standalone MongoDB saripodu |
| Backend folder | `D:\CHANDRA-BE\hostel\hostel-backend` |
| Frontend folder | `D:\CHANDRA-BE\hostel\hostel-frontend` |
| Backend URL | `http://localhost:4000` |
| Frontend URL | `http://localhost:3000` |
| Shell | PowerShell; use `npm.cmd` if `npm.ps1` is blocked |

Rendu terminals open unchali: okati backend ki, inkokati frontend ki.

### Fresh database vs existing data

| Situation | Follow this path |
| --- | --- |
| New, empty demo database | Sections 3–5 lo configuration, indexes and owner bootstrap follow avvu |
| Old hostel records/admins already unnayi | First [Existing data upgrade](RELEASE.md#existing-data-upgrade) follow avvu; owner bootstrap existing accounts kosam kaadu |
| Only automated verification kavali | Section 20 follow avvu; generated test database UI demo database kaadu |

Existing-data migration mundu backup avasaram. `npm.cmd run migrate` dry-run matrame. `--apply` data/indexes change chesthundi; migration mapping review chesaka use cheyyali. Default migration all unscoped legacy records ni one organization ki assign chesthundi.

## 3. Backend configuration — fresh demo database

Backend folder lo `.env` already unte overwrite cheyaku. New setup ayithe `.env.example` ni reference ga teesukoni required values set cheyyi.

```dotenv
MONGODB_URI=<your-separate-demo-Atlas-or-replica-set-URI>
JWT_SECRET=<a-long-random-secret>
PORT=4000
TZ=Asia/Kolkata
NODE_ENV=development
CORS_ORIGINS=http://localhost:3000
```

Local replica set already running unte URI example:

```text
mongodb://127.0.0.1:27017/hostel_local_demo?replicaSet=rs0
```

`rs0` example matrame; mee replica-set actual name use cheyyi. Ee URI local MongoDB ni install/start/initiate cheyadu. Atlas ayithe mee separate demo database URI use cheyyi.

**Expected result:** URI demo database ki point avvali; real production database ki kaadu. Secret/connection string ni screenshots or bug reports lo include cheyaku.

## 4. Install dependencies and create indexes

Terminal 1:

```powershell
Set-Location D:\CHANDRA-BE\hostel\hostel-backend
npm.cmd ci
npm.cmd run indexes
```

**Expected result:** `Declared indexes created` message ravali. Connection/index error vasthe fix chesi next step ki vellu.

Existing records unte migration instructions first follow avvu; new branch/bed unique indexes old inconsistent data valla fail avvachu.

## 5. Create the first owner — fresh installation only

Public signup disabled. Owner account backend CLI nunchi create cheyyali.

Same backend terminal lo:

```powershell
$env:OWNER_NAME = 'Demo Owner'
$env:OWNER_PHONE = '9000000001'
$ownerSecurePassword = Read-Host 'Choose owner password (10+ characters)' -AsSecureString
$ownerCredential = New-Object System.Management.Automation.PSCredential('owner', $ownerSecurePassword)
$env:OWNER_PASSWORD = $ownerCredential.GetNetworkCredential().Password
try {
    npm.cmd run bootstrap
} finally {
    Remove-Item Env:OWNER_PASSWORD -ErrorAction SilentlyContinue
    Remove-Variable ownerCredential, ownerSecurePassword -ErrorAction SilentlyContinue
}
```

Phone demo example matrame; use a dedicated test number. Password minimum 10 characters, maximum 72 UTF-8 bytes. Password ni remember/store securely; guide lo default password ledu.

**Expected result:** Owner-created message ravali. Same phone already exists ani vasthe existing account/migration path check cheyyi; repeatedly bootstrap cheyaku.

## 6. Start both applications

### Terminal 1 — backend

```powershell
Set-Location D:\CHANDRA-BE\hostel\hostel-backend
npm.cmd run dev
```

**Expected result:** MongoDB connection successful; server port 4000 lo running.

Health checks browser lo open cheyochu:

- `http://localhost:4000/health` → `{"status":"ok"}`
- `http://localhost:4000/ready` → `{"ready":true}`

### Terminal 2 — frontend

```powershell
Set-Location D:\CHANDRA-BE\hostel\hostel-frontend
npm.cmd ci
npm.cmd run dev
```

Development default backend `http://localhost:4000`. Override kavali ante frontend `.env.development.local` lo:

```dotenv
VITE_API_URL=http://localhost:4000
```

Environment change chesaka frontend restart cheyyi.

Open **http://localhost:3000**. Owner phone and step 5 password tho sign in avvu.

**Expected result:** Fresh owner ki branches lekapothe Settings open avvali. Existing migrated owner ki assigned branch workspace open avvali.

## 7. Create a branch

**Screen:** Settings → Create a branch (`/settings`)

| Field | Demo value |
| --- | --- |
| Name | Sunrise Demo Hostel |
| Public page slug | `sunrise-demo` |
| Address | Demo address, Hyderabad |
| Phone | Dedicated test contact number |
| Description | Local verification hostel |
| Facilities | `Wi-Fi, Drinking water, Study area` |
| Notice days | `30` |
| Payment instructions | Contact the office to confirm payment details |
| Publish hostel enquiry page | Enable only for the enquiry test |
| Photo URLs | Optional; HTTPS URLs, one per line |

Save cheyyi. Top branch selector lo Sunrise Demo Hostel select ayyindo confirm cheyyi.

**Expected result:** Branch list lo record kanipinchali. Published page path `/hostel/sunrise-demo`. Slug portal login ki kuda use avuthundi.

## 8. Create manager and staff accounts

**Screen:** Settings → Create staff account

Create two dedicated test accounts with different phones/passwords:

| Role | Allowed branch | Check |
| --- | --- | --- |
| Manager | Sunrise Demo Hostel | Students/rooms/fees/reports manage cheyagalagali |
| Staff | Sunrise Demo Hostel | Complaints/visitors/leaves manage cheyagalagali; owner settings/financial mutations access undakudadhu |

Allowed branches lo one or more select cheyochu. Windows multi-select lo Ctrl key use cheyochu.

**Expected result:** Staff table lo accounts kanipinchali. Owner → Manage access nunchi role/branch permissions change or password reset cheyochu. Changes/reset old staff sessions ni revoke chesthayi.

Different browser/incognito window lo role checks cheyyi. Owner session ni main window lo continue cheyochu.

## 9. Add two rooms

**Screen:** Rooms → Add room (`/rooms`)

| Field | Room A | Room B |
| --- | --- | --- |
| Room number | `101` | `102` |
| Floor | `0` | `1` |
| Total beds | `1` | `2` |
| Sharing capacity | `1` | `2` |
| Monthly rent | `5000` | `5000` |
| Facilities | Wi-Fi | Wi-Fi, Study table |

**Expected result:** Rooms list lo two rooms kanipinchali. Beds screen lo total 3 free beds undali. Availability active bed assignments nunchi calculate avuthundi.

Optional validation: same branch lo Room 101 malli create cheyyadaniki try cheyyi → reject avvali. Sharing beds kanna ekkuva petti try cheyyi → reject avvali.

## 10. Register a student

**Screen:** Students → Add student (`/add-student`)

| Field | Demo value |
| --- | --- |
| Full name | Demo Student A |
| Phone | `9000000011` or another dedicated test number |
| Aadhaar | `000000000000` — synthetic test input only |
| Photo URL | Leave blank |
| Permanent address | Demo address |
| Room | `101` |
| Date of joining | Today's date |
| Total fee | `1000` |
| Due amount | `800` |
| Security deposit | `3000` |
| Email | Optional; your controlled test inbox for reminder verification |
| Payment method | Cash |

**Accounting meaning:** Total fee is one-time admission/opening charge. Monthly rent is separate. This example implies an opening admission payment of `1000 - 800 = 200`.

**Expected result:**

- Student directory lo Demo Student A active ga undali.
- Beds screen lo Room 101 / Bed 1 assigned avvali.
- Room 101 full/occupied avvali.
- Admission due `800`, paid `200`, deposit tracked `3000` undali.
- Payments lo opening receipt `200` kanipinchali.
- Directory lo full Aadhaar/address/photo display avvakudadhu.
- Photo blank aina registration success avvali.

Deposit `3000` entry cash receipt ni create cheyadu. Deposit collection/refund movement external ga reconcile cheyyali.

### Capacity rejection

Room 101 full ayyaka another student ni UI lo assign cheyalemu: available-room dropdown nunchi adi remove avvali. Concurrent/API attempts kuda capacity exceed cheyakunda reject avvali. Automated replica tests ee race condition ni cover chesthayi.

## 11. Edit profile and transfer room

**Screen:** Students → Demo Student A → Manage

1. Profile lo name/address/email edit chesi save cheyyi.
2. Room `102`, Bed `2` select/enter chesi save cheyyi.
3. Beds screen open cheyyi.

**Expected result:** Room 101 / Bed 1 free avvali. Room 102 / Bed 2 same student ki assign avvali. Active student count 1 ga undali. Admission balance change avvakudadhu.

Admission fee/deposit ni registration tarvatha profile edit tho change cheyalemu. Payment balance update kosam Payments flow use cheyyali.

## 12. Generate monthly fees and record partial payment

**Screen:** Fees (`/fees`) → Generate monthly fees

1. Current month and year select cheyyi. Joining date future lo undakudadhu.
2. Generate cheyyi.
3. Same month/year malli Generate cheyyi.

**Expected result:** Student ki one monthly fee `5000` undali. Second generation duplicate create cheyakudadhu. Backend startup/daily scheduler already current fee generate chesi unte first manual click kuda zero new records ani ravachu; existing row check cheyyi.

**Screen:** Fee row → Record payment / Payments (`/payments`)

| Field | Value |
| --- | --- |
| Student | Demo Student A |
| Monthly fee | Current month's fee row |
| Amount | `2000` |
| Method | Cash |
| Reference | `LOCAL-TEST-PARTIAL` |

**Expected result:** Monthly paid `2000`, monthly due `3000`, status pending. Admission due `800` unchanged. Combined outstanding `3800`.

Payments lo new record → Receipt → Print / Save PDF open cheyyi. Student, branch, date, amount and receipt number verify cheyyi.

`Online` method office manually verified payment record matrame. Ee action UPI/bank transfer initiate cheyadu.

## 13. Enable and verify student portal

**Owner/manager screen:** Student → Manage → Student portal access

1. Student ki unique password set cheyyi.
2. New browser window lo `http://localhost:3000/student` open cheyyi.
3. Branch slug `sunrise-demo`, student phone, student password enter cheyyi.

**Expected result:** Student own room/bed, admission balance, fees and payment receipts matrame chudagalagali. Admin settings/access undakudadhu.

### Student portal test actions

| Tab | Action | Expected result |
| --- | --- | --- |
| Fees | Current fee open cheyyi | `5000` billed, `2000` paid |
| Payments | Receipt view cheyyi | Own receipts matrame |
| Complaints | Wi-Fi complaint submit cheyyi | Own complaint list lo open status |
| Meal opt-outs | Tomorrow lunch opt out cheyyi | Record create avvali; rent change avvakudadhu |
| Leave | Future departure and later return tho request cheyyi | Pending request create avvali |
| Overview | Payment instructions check cheyyi | Branch settings lo entered instructions ravali |

Meal opt-out today/past date ki allow avvakudadhu. Tomorrow nunchi next 30 days varaku allow avuthundi. Future opt-out restore cheyagalagali.

## 14. Daily operations — admin side

Student portal actions tarvatha owner/staff workspace lo verify cheyyi.

| Screen | Steps | Expected result |
| --- | --- | --- |
| Complaints | Wi-Fi complaint → Update → in-progress → resolved; resolution note save | Student portal lo updated status/note ravali |
| Notices | Add title/message and optional expiry | Active notice student portal lo ravali; expired notice hide avvali |
| Meals | Monday breakfast/lunch/dinner save | Student menu lo same values ravali |
| Meals → Kitchen headcount | Student opt-out date select cheyyi | One active student, lunch opted out unte lunch estimate 0; other meals 1 |
| Visitors | Student select, visitor details add; Check out | Arrival/departure timestamps record avvali |
| Leave | Student request Approve; return tarvatha Mark returned | pending → approved → returned sequence |

Leave rejection alternative ni separate request tho check cheyochu. Rejected/returned request ni malli arbitrary status ki move cheyalemu.

## 15. Public enquiry and admissions

1. Settings lo branch public page enabled ani confirm cheyyi.
2. Signed-out/incognito window lo `http://localhost:3000/hostel/sunrise-demo` open cheyyi.
3. Hostel name, address, facilities verify cheyyi.
4. Synthetic name/test contact details tho enquiry submit cheyyi; identity documents submit cheyaku.
5. Owner/manager → Admissions screen open cheyyi.
6. Enquiry ni contacted / accepted / closed ga update cheyyi.

**Expected result:** Enquiry admin list lo ravali. Enquiry submit/accept chesinanduku student record or bed reservation automatic ga create avvakudadhu. Admission confirm ayithe separate student registration flow follow avvali.

Branch publish off chesaka public URL unavailable avvali; existing resident portal login public-page visibility meeda depend avvadu.

## 16. Expenses, reports and balance reconciliation

**Screen:** Expenses → Add an expense

- Title: Demo groceries
- Category: groceries
- Amount: `500`
- Date: today

Ee guide ni fresh, otherwise-empty branch lo follow chesthe current-month expected figures:

| Metric after the partial payment | Expected |
| --- | --- |
| Active students | `1` |
| Rooms / total beds | `2` / `3` |
| Occupied / vacant beds | `1` / `2` |
| Recorded collections | `2200` = admission opening 200 + monthly payment 2000 |
| Outstanding | `3800` = admission due 800 + monthly due 3000 |
| Expenses | `500` |
| Net cash flow | `1700` = 2200 - 500 |
| Active deposit liability | `3000` |

Reports lo current month select cheyyi. Other demo records/payments already unte totals accordingly differ avuthayi. Deposit cash receipt/refund entries ee collections/net-cash-flow totals lo levu.

Students/payments/expenses CSV export chesi headers, amounts and names verify cheyyi.

## 17. Fee reminder outbox — optional email test

**Screen:** Reminders

1. Student profile lo controlled test email add cheyyi.
2. Pending monthly fee undaga Queue fee reminders click cheyyi.
3. Queue malli click chesi duplicate current-month reminder create avvatledo check cheyyi.
4. SMTP configure cheyakapothe queued record/status matrame verify cheyyi.
5. Real delivery verify cheyali ante backend SMTP settings configure chesi restart cheyyi; test recipients matrame unnaro check chesi Send queued emails click cheyyi.

**Expected result:** Without SMTP, delivery unavailable and messages queued ga undali. With working SMTP, sent/failed status and test inbox result match avvali. One send action up to 50 queued emails process chesthundi.

WhatsApp/SMS delivery ee release lo enabled kaadu.

## 18. Remaining payments, notice and checkout

### A. Main success path — clear dues before checkout

Payments screen lo two additional payments record cheyyi:

| Payment | Student | Fee selection | Amount |
| --- | --- | --- | --- |
| Clear admission balance | Demo Student A | Blank — admission fee | `800` |
| Clear monthly balance | Demo Student A | Current monthly fee | `3000` |

**Expected result:** Admission due 0; monthly fee paid; total collections `6000`; expenses `500`; net cash flow `5500`.

Student → Manage → Notice period lo future expected checkout date save cheyyi. Branch notice days `30`; short-notice flag API response lo available. Deductions automatic ga impose cheyadu.

Student → Manage → Checkout:

- Additional deductions: `100`
- Note: Local verification checkout
- Confirm checkout

Expected calculation:

```text
Deposit                 3000
Outstanding dues           0
Additional deductions    100
Refund quote            2900
Amount payable             0
```

**Expected result after checkout:**

- Student Vacated filter lo undali; Active filter lo undakudadhu.
- Room 102 / Bed 2 release avvali.
- Active count 0, occupied beds 0, vacant beds 3 avvali.
- Student portal session next request lo reject avvali; login kuda inactive student ki reject avvali.
- Old payment receipts/history retain avvali.
- Second checkout attempt reject avvali.

Refund quote automatic transfer kaadu. Checkout balances ni automatic ga paid ga mark cheyadu. Ee example lo manam checkout mundu explicit payments record chesam.

### B. Alternative outstanding-dues path — separate demo run only

Same student checkout ni undo cheyalemu. Separate synthetic student/database run lo step 12 partial-payment stage daggara remaining payments cheyakunda checkout cheyyi:

```text
Deposit                 3000
Admission due            800
Monthly due             3000
Additional deductions    100
Total to cover          3900
Amount payable quote     900
Refund quote               0
```

**Expected result:** Quote payable 900 chupinchali; actual payment/refund movement separately reconcile cheyyali. History delete cheyakunda preserve avvali.

## 19. Branch isolation, language and mobile checks

### Branch isolation

1. Owner second demo branch create cheyyi.
2. Top selector lo second branch select cheyyi.
3. First branch students/rooms/payments second branch lo kanipinchakudadhu.
4. Second branch lo Room 101 create cheyochu; room number uniqueness branch-wise.
5. Only first branch assigned staff second branch data access cheyalekapovali.

### Telugu and mobile

- Language selector → Telugu select cheyyi; navigation/common labels translate avvali.
- Custom content/help text/server errors English/original text lo undachu.
- Narrow/mobile viewport lo navigation, forms, tables and receipt controls check cheyyi.
- Browser refresh/direct `/students` URL work avvali while dev server is running.

### Production-build PWA check

Dev server lo service worker register avvadu. Frontend terminal lo dev server stop chesi:

```powershell
Set-Location D:\CHANDRA-BE\hostel\hostel-frontend
npm.cmd run build
npm.cmd run preview
```

Preview defaults to `http://localhost:4173`. Local API access kosam backend development CORS list lo preview origin kuda add chesi restart cheyyi:

```dotenv
CORS_ORIGINS=http://localhost:3000,http://localhost:4173
```

**Important:** Production build development default API ni use cheyadu. Local preview build kosam frontend `.env.production.local` lo `VITE_API_URL=http://localhost:4000` set chesi **malli build** cheyyi; public deployment mundu actual HTTPS backend URL use chesi rebuild cheyyali.

Supported browser lo install option, branded icon and standalone display verify cheyyi. App okasari load ayyaka offline navigation test cheyyi → connection page ravali; private student records offline cache nunchi display avvakudadhu. Install option availability browser/device meeda depend avuthundi.

## 20. Automated verification commands

Backend:

```powershell
Set-Location D:\CHANDRA-BE\hostel\hostel-backend
npm.cmd test
npm.cmd run check
```

Real replica-set tests (local executable available unte):

```powershell
$env:MONGOD_BINARY = 'C:\path\to\mongod.exe'
npm.cmd run test:replica
```

Ee workspace lo implementation testing kosam retained executable path:

```text
D:\CHANDRA-BE\hostel\hostel-backend\.work\mongodb-bin\mongod.exe
```

Adi present unte above path ni `MONGOD_BINARY` ga use cheyochu. Launcher separate loopback replica set/data directory create chesthundi; generated test database ni test tarvatha drop chesthundi. Mee manual demo database/account ni create or migrate cheyadu. Test server kuda finish tarvatha stop avuthundi.

Frontend:

```powershell
Set-Location D:\CHANDRA-BE\hostel\hostel-frontend
npm.cmd test
npm.cmd run build
```

Implementation-time result: backend offline 15 passed; replica integration 10 passed including parent test; frontend 20 passed; frontend build passed. Ivi manual browser verification complete ani imply cheyavu.

## 21. Troubleshooting

| Symptom | Check / fix |
| --- | --- |
| Backend starts kaadu; MongoDB connection error | Demo URI, database credentials/network access, running MongoDB instance check cheyyi |
| Replica-set requirement error | Standalone MongoDB use chesthunnava check cheyyi; Atlas/local replica set avasaram |
| Account requires organization migration | Existing account ki migration pending; fresh bootstrap repeat cheyaku |
| No owner login / signup unavailable | Public signup disabled; fresh DB ki CLI bootstrap, old DB ki migration |
| Frontend server reach avvatledu | Backend terminal running, port 4000, VITE_API_URL and exact CORS origin check cheyyi |
| Port 3000 busy | Existing frontend process inspect/stop cheyyi; vite strict-port mode vere port ki silent ga move avvadu |
| Preview sends requests to hosted backend | `.env.production.local` lo local VITE_API_URL set chesi rebuild cheyyi |
| Room dropdown lo room ledu | Full room availability, selected branch, failed/stale fetch check cheyyi |
| Same student phone registration reject | Same branch lo active student already undachu; duplicate create cheyaku |
| Generate fees zero new records | Existing same-period fee, future joining date, selected branch check cheyyi |
| Payment exceeds outstanding | Incremental payment amount enter cheyyi; total cumulative paid amount kaadu |
| Staff sees permission error | Owner role/allowed branches check cheyyali; 403 session expiry kaadu |
| Session expired/revoked | Sign in again; password/permission changes previous sessions revoke chesthayi |
| Email queued ga undi | SMTP configured/running server restarted ani check cheyyi; queued ≠ sent |
| Checkout refund pending | Quote matrame create ayyindi; automatic bank/refund integration ledu |

Error report pampetappudu screen URL, role, selected branch, exact steps, expected result and actual error include cheyyi. Secrets, bearer tokens and real identity numbers include cheyaku.

## 22. Manual verification record

Tester: ____________________  
Date: ____________________  
Database name (no credentials): ____________________

- [ ] Backend health/readiness and frontend startup
- [ ] Owner login, branch creation and staff accounts
- [ ] Room creation and bed map
- [ ] Student registration without photo; admission balances
- [ ] Profile edit and room/bed transfer
- [ ] Monthly fee generation without duplicates
- [ ] Partial payment, remaining payments and printable receipts
- [ ] Student portal access and own-record isolation
- [ ] Complaints, notices, menu and meal opt-out
- [ ] Visitor arrival/departure and leave approval/return
- [ ] Public enquiry and admission follow-up
- [ ] Expense, report totals and CSV exports
- [ ] Reminder outbox; optional controlled SMTP delivery
- [ ] Notice, checkout, correct settlement quote and released bed
- [ ] Checkout/password reset revokes old sessions
- [ ] Cross-branch and staff permission checks
- [ ] Telugu labels, mobile layout and optional PWA install

Issues / observations:

| Step | Expected | Actual | Pass/fail | Notes |
| --- | --- | --- | --- | --- |
| | | | | |
| | | | | |
| | | | | |

Related references: [Release/setup/migration/backup guide](RELEASE.md), [API contracts](API.md), [Implementation verification](IMPLEMENTATION.md).
