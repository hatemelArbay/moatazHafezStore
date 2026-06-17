# Moataz Hafez Nutrition E-Commerce Website

Full-stack nutrition e-book store built from the existing React design. The public website keeps the original black/lime fitness branding, while products, content, testimonials, FAQs, cart, checkout, customer library, and admin dashboard are now API-driven.

## Tech Stack

- Frontend: React, Create React App, React Router, Framer Motion, lucide-react
- Backend: Node.js, Express, PostgreSQL, JWT, bcrypt, Multer, Nodemailer
- Payments: Kashier hosted checkout integration hooks and callbacks
- Database setup: Supabase PostgreSQL via `DATABASE_URL`, with optional local Docker PostgreSQL fallback

## Setup

```bash
cd server
npm install
cp .env.example .env

cd ../client
npm install
```

## Supabase Database Setup

Create a Supabase project, then copy the database connection string from:

```text
Project Settings > Database > Connection string
```

Use the Supabase pooler URL for app/runtime usage when possible. This project is configured for Supabase project ref `zyjaivgjzjonjnxowkaq`. Put the pooler URL in `server/.env`:

```text
DATABASE_URL=postgresql://postgres.PROJECT_REF:YOUR_PASSWORD@aws-0-region.pooler.supabase.com:6543/postgres
DATABASE_SSL=true
```

If you use Supabase’s direct connection string instead of the pooler, keep `DATABASE_SSL=true`.

Then run migrations and seed data from your machine:

```bash
cd server
npm run migrate
npm run seed
npm run db:check
```

The migration creates normal Postgres tables in Supabase. The app still owns auth, admin users, customers, orders, uploads, and download tokens through the Express API. A Supabase hardening migration enables RLS and revokes direct `anon`/`authenticated` table access because the browser should not talk to these tables directly.

Optional local PostgreSQL fallback:

```bash
docker compose up -d postgres
```

For local Docker, use:

```bash
cd server
cp .env.example .env
# keep DATABASE_URL=postgres://postgres:postgres@localhost:5432/moataz_store
# keep DATABASE_SSL=false
npm run migrate
npm run seed
```

Default seeded admin credentials come from `server/.env`:

```text
ADMIN_SEED_EMAIL=admin@moatazhafez.com
ADMIN_SEED_PASSWORD=ChangeMe123!
```

Change these before production.

## Environment

`server/.env`

```text
PORT=5051
CLIENT_URL=http://localhost:3000
API_URL=http://localhost:5051
DATABASE_URL=postgresql://postgres.PROJECT_REF:YOUR_PASSWORD@aws-0-region.pooler.supabase.com:6543/postgres
DATABASE_SSL=true
JWT_SECRET=change_this_to_a_long_random_value
JWT_EXPIRES_IN=7d

SMTP_HOST=
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASS=
MAIL_FROM="Moataz Hafez <no-reply@moatazhafez.com>"
OWNER_EMAIL=owner@example.com

KASHIER_MODE=test
KASHIER_BASE_URL=https://checkout.kashier.io
KASHIER_MERCHANT_ID=MID-XXX-XXX
KASHIER_API_KEY=
```

`client/.env`

```text
REACT_APP_API_URL=http://localhost:5051
```

## Run

Backend:

```bash
cd server
npm run dev
```

Frontend:

```bash
cd client
npm start
```

Open:

- Public site: `http://localhost:3000`
- Admin dashboard: `http://localhost:3000/admin/login`
- API: `http://localhost:5051`

## Main API Routes

- Auth: `/api/auth/admin/login`, `/api/auth/customer/register`, `/api/auth/customer/login`
- Products: `/api/products`, `/api/products/:slug`
- Orders: `/api/orders/checkout`, `/api/orders/kashier/callback`, `/api/orders/kashier/webhook`
- Promo codes: `/api/promocodes/validate`, admin CRUD at `/api/promocodes`
- Content: `/api/settings/public`, `/api/testimonials`, `/api/faqs`
- Customer account: `/api/account/me`, `/api/account/orders`, `/api/account/downloads`
- Downloads: `/api/downloads/:token`
- Uploads: `/api/uploads`

## Admin Dashboard

The dashboard includes:

- Home stats: products, orders, revenue, recent orders, active promo codes
- Product table, add/edit/delete, image upload, PDF upload, active/featured controls
- Promo code table and add/edit/delete
- Orders table, details page, status updates
- Settings editor for homepage/content/contact/social JSON fields
- Testimonials and FAQ management

## Digital Delivery

Kashier checkout creates a pending order and redirects the customer to payment. Order creation sends a branded pending email to the customer and a purchase notification to `OWNER_EMAIL`. A successful Kashier callback/webhook marks the order paid, creates secure download tokens, and sends a light branded SMTP receipt with download links to the customer. Admins can also mark manual-payment orders as paid/completed, which triggers the same completed-payment email. Email state is tracked on the order with separate flags for customer pending, customer completed, and owner notification emails so duplicate completed emails are prevented.

Images and PDFs uploaded from the admin dashboard are hosted on Cloudinary. Product/settings/testimonial images store Cloudinary secure URLs. PDF uploads store a Cloudinary locator in the existing product file field, and `/api/downloads/:token` creates a short signed Cloudinary download URL only after the order token is validated.

## Verification

```bash
cd server
find controllers routes models middleware services utils scripts db config -name '*.js' -print0 | xargs -0 -n1 node --check

cd ../client
npm run build
```
