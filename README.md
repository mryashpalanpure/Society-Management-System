# SocietyHub - Residential Society Management Platform

A multi-tenant, 3-tier web app that replaces the notebook + door-to-door chanda routine of a housing society (example: **Prayosha Prime A**, buildings A1-A5).

**Stack**: React 18 (Vite) + Tailwind + React Router + React Query -> Node/Express REST API -> MongoDB (Mongoose).
**Scope**: development only. There are no Dockerfiles, Kubernetes, CI/CD or cloud configs; you deploy it yourself.

---

## 1. Run it locally

**Prerequisites**: Node.js 18+ (20/22 recommended) and a MongoDB **6.0+** you can reach (local install, or an Atlas connection string).

```bash
# 1) install both apps
cd societyhub
npm run install:all            # = npm install in backend/ and frontend/

# 2) configure the backend
cd backend
cp .env.example .env           # Windows: copy .env.example .env
#    edit .env: set MONGODB_URI, and two long random secrets:
#    node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
#    -> JWT_ACCESS_SECRET and JWT_REFRESH_SECRET

# 3) load the demo society (Prayosha Prime A, buildings A1-A5, residents, collections...)
npm run seed                   # add  -- --reset  to wipe the database first

# 4) start the API   (http://localhost:5000, Swagger UI at /api/docs)
npm run dev

# 5) in a second terminal start the web app   (http://localhost:5173)
cd ../frontend
npm run dev
```

Open <http://localhost:5173> and sign in with one of the seeded accounts:

| Role | Login | Password |
|---|---|---|
| Platform admin | `admin@societyhub.local` | `Admin@12345` |
| Secretary | `secretary` (username) | `Secretary@123` |
| Resident (A1-101) | `aarav.sharma@example.com` | `Resident@123` |

All 15 seeded residents use `Resident@123` (`firstname.lastname@example.com`); two more residents are PENDING so you can try the approval queue.

**Things to try (the core flow)**
1. Sign in as *secretary* -> *Residents* -> approve a pending resident.
2. *Collections* -> create a collection, then open it: each flat has its own PENDING / PAID / OVERDUE status.
3. Sign in as a *resident* -> *My payments* -> **Pay now**: see the bank details + UPI QR, enter a UTR, upload a screenshot, and click **Pay & get receipt**.
4. The payment is immediately marked **Paid** with a generated receipt PDF ready to download for both the resident and secretary (no manual verification needed).
5. *Notice board*: post a notice for one building; only those residents get the in-app / email / push alert. Check the backend console: in development emails and OTP SMS are printed, not sent.
6. Register a brand-new society at `/register-society` — it is registered immediately and appears in the societies list right away.

**Optional integrations (all off by default)**

| Feature | How to enable |
|---|---|
| Real email | set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` |
| Web push | `npm run generate:vapid` in `backend/`, paste both keys into `.env` |
| S3 / MinIO / R2 file storage | `STORAGE_DRIVER=s3` + `S3_BUCKET`, `S3_REGION`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY` |
| Compulsory mobile OTP | `OTP_REQUIRED=true` (plug a real SMS gateway into `backend/src/utils/sms.js`) |

---

## 2. Commands cheat-sheet

```bash
# backend/
npm run dev | start | seed | generate:vapid
npm test                       # Jest + Supertest + mongodb-memory-server
npm run test:coverage          # coverage + lcov (thresholds enforced)
npm run lint | lint:fix | format

# frontend/
npm run dev | build | preview
npm test                       # Vitest + React Testing Library
npm run test:coverage
npm run lint | lint:fix | format

# repo root
npm test | npm run test:coverage | npm run lint
```

> `mongodb-memory-server` downloads a MongoDB binary on the first test run (needs internet once). Behind a proxy / offline, point it at an installed `mongod`: `MONGOMS_SYSTEM_BINARY=/path/to/mongod npm test`.

---

## 3. Project structure

