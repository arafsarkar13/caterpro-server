# CaterPro Server

Express + MongoDB REST API for **CaterPro**, an online catering service
management platform.

- **Live API:** https://caterpro-server-10.vercel.app/
- **Live client:** https://cater-bd.vercel.app/
- **Repository:** https://github.com/arafsarkar13/caterpro-server
- **Client repository:** https://github.com/arafsarkar13/caterpro-client

## What is CaterPro?

CaterPro connects customers with catering businesses. Customers browse packages,
submit booking requests, track event progress, pay after service completion,
and review caterers. Catering managers manage packages, menus, booking
requests, events, and revenue. Admins moderate the platform and manage users,
managers, categories, packages, bookings, and transactions.

This repository contains the backend: authentication verification,
role-based authorization, business logic, MongoDB models, SSLCommerz payments,
PDF quotations, analytics aggregations, notifications, email, AI assistant
proxying, wishlist, and partner applications.

## Core workflows implemented by the API

1. **Customer booking flow**
   - `POST /api/bookings` creates a pending booking after validating the
     package, event details, guest count, and date window.
   - The server copies the package price/menu snapshot and calculates
     `totalAmount = pricePerPerson * guestCount`; the client cannot set the
     final amount.
   - `PATCH /api/bookings/:id/cancel` lets the customer cancel while pending.
   - `GET /api/bookings/:id/quotation` returns a PDF quotation once the booking
     is accepted.

2. **Manager fulfilment flow**
   - Managers list pending requests with `GET /api/bookings/manager?status=...`.
   - `PATCH /api/bookings/:id/decision` accepts or rejects a request owned by
     that manager.
   - `PATCH /api/bookings/:id/progress` moves bookings through
     `confirmed → preparation → in_progress → completed`.
   - `GET /api/bookings/manager/calendar?month=YYYY-MM` powers the event
     calendar.
   - Managers cannot mark bookings paid; payment status changes only after
     SSLCommerz validation.

3. **Payment flow**
   - `POST /api/payments/init` is available only for completed bookings owned
     by the customer.
   - The server creates a pending `Transaction`, calls SSLCommerz, and stores
     the gateway URL.
   - SSLCommerz returns through `/api/payments/success`, `/fail`, `/cancel`,
     and server-to-server `/api/payments/ipn`.
   - `confirmPayment` validates `val_id`, transaction ID, amount, and currency
     before marking the transaction and booking paid.

4. **Admin moderation flow**
   - Admin endpoints cover users/roles, manager profiles, categories, packages,
     bookings, transactions, stats, and partner applications.
   - Booking moderation supports search, manager/status/payment/date filters,
     awaiting-payment filtering, flag/note/cancel, and full detail access.

## Role permissions

| Area | Customer | Manager | Admin |
| --- | --- | --- | --- |
| Public package/category reads | Yes | Yes | Yes |
| Create booking | Own | No | No |
| Cancel pending booking | Own pending | No | Via moderation |
| Booking decision/progress | No | Own bookings | Platform-wide |
| Package CRUD | No | Own packages | Platform-wide |
| Payments | Own history/init | Own transactions/revenue | All transactions/refunds |
| Users, roles, categories | No | No | Yes |
| Partner applications | Submit own | No | Approve/reject |

Authorization is enforced by `verifyToken` + `requireRole(...)`, plus explicit
ownership checks for customer/manager resources.

## Key features

### Authentication & authorization

- Verifies BetterAuth RS256 JWTs by fetching JWKS from `AUTH_URL/api/auth/jwks`.
- Validates signature, expiry, issuer, and audience.
- Loads the current user from MongoDB on every request so role changes and
  deactivation apply immediately.
- `GET /api/me` returns the authenticated user for debugging/clients.

### Packages & categories

- Public package listing with search, category, price range, sorting, and
  pagination.
- Public package detail with populated category/menu/manager information.
- Manager package CRUD under `/api/packages/mine`, `/api/packages/:id`.
- Admin package management through `/api/packages/admin/all`,
  `/api/packages/admin/:id`, and visibility controls.
- Admin category CRUD under `/api/categories`.

### Bookings

- Server-side validation for event type, date window, location, guest count,
  and special instructions.
