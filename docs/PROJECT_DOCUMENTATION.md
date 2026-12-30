# Project Documentation

## 1. Project Overview

Vati's Crochet Corner is a Node.js/Express commerce backend for a handmade crochet store. It exposes public storefront APIs, guest cart and checkout APIs, order tracking, admin authentication and administration, inventory, payment records, shipping, coupons, PDF invoices, and WhatsApp/email notifications.

The repository does **not** contain the customer or admin frontend source. It contains server code, data models, tests, upload storage, and environment templates. No cloud, container, Kubernetes, Terraform, or CI/CD configuration was identified.

## 2. Project Purpose and Business Requirements

Confirmed business capabilities:

- Maintain active categories and published/available products.
- Support product variants, images, stock, and featured/bestseller/new-arrival flags.
- Manage guest cart using a browser session ID.
- Checkout with live price and stock verification.
- Record sequential order numbers, customers, items, coupons, payments, shipping, and status history.
- Support UPI, COD, Razorpay, manual UPI, WhatsApp pay, and online optional model values.
- Verify Razorpay signatures server-side.
- Require payment verification before relevant fulfillment transitions for prepaid orders.
- Let an admin manage catalog, inventory, orders, customers, coupons, payments, settings, messages, and testimonials.
- Generate PDF invoices and signed public links.
- Send WhatsApp and SMTP email status notifications.
- Provide delivery-partner task pages using signed links.
- Generate sitemap and export CSV/PDF reports.

## 3. Technology Stack

| Area | Technology |
|---|---|
| Runtime | Node.js, ES modules |
| Web framework | Express 4 |
| Database | MySQL |
| ORM | Sequelize 6 |
| Authentication | bcryptjs, JSON Web Tokens |
| Validation | express-validator |
| Security | Helmet, CORS, express-rate-limit |
| Upload | Multer, Cloudinary SDK |
| PDF | PDFKit |
| Email | Nodemailer |
| Payment | Razorpay REST API |
| Messaging | Meta WhatsApp Cloud API |
| Testing | Node built-in test runner, custom E2E fetch script |

Frontend technology is not implemented in this repository. The presence of `VITE_*` template variables indicates an external Vite frontend, but this is not confirmed source-wise.

## 4. Complete Project Directory Structure

```text
VatisCrochetCorner/
  .env                        Active backend environment configuration (ignored by Git)
  env                         Frontend Vite environment template (belongs in separate frontend repo)
  package.json                scripts and dependencies
  package-lock.json           npm lockfile
  src/
    app.js                    Express app, middleware, route mounts
    server.js                 database startup and listen
    config/
      database.js             Sequelize/MySQL pool and SSL setup
      env.js                  environment parsing and defaults
    middleware/
      auth.js                 JWT and admin role middleware
      upload.js               Multer/Cloudinary/local image handling
      validate.js             express-validator wrapper and slugify
    models/
      catalog.js              admin/customer/category/product models
      commerce.js             cart/order/payment/customer models
      operations.js          inventory/coupon/shipping/settings/WhatsApp models
      index.js                associations and exports
    routes/
      auth.routes.js          admin login and session
      public.routes.js        storefront, cart, checkout, payment, delivery
      admin.routes.js         protected admin operations
    scripts/migrate.js        additive MySQL migration and essential seeding
    seeders/seed.js           migration/seed command entry
    services/
      email.service.js        SMTP status emails/PDF attachment
      pdf.service.js          invoice/report CSV/PDF utilities
      razorpay.service.js     Razorpay REST/HMAC/refund
      whatsapp.service.js     WhatsApp Cloud/fallback notifications
  tests/
    api.test.js               unit tests
    e2e-workflow.mjs          live workflow verification script
  uploads/                    runtime uploads directory; products subfolder created
  docs/                       generated project documentation
```

## 5. High-Level Architecture

```mermaid
flowchart LR
    User[Customer Browser]
    Admin[Admin Browser]
    Frontend[External frontend, source not in repository]
    API[Express API]
    DB[(MySQL)]
    Uploads[Local uploads]
    Cloudinary[Cloudinary optional]
    Razorpay[Razorpay optional]
    WhatsApp[WhatsApp Cloud optional]
    SMTP[SMTP optional]

    User --> Frontend
    Admin --> Frontend
    Frontend -->|HTTP JSON/CORS| API
    API -->|Sequelize SQL| DB
    API -->|Multer files| Uploads
    API -.->|Optional| Cloudinary
    API -.->|Optional| Razorpay
    API -.->|Optional| WhatsApp
    API -.->|Optional| SMTP
```

