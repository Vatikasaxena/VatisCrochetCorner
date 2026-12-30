# AI Agent Context

## Project purpose

Vati's Crochet Corner is a handmade-crochet commerce backend. It manages public catalog browsing, guest carts, checkout, order tracking, coupons, inventory, payments, customer records, admin operations, shipping, PDF invoices, WhatsApp notifications, and email notifications.

The repository is backend-only in the checked source tree. A frontend is expected externally and may use Vite environment variables.

## Stack

- Node.js, ES modules
- Express 4
- MySQL
- Sequelize 6
- bcryptjs
- jsonwebtoken
- express-validator
- express-rate-limit
- Helmet and CORS
- Multer
- Cloudinary SDK
- PDFKit
- Nodemailer
- native `fetch`
- Node built-in test runner

## Entry points

- `src/server.js`: database startup and HTTP listen
- `src/app.js`: middleware and route mounting
- `src/config/env.js`: environment parsing and defaults
- `src/config/database.js`: Sequelize/MySQL setup
- `src/models/index.js`: associations and exports
- `src/routes/public.routes.js`: storefront and checkout APIs
- `src/routes/auth.routes.js`: admin login/session
- `src/routes/admin.routes.js`: protected administration APIs
- `src/scripts/migrate.js`: additive migration and startup seeding
- `src/seeders/seed.js`: migration-compatible seed command

## Architecture

Express receives HTTP traffic, applies security middleware and rate limits, dispatches public/auth/admin routers, performs Sequelize transactions and queries against MySQL, and calls optional external providers.

Admin APIs require a JWT bearer token. Public order tracking requires order number plus normalized phone number. Delivery partner and invoice endpoints use HMAC capability tokens derived from `JWT_SECRET`.

## Database models

- Admin
- Customer
- Category
- Product
- ProductImage
- ProductVariant
- CartItem
- Order
- OrderItem
- OrderStatusHistory
- Payment
- InventoryTransaction
- Coupon
- CouponUsage
- ShippingDetail
- BusinessSetting
- WhatsappNotification
- CustomerMessage
- Testimonial

Key relationships are listed in `ARCHITECTURE.md`. All model timestamps use underscored names and MySQL charset `utf8mb4_unicode_ci`.

## API areas

- `/api/health`, `/api/config`
- `/api/categories`, `/api/products`, `/api/testimonials`, `/api/gallery`
- `/api/cart*`
- `/api/orders*`, `/api/payments*`
- `/api/delivery*`
- `/api/auth/admin/login`, `/api/auth/admin/me`
- `/api/admin/analytics`, categories, products, inventory, images, orders, customers, coupons, payments, settings, reports, messages, testimonials

The admin router is entirely behind `requireAdmin`. No public admin registration route exists.

## Checkout and payment behavior

Checkout is transactional. It locks settings, verifies live product availability/stock/prices, deducts stock, creates customer/order/items, records inventory and payment, computes coupon/shipping/tax, clears the guest cart, and dispatches WhatsApp notification.

Payment methods include Razorpay, UPI, COD, manual UPI, WhatsApp pay, and online optional in models. Public validation/practical flow primarily uses Razorpay, UPI/manual UPI, and COD.

Razorpay order creation uses the provider REST API. Payment confirmation verifies an HMAC-SHA-256 signature. UPI UTR submission is not automatic verification; admin updates payment status. Fulfillment status cannot advance beyond payment prerequisites in admin status updates.

## External integrations

- MySQL: required
- Razorpay: optional, REST API
- Meta WhatsApp Cloud API: optional, Graph API
- SMTP/Nodemailer: optional
- Cloudinary: optional
- Local `/uploads/products`: fallback image storage

## Environment configuration

Load: `.env` in the repository root.

Core groups:

- runtime/CORS: `NODE_ENV`, `PORT`, `CLIENT_URL`, `PUBLIC_API_URL`, `ALLOWED_ORIGINS`, `CORS_STRICT`
- database: `DATABASE_URL`/`MYSQL_URL` or individual host/port/name/user/password, SSL and pool settings
- admin/JWT: `JWT_SECRET`, `JWT_EXPIRES_IN`, admin bootstrap values, bcrypt/rate-limit settings
- payments: Razorpay and UPI/store values
- WhatsApp Cloud: token, phone number ID, API version
- SMTP
- Cloudinary
- frontend: Vite template variables may belong to external frontend

Never print or add secret values to code or documentation.

## Deployment

Direct npm/Node deployment is the only confirmed model:

- `npm ci`
- `npm run migrate`
- `npm run seed`
- `npm start`

Startup automatically authenticates, synchronizes models, and seeds essential records. No Docker, Kubernetes, Terraform, CI pipeline, DNS/TLS provider, or hosted database manifest is present.

## Tests

- `npm test`: Node test runner unit tests for slugging, JWT signing, and Razorpay signature verification
- `node tests/e2e-workflow.mjs`: live workflow test; requires running server and database and mutates test records

The unit suite does not cover HTTP routes, database behavior, or external integrations deeply.

## Existing technical decisions

- Guest carts use `x-session-id` and no customer authentication.
- Customer identity is primarily normalized phone number.
- Orders use `VCC-` sequential numbering.
- Stock is decremented at order placement, not payment confirmation.
- Sequelize transactions protect checkout and key status/payment updates.
- Signed PDF and delivery links use HMAC rather than separate signed URL libraries.
- External notification failures are nonfatal to checkout/status workflows in many paths.
- Business settings are stored in the database and can override environment defaults.
- Migration combines schema upgrades and runtime seeding, with additive SQL fallbacks.

## Known issues and risks

- Default admin password and JWT secret fallback are unsafe if misused in production.
- Included environment files may contain/appear to contain secrets and must be audited rather than published.
- Local file storage needs persistent volume and backup.
- No webhook exists for Razorpay; verification is client-triggered by `/payments/razorpay/verify`.
- Signed delivery links have no explicit expiration.
- No automated test migration for schema changes.
- `sequelize.sync()` can alter schema in a way that needs environment-specific control.
- No structured logs, metrics, tracing, alerting, or backups.
- No frontend source in this repository creates a deployment ambiguity.
- CORS includes hard-coded Vercel preview behavior and public domains.
- SQLite/PostgreSQL-specific assumptions would be wrong; dialect is MySQL.

## Caution areas

- Checkout and stock calculations
- Payment status transitions
- Order status/payment gate logic
- Database associations and model names
- Schema migration SQL
- CORS and signed-link secrets
- Upload cleanup and Cloudinary/local fallback
- Notification side effects
- Destructive E2E cleanup

## Instructions for future AI agents

1. Always inspect the existing implementation before suggesting changes.
2. Never assume a feature or service exists without verifying it.
3. Do not unnecessarily rewrite or redesign working architecture.
4. Preserve existing naming conventions and project structure.
5. Understand dependencies before modifying files.
6. Never expose secrets, passwords, tokens, private keys, or sensitive configuration values.
7. Never perform destructive infrastructure or production operations without explicit approval.
8. Explain the impact of proposed changes before implementing them.
9. Prefer minimal, safe, and maintainable changes.
10. Update documentation whenever architecture or implementation changes.

## Change workflow

- Read the owning route/model/service and nearby tests.
- Keep database operations in transactions where atomicity matters.
- Validate public input with `express-validator` and `handleValidation`.
- Preserve Sequelize underscored field conventions.
- Test unit behavior; add narrow database tests for model/transaction changes.
- Document env additions and deployment impact.