# Sahulat — One app for everyday services

Sahulat is a Pakistani everyday-services marketplace built for FemHack 2026. Its catalogue, provider directory, historical bookings, payments, reviews, and availability come from the supplied Sahulat Data Pack and are stored in MongoDB. App-created accounts and marketplace activity are stored separately from imported profiles.

## Dataset setup

The supplied archive is extracted to `data/source/Sahulat_Data_Pack/`. The `clean/` directory is the canonical import source; `messy/` is only used by the cleaning pipeline. Original source files are never edited.

From `Backend/`:

```powershell
npm.cmd run data:clean
npm.cmd run data:report
npm.cmd run data:import -- --dry-run
npm.cmd run data:import
```

`data:clean` writes normalized messy-dataset outputs under `data/cleaned-messy/`, plus row-level rejected CSVs under `data/cleaned-messy/rejected/`. It does not invent missing emails or prices, and the original messy files are never edited. The admin data-quality dashboard reads the generated [data/cleaning-report.json](./data/cleaning-report.json), shows source/cleaned/rejected counts and the transformation log, and offers authenticated downloads of cleaned and rejected CSVs. The human-readable summary is [data/cleaning-report.md](./data/cleaning-report.md).

`data:import -- --dry-run` validates source counts, IDs, data types, references, unique customer emails, and `providers.json` enrichment without connecting to MongoDB. A real import requires a configured database and uses insert-only upserts with the source IDs preserved. Reruns do not update dataset records or overwrite application-created records. Successful and rejected import details are written to `data/import-report.json`.

The importer reads `data/source/Sahulat_Data_Pack/clean/`. Set `SAHULAT_DATA_ROOT` to a different extracted archive directory when needed.

## Run locally

Requirements: Node.js 20.19+ and MongoDB. Booking status changes and wallet transactions use MongoDB transactions, so use MongoDB Atlas or a local replica set (a standalone server is not sufficient). ImageKit is required for private provider-document uploads; SMTP is required for production email verification.

1. Configure the API:

   ```powershell
   cd Backend
   Copy-Item .env.example .env
   npm.cmd install
   ```

   Set `MONGODB_URI`, a random `JWT_SECRET` of at least 32 characters, and a private `ADMIN_INVITE_CODE`. Set a strong `ADMIN_SEED_PASSWORD` (12–128 characters) to provision the requested `sahulat` / `sahulat@gmail.com` administrator. Add ImageKit public key, private key, and URL endpoint for private provider-document storage, plus SMTP settings for email verification. Keep `.env` private.

2. Import the canonical dataset and start the API:

   ```powershell
   npm.cmd run data:import
   npm.cmd run admin:seed
   npm.cmd run dev
   ```

3. In a second terminal, start the web app:

   ```powershell
   cd Frontend
   Copy-Item .env.example .env
   npm.cmd install
   npm.cmd run dev
   ```

   Vite runs at `http://localhost:5173`; `Frontend/.env` points the client to `http://localhost:3000/api`. Restart Vite after changing the API URL. If the web origin changes, set the exact value in `Backend/.env`.

If MongoDB reports `getaddrinfo ENOTFOUND` for a cluster node, the application cannot resolve the host in the configured Atlas connection string. Verify the copied hostname and Atlas SRV DNS records, confirm the database user's permissions and Atlas Network Access allow-list, then restart the API. Do not paste credentials or the full connection string into logs or chat.

Customer and provider profiles imported from the archive do not have passwords. Users register separate accounts; a customer profile is linked only after email verification. The registration form offers customer or provider accounts; providers complete their application after verifying their email. Provider profiles are linked through an administrator-reviewed claim or created from an approved application. `npm.cmd run admin:seed` creates the requested admin once, reads its password only from `ADMIN_SEED_PASSWORD`, and never resets an existing account. The seed script rejects weak passwords; the password `sahulat` is not embedded or accepted as a default. Additional admin registration remains invite-code protected. In development without SMTP, registration returns a one-time verification URL; this URL is never returned in production.

## Data and security decisions