## 6. Detailed Architecture Explanation

`src/server.js` loads the app after database initialization. Database startup authenticates, synchronizes all Sequelize models, and seeds essential records. `src/app.js` applies Helmet, CORS, JSON parsing, rate limits, static uploads, and route mounts.

Public routes handle catalog/cart/checkout/tracking/payment/delivery/sitemap. Auth routes issue admin JWTs. The admin router applies `requireAdmin` to every route.

Sequelize models represent persisted commerce entities. Routes use transactions for checkout and sensitive status/payment operations.

## 7. Application Components

- Express HTTP server
- Public storefront API
- Admin API
- JWT admin auth
- MySQL persistence
- Catalog/cart/checkout
- Payment integration
- Inventory and shipping
- Notification services
- PDF/CSV export
- E2E/unit verification scripts

## 8. Frontend Architecture

No frontend source, framework setup, build output, or static serving is identified. `env` contains Vite variable names:

- `VITE_API_BASE_URL`
- `VITE_WHATSAPP_NUMBER`
- `VITE_ENABLE_ONLINE_PAYMENT`
- `VITE_SITE_URL`

The backend serves `/uploads` statically and `/api/*` APIs. An external frontend must be deployed and configured separately.

## 9. Backend Architecture

The backend is a monolithic Express application. There are no independent backend services or queues. External communication is performed via synchronous REST/fetch and SMTP/API calls.

Startup waits for MySQL and model synchronization. Runtime uses a connection pool with retry settings.

## 10. API Documentation

### Public

- `GET /api/health`
- `GET /api/config`
- `GET /api/categories`
- `GET /api/products`
- `GET /api/products/:slug`
- `GET /api/testimonials`
- `GET /api/gallery`
- `POST /api/messages`
- `GET/POST/PUT/DELETE /api/cart*`
- `POST /api/coupons/validate`
- `POST /api/orders`
- `POST /api/orders/track`
- `POST /api/orders/:orderNumber/submit-utr`
- `POST /api/payments/razorpay/verify`
- `POST /api/payments/razorpay/failed`
- `GET /api/orders/:orderNumber/invoice.pdf`
- `GET/POST /api/delivery/:orderNumber...`
- `GET /api/sitemap.xml` or `/sitemap.xml`

### Authentication

- `POST /api/auth/admin/login`
- `GET /api/auth/admin/me`

### Admin

- Analytics
- Categories CRUD
- Products CRUD and image management
- Inventory adjustments
- Order search/detail/status/payment/shipping/invoice
- Customer list/export
- Coupon CRUD
- Payment/refund management
- Settings
- Report export
- Customer messages
- Testimonials CRUD

All `/api/admin/*` routes require `Authorization: Bearer <JWT>` and live active-admin lookup.

## 11. Database Architecture

### Main entities

- Admin, Customer
- Category, Product, ProductImage, ProductVariant
- CartItem
- Order, OrderItem, OrderStatusHistory, Payment
- InventoryTransaction
- Coupon, CouponUsage
- ShippingDetail
- BusinessSetting
- WhatsappNotification
- CustomerMessage, Testimonial

### Relationships

- Category to many Products
- Product to many Images/Variants/Inventory Transactions
- Customer to many Orders/Coupon Usage
- Order to many Items/Status History/Payments/WhatsApp logs
- Order to one Shipping Detail
- Coupon to many Coupon Usage

The database is MySQL. Currency values use decimal fields. Paranoid models use soft-delete timestamps.

## 12. Cloud Infrastructure

No cloud provider or hosted resource provisioning was found. Optional external SaaS integrations are Cloudinary, Razorpay, Meta WhatsApp, and SMTP. Host, database, DNS, TLS, and frontend hosting are not defined in the repository.

## 13. Networking Architecture

- API default port: `5000`
- MySQL default port: `3306`
- App sets `trust proxy=1`
- Helmet and CORS protect HTTP access
- Frontend origins are configurable through `CLIENT_URL` and `ALLOWED_ORIGINS`
- Vercel preview origins receive fallback matching unless strict CORS is enabled
- Reverse proxy, DNS, TLS, firewall, LB, and ingress are unconfirmed