- Status history is appended for auditability.
- Customer list/detail/cancel and PDF quotation endpoints.
- Manager list/calendar endpoints scoped to `req.user.id`.
- Admin list/calendar/request/event endpoints plus `PATCH /:id/admin` for
  flag/note/cancel moderation.

### Payments

- SSLCommerz sandbox/live support through `SSLC_*` environment variables.
- Pending transaction creation with unique `tranId`.
- Server-side payment validation before marking paid.
- Duplicate-payment protection and pending-attempt cancellation.
- Customer/manager/admin transaction history and admin refund status updates.
- Revenue and awaiting-payment summaries for dashboards.

### Reviews, notifications, wishlist, stats, AI, partner applications

- Reviews are tied to completed paid bookings.
- Notifications are created for booking requests, decisions, progress, and
  payments.
- Wishlist APIs let customers save/remove packages.
- Stats endpoints aggregate customers, managers, packages, bookings,
  transactions, revenue, status distribution, popular packages, and monthly
  revenue from paid transactions.
- AI routes proxy the CaterPro Assistant to Gemini while keeping the API key on
  the backend.
- Partner applications support the paid onboarding flow and admin approval.

### Email

- Optional SMTP email through `nodemailer` for booking requests, decisions, and
  payments.
- Falls back to console logging when SMTP is not configured.

## Tech stack

- **Runtime:** Node.js, ES modules
- **Framework:** Express 5
- **Database:** MongoDB with Mongoose
- **Auth:** `jsonwebtoken` verifying BetterAuth RS256 JWTs via JWKS
- **Payments:** SSLCommerz
- **PDF:** `pdf-lib`
- **Email:** `nodemailer` SMTP
- **AI:** Google Gemini API
- **Language:** JavaScript (no TypeScript)

## NPM packages

| Package | Purpose |
| --- | --- |
| `express` | HTTP server, middleware, routing |
| `mongoose` | MongoDB ODM and aggregations |
| `cors` | Allowed frontend origins for credentialed requests |
| `dotenv` | Environment variable loading |
| `jsonwebtoken` | JWT verification for BetterAuth tokens |
| `pdf-lib` | PDF quotation generation |
| `nodemailer` | Optional SMTP email notifications |
| `nodemon` | Development auto-restart |

## Local setup

```bash
npm install
cp .env.example .env   # fill in the values
npm run dev
```

Check http://localhost:5000/api/health. Seed demo data with
`npm run seed:demo` after setting `DEMO_MANAGER_EMAIL` to an account created on
the client.

The client must be running for JWKS verification because the server fetches
BetterAuth public keys from `AUTH_URL`.

## Environment variables

| Name | Purpose |
| --- | --- |
| `PORT` | Local port, default `5000` |
| `MONGODB_URI` | MongoDB Atlas connection string |
| `CLIENT_URL` | Allowed frontend origins for CORS, comma-separated |
| `AUTH_URL` | Client app URL that issues login tokens and serves JWKS |
| `SERVER_URL` | Public API URL used by SSLCommerz callbacks |
| `SSLC_STORE_ID` | SSLCommerz store ID |
| `SSLC_STORE_PASSWORD` | SSLCommerz store password |
| `SSLC_IS_LIVE` | `true` for live SSLCommerz, `false` for sandbox |
| `PARTNER_FEE` | One-time partner application fee in BDT, default `1000` |
| `GEMINI_API_KEY` | Gemini API key for the AI assistant |
| `GEMINI_MODEL` | Gemini model name |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `EMAIL_FROM` | Optional SMTP email settings |
| `DEMO_MANAGER_EMAIL` | Email used by `npm run seed:demo` |

Never commit `.env`. Keep `.env.example` free of real credentials.

## API overview