```
societyhub/
├── backend/
│   ├── src/
│   │   ├── config/        env (zod-validated), db, swagger
│   │   ├── routes/        one router: URL -> middleware chain -> controller
│   │   ├── controllers/   thin: parse req -> call service -> send response
│   │   ├── services/      ALL business logic (auth, collections, payments, reminders...)
│   │   ├── repositories/  tenant-scoped data access (the only place that touches models)
│   │   ├── models/        Mongoose schemas + tenant.plugin.js (query guard)
│   │   ├── middlewares/   auth/RBAC/tenant gate, validate, upload, rate limit, errors
│   │   ├── validators/    zod schemas
│   │   ├── storage/       local-disk + S3 behind one interface
│   │   ├── jobs/          node-cron wiring
│   │   └── utils/         AppError, csv, tokens, mailer, push, sms, dates...
│   ├── scripts/           seed.js, generate-vapid.js
│   ├── tests/             unit/ + integration/ + helpers/
│   └── sonar-project.properties, eslint.config.js, jest.config.js, .env.example
├── frontend/
│   ├── src/
│   │   ├── features/      auth/ admin/ secretary/ member/ shared/   (feature-based)
│   │   ├── components/    ui primitives, FamilyForm, ProtectedRoute, AppLayout, SecureFile
│   │   ├── context/       AuthContext (session + role)
│   │   ├── hooks/         useGet / useGetPage / useMutate (React Query)
│   │   └── lib/           api (axios + token refresh), validation, format, push
│   ├── tests/             Vitest + RTL
│   └── public/sw.js       web-push service worker
└── docs/                  DATABASE.md (schema + indexes), SONARQUBE.md (quality gate)
```

---

## 4. How it works (architecture decisions)

**Layers (backend)**: `routes -> controllers -> services -> repositories -> models`. Controllers contain no business logic; services never see `req` (they receive a `ctx = { societyId, user }`); only repositories import models.

**Roles (RBAC)**: `PLATFORM_ADMIN` (views registered societies), `SECRETARY` (runs one society), `MEMBER` (resident). `authorize(...roles)` guards each route; `requireTenant` additionally verifies the caller's society exists.

**Multi-tenancy (three layers)**
1. `authenticate` rebuilds the user from the database on **every request** - the tenant (`societyId`), role and status never come from the request body, query string or token claims (a test forges a token claiming another society and proves nothing leaks).
2. `TenantRepository`: every method takes `societyId` as the first argument and merges it **last** into the filter, so a client-supplied `societyId` can never win. Aggregations always start with a tenant `$match`; `populate` is tenant-matched too.
3. `tenant.plugin.js` (defence in depth): a Mongoose plugin that **throws** if any `find / update / delete / aggregate` runs without `societyId`. The few legitimate global lookups (login, cron) must opt out explicitly with `.skipTenant()`, which is easy to grep and review.
   Uploaded files follow the same rule: the first path segment is the society id, and `/files/*` returns 404 for any other society. Payment screenshots are further limited to the secretary and the paying flat.

**Auth**: bcrypt (via `bcryptjs`), 15-minute access JWT, 7-day refresh JWT with **rotation**: every refresh burns the old token; replaying a burnt token revokes the user's entire token family. Login responses are identical for "unknown user" and "wrong password" (and equalise timing). Password policy enforced on both sides.

**Collections & payments**: creating a collection inserts one `payments` row per applicable flat. A resident submits UTR + screenshot (`PENDING/OVERDUE -> PAID`), which immediately marks the payment paid, issues a receipt number, and generates + saves a PDFKit receipt ready for download. UTRs are unique per society (duplicate / double-submit guard). `OVERDUE` is set by the daily cron.

**Notifications fan-out**: one function (`notification.service.fanOut`) writes the in-app rows, then sends email and web-push per recipient with `allSettled` semantics (one bad address never blocks the rest). Expired push subscriptions (HTTP 404/410) are deleted automatically.