## 14. Docker Implementation

Not identified: Dockerfile, Compose, `.dockerignore`, image build, or registry.

## 15. Kubernetes Implementation

Not identified: namespace, deployment, service, ingress, ConfigMap, Secret, probes, storage, HPA, or Helm.

## 16. Terraform / Infrastructure as Code

Not identified. No provider, resource, module, state, variable, or output files were found.

## 17. CI/CD Pipeline

No CI/CD pipeline is implemented or identified. Package scripts provide buildless local execution and tests. An external process would need to implement commit triggers, test, migrate, deploy, verify, and rollback.

## 18. Deployment Architecture

Confirmed: direct Node.js process. Startup retries MySQL, syncs models, seeds essentials, creates app, and listens.

The frontend deployment location and backend hosting location are unknown. Database and service hosting details are unknown.

## 19. Security Architecture

- Helmet security headers
- CORS allowlist plus optional Vercel preview match
- General and authentication rate limits
- bcrypt password hashing
- JWT bearer auth for admin routes
- Live admin lookup and active state check
- Role field in token, with only `requireAdmin` used by the current admin router
- HMAC invoice/delivery capability links
- Razorpay HMAC signature verification
- Express input validators
- Production JWT secret minimum 32-character validation
- Secret files ignored by `.gitignore`

Risks:

- A default development JWT/admin password is present as code fallback.
- Database stores Razorpay secret and signed links rely on JWT secret.
- No refresh-token/invalid-token revocation mechanism is implemented.
- Signed delivery links have no explicit expiry.
- No CSRF mechanism is present, but bearer-auth APIs are not cookie-authenticated.

## 20. Environment Configuration

The server loads repository-root `.env`.

| Group | Variables |
|---|---|
| Runtime | `NODE_ENV`, `PORT`, `CLIENT_URL`, `PUBLIC_API_URL`, `ALLOWED_ORIGINS`, `CORS_STRICT` |
| Database | `DATABASE_URL` or `MYSQL_URL`; or `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD`; `DB_SSL`, `DB_SSL_CA`, `DB_SSL_REJECT_UNAUTHORIZED`, `DB_ALLOW_PUBLIC_KEY_RETRIEVAL`, `DB_POOL_MAX` |
| JWT/admin | `JWT_SECRET`, `JWT_EXPIRES_IN`, `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `BCRYPT_SALT_ROUNDS` |
| Rate limits | `RATE_LIMIT_WINDOW_MS`, `RATE_LIMIT_MAX`, `AUTH_RATE_LIMIT_MAX` |
| Store/UPI | `BUSINESS_WHATSAPP_NUMBER`, `STORE_WHATSAPP_NUMBER`, `BUSINESS_UPI_ID`, `BUSINESS_UPI_NAME`, `DEFAULT_DELIVERY_CHARGE_INR`, `FREE_DELIVERY_THRESHOLD_INR`, `ENABLE_ONLINE_PAYMENT` |
| Razorpay | `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET` |
| WhatsApp | `WHATSAPP_CLOUD_API_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_API_VERSION` |
| SMTP | `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` |
| Cloudinary | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` |

A separate environment template contains external frontend `VITE_*` names.

## 21. Monitoring and Logging

- Console startup and database failure logs
- `/api/health` database check
- WhatsappNotification database records
- No structured logging, metrics, tracing, APM, dashboards, or alerts

## 22. Backup and Disaster Recovery

No backup or DR configuration was found. Database, uploaded files, and notification/provider state require explicit backup design:

- MySQL data and schema
- `uploads/products` for local image mode
- Cloudinary assets when using cloud mode
- Environment/secrets inventory outside source control
- Invoice/delivery secret continuity

Restore/retention/RPO/RTO are not documented in the repository.

## 23. End-to-End Application Flow