| Mount | Purpose |
| --- | --- |
| `/api/health`, `/` | Health check and DB status |
| `/api/me` | Current authenticated user |
| `/api/categories` | Category CRUD |
| `/api/packages` | Public packages plus manager/admin package management |
| `/api/bookings` | Booking lifecycle, requests, events, calendar, quotations, moderation |
| `/api/payments` | SSLCommerz init/callbacks/IPN and transaction history |
| `/api/reviews` | Package reviews |
| `/api/notifications` | In-app notifications |
| `/api/manager/profile` | Manager business/personal profile |
| `/api/admin/manager-profiles` | Admin-managed manager profiles |
| `/api/admin` | User/customer/manager role and status management |
| `/api/stats` | Dashboard analytics aggregations |
| `/api/ai` | CaterPro Assistant chat |
| `/api/wishlist` | Customer wishlist |
| `/api/partner-applications` | Paid partner onboarding and admin approval |

### Representative endpoints

| Method | Endpoint | Access |
| --- | --- | --- |
| `GET` | `/api/health` | Public |
| `POST` | `/api/bookings` | Customer |
| `GET` | `/api/bookings/mine` | Customer |
| `PATCH` | `/api/bookings/:id/cancel` | Customer, pending only |
| `GET` | `/api/bookings/manager?status=...` | Manager |
| `GET` | `/api/bookings/manager/calendar?month=YYYY-MM` | Manager |
| `GET` | `/api/bookings/admin/requests` | Admin |
| `GET` | `/api/bookings/admin/events` | Admin |
| `GET` | `/api/bookings/admin/calendar?month=YYYY-MM` | Admin |
| `GET` | `/api/bookings` | Admin, filters/search/pagination |
| `GET` | `/api/bookings/:id` | Customer/manager/admin by ownership |
| `GET` | `/api/bookings/:id/quotation` | Customer/manager/admin by ownership |
| `PATCH` | `/api/bookings/:id/decision` | Manager/admin |
| `PATCH` | `/api/bookings/:id/progress` | Manager/admin |
| `PATCH` | `/api/bookings/:id/admin` | Admin |
| `POST` | `/api/payments/init` | Customer, completed booking only |
| `ALL` | `/api/payments/success`, `/fail`, `/cancel` | SSLCommerz return URLs |
| `POST` | `/api/payments/ipn` | SSLCommerz IPN |
| `GET` | `/api/payments/mine` | Customer |
| `GET` | `/api/payments/manager` | Manager |
| `GET` | `/api/payments` | Admin |
| `PATCH` | `/api/payments/:id/refund` | Admin |

## Security and data integrity

- JWT signature, expiry, issuer, and audience are verified before any protected
  route runs.
- Role checks happen on the server for every protected endpoint.
- Manager/customer resources are filtered by ownership, not just role.
- Booking totals are calculated server-side from the stored package price.
- Payments are allowed only after `booking.status === "completed"`.
- Paid status is set only after SSLCommerz validation succeeds.
- Payment callbacks are idempotent enough for retries/IPN plus browser return.
- Secrets and credentials are kept in environment variables only.

## Project structure

```text
caterpro-server/
├── api/index.js                 # Vercel serverless entry point
├── src/
│   ├── app.js                   # Express app, CORS, JSON, health, errors
│   ├── server.js                # Local development server entry
│   ├── routes.js                # Route mounting
│   ├── config/db.js             # MongoDB connection
│   ├── utils/                   # email.js, httpError.js, managers.js
│   └── modules/
│       ├── auth/                # JWT verification and RBAC middleware
│       ├── booking/             # Booking model/routes/quotation PDF
│       ├── category/            # Category model/routes
│       ├── package/             # Package model/routes
│       ├── payment/             # SSLCommerz client/model/routes
│       ├── profile/             # Manager profile model/routes
│       ├── user/                # Admin user/role management
│       ├── stats/               # Analytics aggregations
│       ├── ai/                  # Gemini assistant proxy
│       ├── notification/        # In-app notifications
│       ├── review/              # Package reviews
│       ├── wishlist/            # Customer wishlist
│       └── partner/             # Partner applications
├── scripts/seed-demo.js         # Demo data seeder
├── vercel.json                  # Vercel routing
└── package.json
```

## Deployment

Deployed as a Vercel serverless function through `api/index.js` and
`vercel.json`. Set all environment variables in the Vercel project settings.
Use `SSLC_IS_LIVE=true` with production SSLCommerz credentials for live
payments, and keep `AUTH_URL`, `SERVER_URL`, `CLIENT_URL`, and `MONGODB_URI`
pointing at the production client, API, frontend origin, and database.