- Imported IDs remain string keys (`customer_id`, `service_id`, `provider_id`, `booking_id`, and so on). Mongoose collections use the original IDs as `_id`.
- Auth accounts and password hashes are separate from imported customer/provider profiles. Passwords use bcrypt; protected routes re-read the account from MongoDB and enforce role and ownership server-side.
- Directory records are sourced from MongoDB. Provider names, service names, ranges, ratings, experience, areas, and `verified` status are not hard-coded. Contact details are excluded from public directory responses. A verified badge is shown only when the stored source/application record has `verified: true`.
- Application-created providers have `record_source: "application"`. Imported providers, ratings, verification flags, and historical bookings are not modified by applications or booking actions.
- Provider verification documents are uploaded as private ImageKit assets. Only admins can request short-lived signed download links.
- App-created bookings use `SH-<year>-<sequence>` IDs and begin at `Requested`. Each state change and initial state is appended to immutable `booking_status_history`. Imported bookings remain read-only because the archive does not include their full status history.
- New application bookings receive a cryptographically random public-tracking token. QR codes on customer payment receipts open `/track/:token`; the unauthenticated API returns only the tracking number, service name, current status, and scheduled date. The token is hidden from normal Mongoose queries and included only in the owning customer's tracking URL. Imported historical bookings never receive public tracking links.
- The 3,166 imported provider-availability slots retain their provider/date/time keys. Booking creation rechecks the imported slot in MongoDB, and a unique partial index on provider plus scheduled time makes simultaneous requests mutually exclusive. Cancelled requests release their reservation; completed bookings keep the slot consumed. Customer availability is never inferred outside stored provider slots.
- The 2,274 imported reviews retain their original IDs, booking links, ratings, comments, and dates. New reviews are appended with `APP-R-*` IDs and never replace imported rows. A provider's displayed rating is the arithmetic mean of all linked historical and application review records when any exist; otherwise the supplied `rating_avg` is shown as an explicitly labelled imported snapshot. The raw imported value is retained in `imported_rating_avg`. Admin provider averages use the mean of reviewed providers' calculated review averages; review counts and rating distributions are calculated directly from review rows.
- Customers may add one 1–5-star review with a comment to a completed booking they own. A unique booking index prevents duplicates. Provider comments are available as recent profile previews and a paginated review list; submitted English and Roman Urdu text is displayed as entered.
- Service ranges are shown until a provider submits a quote and the customer confirms it. Wallet payments are simulated and atomically update the wallet, booking payment status, and receipt transaction; account-scoped idempotency keys and a unique one-payment-per-booking index prevent duplicate charges. Historical `payments.csv` rows remain separate from app wallet transactions.
- Admin fraud monitoring counts only the imported `is_flagged_fraud` labels and explicitly identifies them as synthetic dataset labels, not verified findings; those labels never trigger automatic account action.
- Socket.IO connections are authenticated from the HTTP-only JWT cookie. The server assigns account-specific rooms and the admin room; clients cannot subscribe to arbitrary rooms. Booking, notification, review, and admin-refresh events are emitted only after database writes succeed. Notifications are persisted, paginated, and account-scoped; Socket.IO reconnects automatically and refreshes unread counts after reconnect.

## Project layout

```text
Backend/
  scripts/
    cleanMessyData.js
    generateDataQualityReport.js
    importCleanData.js
    seedAdmin.js
    lib/data.js
  src/
    controllers/        auth, marketplace, wallet, notifications, admin
    db/                 Mongoose connection
    middlewares/        JWT, role, ownership, and file-upload checks
    models/             imported profiles plus app accounts and activity
    routes/             REST API route modules
    services/            email, notifications, SSE event hub, and ImageKit
Frontend/
  src/
    api/                 Axios client
    app/                 Redux store
    features/auth/       session state
    App.jsx              customer/provider/admin screens and directory
    App.css              responsive Sahulat theme
data/
  source/Sahulat_Data_Pack/  untouched supplied archive contents
  cleaned-messy/             reproducible cleaning outputs and rejections
  cleaning-report.json
  cleaning-report.md
postman/
  Sahulat.postman_collection.json
```