```mermaid
sequenceDiagram
    participant C as Customer
    participant F as External Frontend
    participant E as Express API
    participant DB as MySQL
    participant P as Razorpay/UPI
    participant N as WhatsApp/Email

    C->>F: Browse catalog/cart
    F->>E: GET config/categories/products, cart requests
    E->>DB: Read/update catalog/cart
    C->>F: Submit checkout
    F->>E: POST /api/orders
    E->>DB: Transaction: lock settings, verify stock/prices, create order
    E->>P: Razorpay order optional
    P-->>E: Provider order ID
    E->>DB: Payment and shipping records
    E->>N: WhatsApp business notification
    E-->>F: Order and payment instructions
    F->>E: Verify Razorpay or submit UTR
    E->>DB: Update payment/order state
    E->>N: Status email/WhatsApp as applicable
```

## 24. End-to-End Deployment Flow

```mermaid
flowchart LR
    Commit[Source commit]
    Manual[Manual external host process]
    Install[npm ci]
    Migrate[npm run migrate]
    Seed[npm run seed]
    Start[npm start]
    Verify[/api/health + smoke tests]

    Commit --> Manual --> Install --> Migrate --> Seed --> Start --> Verify
```

No actual CI/CD implementation exists.

## 25. Troubleshooting Guide

See [TROUBLESHOOTING_GUIDE.md](TROUBLESHOOTING_GUIDE.md).

## 26. Known Issues and Technical Debt

- Two environment files have unclear names and one appears frontend-oriented.
- Production defaults include bootstrap credentials and secrets must be replaced.
- Migration, sync, and seeding are intertwined at startup.
- No provider webhook handling.
- Local uploads are not durable in ephemeral deployments.
- No metrics or structured logs.
- No automated CI/CD/deployment rollback.
- Signed links have no expiry or revocation table.
- The E2E script is not a reusable test suite and uses hard-coded test business assumptions.
- Frontend repository and deployment details are absent.

## 27. Current Limitations

- One backend process only
- No Kubernetes/container deployment
- No infrastructure provisioning
- No frontend source
- No formal backup/restore implementation
- No alerting or tracing
- No refresh/JWT revocation system
- No provider webhook idempotency system
- No database migration history framework
- No public API specification tool such as OpenAPI

## 28. Future Improvement Recommendations

1. Add an OpenAPI specification and generated API docs.
2. Split schema migrations from startup seeding and adopt migration history.
3. Add provider webhooks and idempotency keys.
4. Add refresh-token/revocation or shorter-lived session design if needed.
5. Add signed-link expiry and rotation controls.
6. Move uploads to durable object storage by default.
7. Add structured logging, metrics, tracing, and alerts.
8. Add Docker/Compose only if it fits deployment needs.
9. Add CI tests and database integration tests.
10. Add infrastructure provisioning and secrets management when a cloud host is selected.
11. Add backup restore drills and RPO/RTO targets.
12. Audit and remove unsafe production defaults/fallback credentials.

## 29. Important Files and Responsibilities

- [src/server.js](../src/server.js): startup lifecycle
- [src/app.js](../src/app.js): middleware/routing
- [src/config/env.js](../src/config/env.js): environment contract
- [src/config/database.js](../src/config/database.js): MySQL setup
- [src/models/index.js](../src/models/index.js): schema associations
- [src/routes/public.routes.js](../src/routes/public.routes.js): storefront/checkout
- [src/routes/admin.routes.js](../src/routes/admin.routes.js): protected operations
- [src/middleware/auth.js](../src/middleware/auth.js): JWT admin auth
- [src/middleware/upload.js](../src/middleware/upload.js): image storage
- [src/scripts/migrate.js](../src/scripts/migrate.js): schema upgrades/seeds
- [package.json](../package.json): scripts/dependencies

## 30. Glossary

- **CORS:** browser rules controlling cross-origin requests
- **Helmet:** middleware for HTTP security headers
- **JWT:** signed bearer token for stateless admin authentication
- **Sequelize:** MySQL ORM
- **Transaction:** atomic database operation unit
- **Soft delete:** record hidden using `deleted_at`, retained in database
- **HMAC:** keyed hash for signature verification
- **UPI UTR:** customer-bank transaction reference; not automatically verified without provider/admin workflow
- **Razorpay:** hosted Indian payment provider
- **SMTP:** email transport protocol
- **Cloudinary:** external image storage/transformation provider
- **E2E:** end-to-end workflow test
- **IaC:** infrastructure described and managed as code
- **SLA/SLO:** availability/performance commitment and objective
- **RPO/RTO:** maximum tolerated data loss/recovery time