**Cron** (`CRON_SCHEDULE`, default 09:00 daily): per registered society, mark PENDING-past-due as OVERDUE, then remind flats that are overdue or due within `DUE_SOON_DAYS`, at most once every `REMINDER_INTERVAL_DAYS` (`lastRemindedAt`). A failure in one society does not stop the others. The logic lives in `reminder.service.js`, so it is unit-tested without a scheduler.

**Uploads**: size limit, mimetype whitelist **and** magic-number sniffing (a text file renamed `.png` is rejected), random server-side file names, and a storage interface (`save / getDownload / remove`) with a local-disk and an S3-compatible driver chosen by `STORAGE_DRIVER`.

**Money report**: monthly income = payments **paid** that month; expenses by `spentOn`; opening balance = everything before the month; so the report is a true running ledger.

---

## 5. API overview (all under `/api/v1`, full list in Swagger at `/api/docs`)

| Area | Endpoints |
|---|---|
| Auth | `POST /auth/register-society`, `/auth/register`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `GET /auth/me`, `POST /auth/otp/send`, `/auth/otp/verify` |
| Public | `GET /public/societies`, `/public/societies/:id/buildings`, `.../buildings/:id/flats` |
| Admin | `GET /admin/societies` |
| Society | `GET /society`, `PUT /society/bank-details` (multipart QR), `/buildings`, `/buildings/:id/flats` |
| Residents | `GET /members` (full for secretary, limited for members), `PATCH /members/:id/review`, `PATCH /members/me`, `/emergency` |
| Money | `/collections` (+ `/defaulters`, `/:id/payments`, `/:id/export` CSV), `/payments/mine`, `/payments/:id/submit` (marks PAID + saves receipt), `/payments/:id/receipt` (PDF), `/expenses`, `/reports/monthly` |
| Engagement | `/announcements`, `/notifications` (+ push subscribe), `/complaints`, `/audit-logs`, `/files/*` |

Every response uses one envelope: `{ success: true, data, meta? }` or `{ success: false, error: { code, message, details? } }`.

---

## 6. Security checklist

helmet (CSP, HSTS, nosniff) - strict CORS allow-list - global + stricter auth rate limiting - `express-mongo-sanitize` plus zod schemas (typed fields reject `{"$ne": null}`; unknown fields are stripped, so no mass-assignment) - regex search input is escaped - CSV export is formula-injection safe - upload checks (type / size / magic bytes / random names / tenant-prefixed keys / traversal blocked) - password policy - refresh-token rotation + reuse detection - 100 KB body limit - secrets only in `.env` (validated at start-up, app refuses to boot with weak/missing secrets) - generic 500 messages in production - audit log of secretary actions.

---

## 7. Testing, coverage and static analysis

| | Tooling | Result when this was packaged |
|---|---|---|
| Backend | Jest + Supertest + mongodb-memory-server | **288 tests, 14 suites** - lines 98.3 %, branches 91 % (thresholds enforced: 80 % lines / 70 % branches) |
| Frontend | Vitest + React Testing Library | **156 tests, 7 files** - lines 99.8 %, branches 95.8 % (same thresholds) |
| Lint | ESLint + `eslint-plugin-security` + `eslint-plugin-sonarjs` + Prettier | 0 errors (backend and frontend) |

What the backend tests cover: every route group (auth incl. refresh rotation/reuse and OTP, society registration, buildings/flats, member directory, collections, instant payment submission and receipts, CSV, defaulters, expenses, monthly report, announcements, notification fan-out with mocked email/push, complaints status flow), **role-based access**, a dedicated **multi-tenant isolation** suite (ID guessing, forged tokens, client-supplied `societyId`, file access, list endpoints), the **cron logic** (overdue, reminder intervals, per-society failure isolation), and negative / boundary / validation cases (mobile numbers, UTR length 7/8/30/31, amounts, ages, file size/type/content, NoSQL operator payloads, oversized/malformed bodies, CORS, rate limiting).
Frontend tests cover the family form (mobile + emergency-contact validation), login and registration flows, OTP, protected routes by role, session refresh, and each secretary / member screen's key flow.