## Main API routes

All API routes are prefixed with `/api`.

| Area | Routes |
| --- | --- |
| Authentication | `POST /auth/register`, `POST /auth/login`, `GET /auth/verify-email`, `GET /auth/me`, `POST /auth/logout` |
| Dataset directory | `GET /services`, `GET /providers?category=&area=&verified=`, `GET /providers/:providerId/availability?date=YYYY-MM-DD`, `GET /providers/:providerId/reviews?page=&limit=` |
| Provider | `POST /provider/application` (multipart), `PUT /provider/:providerId/availability`, `GET /provider/summary` |
| Bookings | `POST /bookings`, `GET /bookings?page=&limit=&status=&search=&area=&category=`, `PATCH /bookings/:bookingId/status`, `PATCH /bookings/:bookingId/quote`, `POST /bookings/:bookingId/quote/confirm`, `POST /bookings/:bookingId/reviews` (customer, completed own booking) |
| Public tracking | `GET /public/tracking/:token` (public, allow-listed booking status fields only) |
| Wallet | `GET /wallet`, `POST /wallet/top-up`, `POST /wallet/pay/:bookingId`, `GET /wallet/receipt/:receiptNumber` |
| Notifications | `GET /notifications?page=&limit=&unreadOnly=`, `PATCH /notifications/:notificationId/read`, `PATCH /notifications/read-all` |
| Live updates | Authenticated Socket.IO at the API origin; account-specific booking and notification events, plus admin dashboard refreshes |
| Admin | `GET /admin/analytics?from=&to=&area=&category=`, `GET /admin/overview`, `GET /admin/customers`, `GET /admin/providers`, `GET /admin/payments`, `GET /admin/bookings`, `GET /admin/data-quality/report`, `GET /admin/data-quality/download/:dataset/:kind` (`customers\|bookings\|payments`, `clean\|rejected`), `GET /admin/export?type=customers\|providers\|services\|bookings\|payments\|reviews\|availability\|revenue\|data-quality&format=csv\|pdf`, `GET /admin/applications/pending`, `GET /admin/applications/:applicationId/documents/:index`, `PATCH /admin/applications/:applicationId/review` |
| Health | `GET /health` |

Admin analytics are MongoDB aggregations over imported customer, provider, service, historical booking, payment, and review collections. Date filters use `YYYY-MM-DD`; area/category filters apply to the datasets where those fields are related. Historical payment rows have no success status, so analytics explicitly report success statistics as unavailable. Application wallet payments and reviews remain separately counted. Provider document downloads are signed ImageKit URLs that expire after 60 seconds.

Admin report exports require the admin role and query MongoDB for the complete matching customer, provider, service, booking, payment, review, and availability records. Revenue exports are grouped monthly and keep imported payment amounts separate from successful application wallet transactions; the supplied historical payment records do not have a success field. The `data-quality` export uses the generated audit of the supplied messy CSVs. CSVs include report-generation and applied-filter columns; CSV and PDF monetary values are formatted in PKR. Date, area, category, source, status, and search filters are applied where those fields exist.

## Validation

`npm.cmd test` runs query validation unit tests and a full MongoDB booking lifecycle test. The lifecycle test imports the canonical data into a disposable `sahulat_booking_test_*` database and drops it afterward; the configured MongoDB user must be allowed to create and drop that database. If needed, set `BOOKING_TEST_MONGODB_URI` to a dedicated scratch database whose name begins with `sahulat_booking_test`. The lifecycle test reports skipped when the configured credentials cannot access an isolated test database.

```powershell
cd Backend
npm.cmd run data:clean
npm.cmd run data:report
npm.cmd run data:import -- --dry-run
npm.cmd test
cd ..\Frontend
npm.cmd run lint
npm.cmd run build
```

Import [postman/Sahulat.postman_collection.json](./postman/Sahulat.postman_collection.json) into Postman. Set `adminInviteCode` to the backend-only invite code and provide a verification document for the provider application request. Run registration/verification requests before each role's protected tests; Postman retains the HTTP-only session cookie between requests.
