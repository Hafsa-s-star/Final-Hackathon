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

Requirements: Node.js 20.19+ and MongoDB. Booking status changes and wallet transactions use MongoDB transactions, so use MongoDB Atlas or a local replica set (a standalone server is not sufficient). ImageKit is required for private provider-document uploads.

1. Configure the API:

   ```powershell
   cd Backend
   Copy-Item .env.example .env
   npm.cmd install
   ```

   Set `MONGODB_URI`, a random `JWT_SECRET` of at least 32 characters, and a private `ADMIN_INVITE_CODE`. Set a strong `ADMIN_SEED_PASSWORD` (12–128 characters) to provision the requested `sahulat` / `sahulat@gmail.com` administrator. Add ImageKit private key and URL endpoint for provider-document storage. Keep `.env` private.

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

4. Register as a customer or provider. Registration creates the session immediately; there is no email verification or SMTP setup.

If MongoDB reports `getaddrinfo ENOTFOUND` for a cluster node, the application cannot resolve the host in the configured Atlas connection string. Verify the copied hostname and Atlas SRV DNS records, confirm the database user's permissions and Atlas Network Access allow-list, then restart the API. Do not paste credentials or the full connection string into logs or chat.

Customer and provider profiles imported from the archive do not have passwords. Users register separate accounts; registration signs the new account in immediately and customer profiles are linked during registration. Providers complete their application after registering. Provider profiles are linked through an administrator-reviewed claim or created from an approved application. `npm.cmd run admin:seed` creates the requested `sahulat` / `sahulat@gmail.com` admin once, reads its password only from `ADMIN_SEED_PASSWORD`, and never resets an existing account. The seed script rejects weak passwords; the password `sahulat` is not embedded or accepted as a default. Additional admin registration remains invite-code protected.

## Deploy to Vercel

Deploy the frontend and API as **two Vercel projects** from this repository:

1. Create the API project with **Root Directory** set to `Backend`. Vercel uses the Express app exported from `server.js`; API requests establish or reuse a MongoDB connection before reaching route handlers. Set these environment variables for Production:
   - `MONGODB_URI`: the Atlas connection string for the database containing the imported records.
   - `JWT_SECRET`: a private random value of at least 32 characters.
   - `FRONTEND_ORIGIN`: the exact production frontend origin, such as `https://sahulat.example.com` (no trailing slash).
   - `PUBLIC_APP_URL`: the same frontend origin, used to create public tracking and QR links.
   - `IMAGEKIT_PRIVATE_KEY` and `IMAGEKIT_URL_ENDPOINT`: ImageKit credentials for provider verification documents.
   - `ADMIN_INVITE_CODE`: a private invite code if admin registration is enabled.
   Set `NODE_ENV=production` so session cookies are Secure and cross-origin compatible. The API health endpoint is `/api/health`.
2. Create the frontend project with **Root Directory** set to `Frontend`. The included `Frontend/vercel.json` routes client-side React Router URLs back to `index.html`. Set `VITE_API_URL` to the deployed API origin ending in `/api`, for example `https://sahulat-api.vercel.app/api`, then deploy. Vite embeds this value at build time, so redeploy after changing it.
3. Use frontend and API custom domains under the same registrable domain when possible (for example `app.example.com` and `api.example.com`). The API uses credentialed HTTP-only cookies; browsers may block cookies when the two Vercel default domains are treated as third-party sites. Keep `FRONTEND_ORIGIN` exact and do not use `*` with credentials.
4. Import canonical/support data into the production MongoDB and run `npm.cmd run admin:seed` locally from `Backend/` with the production database URI and a strong `ADMIN_SEED_PASSWORD`. Do not seed or import data from a Vercel build. Enable MongoDB Atlas network access for the deployment and use a database user with only the required application permissions.

The backend deployment uses `Backend/vercel.json` to allow up to 60 seconds for API requests and SSE streams. Serverless requests reuse a warm MongoDB connection; the browser's native EventSource reconnects when a function stream ends. Keep the generated `data/cleaning-report.json` and `data/cleaned-messy/` artifacts available to the backend deployment for the admin data-quality report and CSV downloads; these are repository files, not MongoDB records.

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
- Real-time updates use authenticated Server-Sent Events (SSE) over the HTTP-only JWT cookie. The server assigns each stream to its account and adds only admins to the admin stream; clients cannot subscribe to arbitrary accounts. Booking, notification, review, and admin-refresh events are emitted only after database writes succeed. Notifications are persisted, paginated, and account-scoped; the browser reconnects automatically and refreshes unread counts after reconnect.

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
| Authentication | `POST /auth/register`, `POST /auth/login`, `GET /auth/me`, `POST /auth/logout` |
| Dataset directory | `GET /services`, `GET /providers?category=&area=&verified=`, `GET /providers/:providerId/availability?date=YYYY-MM-DD`, `GET /providers/:providerId/reviews?page=&limit=` |
| Provider | `POST /provider/application` (multipart), `PUT /provider/:providerId/availability`, `GET /provider/summary` |
| Bookings | `POST /bookings`, `GET /bookings?page=&limit=&status=&search=&area=&category=`, `PATCH /bookings/:bookingId/status`, `PATCH /bookings/:bookingId/quote`, `POST /bookings/:bookingId/quote/confirm`, `POST /bookings/:bookingId/reviews` (customer, completed own booking) |
| Public tracking | `GET /public/tracking/:token` (public, allow-listed booking status fields only) |
| Wallet | `GET /wallet`, `POST /wallet/top-up`, `POST /wallet/pay/:bookingId`, `GET /wallet/receipt/:receiptNumber` |
| Notifications | `GET /notifications?page=&limit=&unreadOnly=`, `PATCH /notifications/:notificationId/read`, `PATCH /notifications/read-all` |
| Live updates | Authenticated Server-Sent Events (SSE) at `/api/realtime/events`; account-specific booking and notification events, plus admin dashboard refreshes |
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

Import [postman/Sahulat.postman_collection.json](./postman/Sahulat.postman_collection.json) into Postman. Set `adminInviteCode` to the backend-only invite code and provide a verification document for the provider application request. Run each role's registration request before its protected tests; registration sets the HTTP-only session cookie immediately.