SonarQube: `backend/sonar-project.properties`, `frontend/sonar-project.properties`, and the recommended Quality Gate in [`docs/SONARQUBE.md`](docs/SONARQUBE.md). Schema and index design: [`docs/DATABASE.md`](docs/DATABASE.md).

**Honest notes on what was and was not exercised**
* The backend was run for real against a MongoDB 8 instance (seed script + the API with curl), and the frontend production build compiles. The UI itself was verified through component tests, **not by clicking through it in a browser** - expect to polish spacing/copy when you first open it.
* S3 storage, real SMTP, real SMS and a real browser push service were **not** exercised (no credentials here); the code paths are isolated behind interfaces and the mail/push/SMS behaviour is covered with mocks.

---

## 8. Interview notes, phase by phase

**Phase 1 - Architecture & schema.** *Why 3-tier with layers?* Controllers only translate HTTP, services hold rules, repositories hold queries - each layer is testable alone. *Why separate `payments` rows per flat?* The per-flat PENDING/PAID status **is** the data; it makes defaulter lists, stats and CSV simple queries. *Embed vs reference* - see `docs/DATABASE.md` (family embedded because it is always read with the resident and bounded; notifications referenced because they are high-volume and queried per user).

**Phase 2 - Models, validators, auth & tenant middleware.** Explain the three tenancy layers (section 4) and why `societyId` is merged *last*. Explain the partial unique index "one live resident per flat" and the partial unique index on `(societyId, utr)`. Zod validates *and strips*; the same schemas drive error messages.

**Phase 3 - Services & controllers.** Walk through `payment.service.submit`: state machine guard (409 on invalid transitions), immediate `PAID` update, receipt number + saved PDF generation, audit entry, and notifications. Show that members get a 404 (not 403) for other flats' payments - no existence leak.

**Phase 4 - Notifications, cron, PDF, uploads.** `fanOut` + `allSettled`; reminder throttling with `lastRemindedAt`; magic-number sniffing vs trusting mimetypes; storage interface so local dev and S3 prod run the same code.

**Phase 5 - Frontend shell.** `AuthContext` + `ProtectedRoute(roles)`; axios interceptor refreshes once on `TOKEN_EXPIRED` and shares that single refresh between parallel requests; React Query for caching + invalidation after mutations.

**Phase 6 - Member screens.** `FamilyForm` is one controlled component reused for registration and profile; validation lives in `lib/validation.js` (pure, unit-tested) and mirrors the backend. Protected files are fetched with the bearer token and shown through blob URLs (`SecureFile`).

**Phase 7 - Backend tests.** Real HTTP through Supertest on an in-memory MongoDB; external effects (mail/SMS/push) are mocked globally in `tests/helpers/setup.js`; a tenant-isolation suite is the "proof" the spec asks for. The tests even caught a real bug during development (`insertMany` with `lean` skipped casting and stored ids as strings).

**Phase 8 - Frontend tests.** Mock only the API module (`tests/mockApi.js`), render with a fake auth context, assert on roles/labels like a user would.

**Phase 9 - Quality tooling.** ESLint security + sonarjs, Prettier, coverage thresholds that fail the run, Sonar properties per app, Quality Gate on new code.

---

## 9. Known limitations / ideas to extend

* Access + refresh tokens live in `localStorage` (simple for an SPA). For stricter XSS resistance move the refresh token to an `httpOnly` `SameSite` cookie.
* `OVERDUE` is applied by the daily cron; a payment becomes overdue at the next run, not the instant it passes its due date.
* Payments are marked PAID immediately upon proof submission with instant receipt generation (no payment gateway). Amounts are whole rupees / decimals without a ledger of partial payments.
* The SMS gateway is a stub (`utils/sms.js`), and emergency numbers are a secretary-managed directory (residents' personal emergency contacts stay visible to the secretary only).
* Ideas: per-flat multiple logins, late fees, recurring monthly auto-collections, PWA offline shell.
