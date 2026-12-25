# CaterPro — Server

Express + MongoDB (Mongoose) REST API for **CaterPro**, a catering service
management platform.

- **Repository:** https://github.com/arafsarkar13/caterpro-server
- **Client repository:** https://github.com/arafsarkar13/caterpro-client
- **Live API:** https://caterpro-server-10.vercel.app/

## Purpose

The server provides all business logic for CaterPro: package and category
management, booking workflow, SSLCommerz payments, reviews, notifications,
role-based admin/manager/customer APIs, analytics aggregations, the AI
assistant, wishlist, and the paid catering-partner application flow. It also
verifies BetterAuth JWTs issued by the client.

## Key features

- **Authentication** — JWT verification middleware for BetterAuth tokens,
  role-based access control (customer / manager / admin), resource ownership
  checks
- **Packages & categories** — CRUD, search, category/price filters, price
  sorting, pagination, visibility controls
- **Bookings** — request submission with server-side price calculation,
  accept/reject, status workflow (pending → confirmed → preparation →
  in_progress → completed), cancellation, manager event calendar, PDF
  quotation generation (`pdf-lib`)
- **Payments** — SSLCommerz integration with server-side validation,
  success/fail/cancel/IPN callbacks, unique transaction IDs, duplicate
  payment prevention, refund status tracking
- **Reviews** — one review per completed paid booking, public package reviews
- **Notifications** — in-app notifications for booking and payment events
- **Stats** — MongoDB aggregation pipelines for platform analytics
- **AI assistant** — Gemini API integration; recommendations use real database
  packages, API key stays on the backend
- **Wishlist** — customer package save/remove API
- **Partner applications** — paid onboarding flow (SSLCommerz fee payment,
  admin approve/reject, role promotion to manager)
- **Email** — optional SMTP notifications via nodemailer for booking requests,
  decisions, and payments (falls back to console logging when unconfigured)

## Tech stack

- **Runtime:** Node.js (ES modules)
- **Framework:** Express 5
- **Database:** MongoDB with Mongoose
- **Auth:** JSON Web Tokens (`jsonwebtoken`) verifying BetterAuth RS256 JWTs
- **Payments:** SSLCommerz
- **PDF:** `pdf-lib`
- **Email:** `nodemailer` (SMTP)
- **AI:** Google Gemini API
- **Language:** JavaScript (no TypeScript)

## NPM packages

| Package | Purpose |
| --- | --- |
| `express` | HTTP server and routing |
| `mongoose` | MongoDB ODM |
| `cors` | Cross-origin request handling |
| `dotenv` | Environment variable loading |
| `jsonwebtoken` | JWT signing/verification |
| `pdf-lib` | PDF quotation generation |
| `nodemailer` | SMTP email notifications |
| `nodemon` | Dev-mode auto-restart (devDependency) |

## Run locally

```bash
npm install
cp .env.example .env   # then fill in the values
npm run dev
```

Check it at http://localhost:5000/api/health. Seed demo data with
`npm run seed:demo` (uses `DEMO_MANAGER_EMAIL`).

## Environment variables

| Name | Purpose |
| --- | --- |
| `PORT` | Local port (default 5000) |
| `MONGODB_URI` | MongoDB Atlas connection string |
| `CLIENT_URL` | Allowed frontend origin(s) for CORS, comma-separated |
| `AUTH_URL` | Address of the client app that issues login tokens (no trailing slash) |
| `SERVER_URL` | Public address of this server (payment gateway sends customers back here) |
| `SSLC_STORE_ID`, `SSLC_STORE_PASSWORD`, `SSLC_IS_LIVE` | SSLCommerz credentials |
| `PARTNER_FEE` | One-time catering partner application fee in BDT (default 1000) |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Gemini key and model for the CaterPro Assistant |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | Optional SMTP settings for email notifications |
| `DEMO_MANAGER_EMAIL` | Only for `npm run seed:demo` |

Never commit `.env`. Keep `.env.example` free of real credentials.

## API overview

| Mount | Module |
| --- | --- |
| `/api/auth` | Token/session helpers used by protected routes |
| `/api/categories` | Category CRUD (admin) |
| `/api/packages` | Public package listing, details, manager/admin CRUD |
| `/api/bookings` | Booking lifecycle, manager/admin requests/events/calendar, PDF quotation |
| `/api/payments` | SSLCommerz session, callbacks, IPN, payment history |
| `/api/reviews` | Package reviews |
| `/api/notifications` | In-app notification list and read state |
| `/api/manager/profile` | Manager business profile |
| `/api/admin/manager-profiles` | Admin-managed manager business profiles |
| `/api/admin` | User/role management (admin) |
| `/api/stats` | Aggregated analytics for all dashboards |
| `/api/ai` | CaterPro Assistant chat |
| `/api/wishlist` | Customer wishlist |
| `/api/partner-applications` | Paid partner onboarding and admin approval |

Health check: `GET /api/health`

## Project structure

```text
caterpro-server/
├── api/index.js          # Vercel serverless entry point
├── src/
│   ├── app.js            # Express app setup
│   ├── server.js         # Local dev server entry
│   ├── routes.js         # Route mounting
│   ├── config/           # DB connection
│   ├── utils/            # email.js and helpers
│   └── modules/          # Feature modules (booking, payment, ai, ...)
├── scripts/seed-demo.js  # Demo data seeder
├── vercel.json           # Vercel routing
└── package.json
```

## Deployment

Deployed as a Vercel serverless function via `api/index.js` and
`vercel.json`. Add all environment variables in the Vercel project settings
and set `SSLC_IS_LIVE=true` with production SSLCommerz credentials for live
payments.
