# Project Learning Guide

## 1. What the project is

Vati's Crochet Corner is a Node.js/MySQL commerce backend for handmade crochet products. A separate frontend is implied, but is not present in this repository.

**Why it is used:** it centralizes catalog, checkout, orders, admin operations, inventory, payments, and notifications.

**Where:** `src/`, especially `src/app.js`, `src/routes`, `src/models`, and `src/services`.

**If it fails:** HTTP startup may stop if MySQL or production JWT configuration is invalid.

**Troubleshooting:** inspect `/api/health`, startup console logs, `.env`, MySQL reachability, and JWT/CORS configuration.

**Interview questions:**

- Why does the server initialize the database before listening?
- How does an Express monolith differ from microservices?
- How does CORS differ from authentication?

## 2. Express application

**What:** Express creates middleware and routes.

**Why:** it provides HTTP routing, parsing, static file hosting, and centralized error handling.

**How:** `createApp()` adds Helmet, CORS, JSON/form parsing, rate limiters, static uploads, and three route groups.

**Communicates with:** browsers/Vite frontend, route handlers, Sequelize, and external services.

**Failure:** middleware or route errors flow to the global error handler. Production hides internal 500 messages.

**DevOps knowledge:** listen port, proxy trust, CORS origin, rate limiting, process restarts, and health checks.

**Questions:**

- Why is `trust proxy=1` configured?
- What is Helmet protecting?
- How are per-IP rate limits affected behind a load balancer?

## 3. MySQL and Sequelize

**What:** MySQL stores durable commerce data; Sequelize defines and queries models.

**Why:** it provides relational constraints, transactions, and a JavaScript model layer.

**How:** `src/config/database.js` creates the Sequelize instance; models define tables and associations.

**Communication:** routes call Sequelize, Sequelize sends SQL to MySQL.

**Failure:** startup retries; individual requests return 500 or health 503.

**Troubleshooting:** test database login, SSL, firewall, schema, pool, and SQL logs.

**DevOps knowledge:** backups, credentials, TLS, connection limits, migrations, and disaster recovery.

**Questions:**

- Why use transactions for checkout?
- What is a connection pool?
- What does `sequelize.sync()` do, and why is it risky for production?

## 4. Model and association layer

**What:** JavaScript classes represent Admin, Customer, Product, Order, Payment, and operational records.

**Why:** it centralizes table names and relationships.

**How:** `src/models/index.js` defines all associations.

**Example:** an Order has many OrderItems and one ShippingDetail.

**Failure:** missing associations cause runtime include errors or invalid foreign-key writes.

**Troubleshoot:** verify model exports, association aliases, table migrations, and foreign keys.

**Questions:**

- Difference between soft delete and hard delete
- Difference between hasMany and hasOne
- Why are decimal currency fields preferred for money

## 5. Guest cart

**What:** cart rows belong to an `x-session-id`, not a logged-in account.

**Why:** customers can shop before creating an account or customer record.

**How:** public cart APIs read/create/update/delete CartItem rows.

**Failure:** cart entries can become stale if products or stock change; checkout revalidates live products.

**Troubleshoot:** inspect the `x-session-id` header and cart rows.

**DevOps knowledge:** cart session IDs are metadata, not authentication.

**Questions:**

- How would the system scale session handling?
- What happens when a cart item has variant stock but the product is unavailable?

## 6. Admin authentication

**What:** email/password login issues a JWT bearer token.

**Why:** administrative routes require a privileged identity.

**How:** bcrypt verifies the password; `signToken()` creates a signed JWT; `requireAdmin()` verifies it and reloads the active admin.

**Failure:** 401 means no/expired/disabled session; 403 means wrong role or privilege.

**Troubleshoot:** verify admin row, bcrypt hash, JWT secret, token header, account state, and clock.

**Questions:**

- Why store a password hash instead of plaintext?
- Why reload the admin from database for every protected request?
- Why are 401 and 403 different?

## 7. Checkout

**What:** guest checkout creates a complete order atomically.

**Why:** stock, pricing, customer, payment, and order records must remain consistent.

**How:** a `READ_COMMITTED` transaction verifies live prices and stock, computes totals, creates records, deducts stock, and commits.

**Failure:** the route rolls back; it also can leave external notification providers after commit.

**Troubleshoot:** check products, settings, coupon, stock, customer phone, database constraints, and logs.

**DevOps knowledge:** transaction scope, isolation, deadlocks, retries, and double-submission protection.

**Interview questions:**

- How do you prevent overselling?
- What is the difference between stock-at-order and stock-at-payment?
- What consistency tradeoff exists in external notifications?

## 8. Payments

**What:** supports Razorpay and manual UPI/COD workflows.

**Why:** the project needs provider-based and direct Indian payment options.

**How:** Razorpay orders are created by API, payment is confirmed by HMAC signature, UPI UTR requires admin verification, COD relies on setting and delivery state.

**Failure:** a failed verification updates payment status to failed; shipping remains blocked until prepaid is paid.

**Troubleshoot:** inspect Payment records, gateway IDs/signatures, settings, provider credentials, and order status timeline.

**Questions:**

- Why verify Razorpay signatures server-side?
- Why are HMACs safer than trusting browser response data?
- What happens when a provider call fails after a local order is committed?

## 9. Inventory

**What:** product stock plus InventoryTransaction audit rows.

**Why:** operational changes need before/after stock and reason history.

**How:** checkout deducts stock and creates `order_placed` logs; cancellation/restock paths can restore stock.

**Failure:** stock mismatch may prevent new checkout or indicate incomplete restoration.

**Troubleshoot:** compare Product.stock_quantity with inventory transaction history and order items.

**Questions:**

- Should inventory be deducted at payment or placement?
- How do you reconcile stock across concurrent requests?

## 10. WhatsApp

**What:** WhatsApp notifications use Meta Cloud API or click-to-chat fallback.

**Why:** notify the business and customer without relying only on email.

**How:** Graph API text/document calls run through `src/services/whatsapp.service.js`; outcomes are logged in MySQL.

**Failure:** provider failure becomes a fallback/failed notification log, not a database checkout rollback.

**Troubleshoot:** confirm token/phone ID, recipient phone format, Graph API version, and WhatsappNotification rows.

**Questions:**

- Difference between transactional notification and marketing messaging
- Why store provider message IDs?
- Why can notification failure be nonfatal?

## 11. Email and PDF

**What:** Nodemailer sends HTML status emails; PDFKit generates invoice buffers.

**Why:** customers need updates and downloadable bills.

**How:** SMTP configuration creates a cached transporter. Delivery status can attach a generated invoice PDF.

**Failure:** `not_configured` or `failed` response, usually caught as nonfatal.

**Troubleshoot:** verify SMTP host/port/TLS, credentials, from address, DNS/network, and PDF link signature.

**Questions:**

- Difference between SMTP and provider APIs
- Why sign invoice URLs?
- What happens if the invoice is regenerated after order changes?

## 12. Product uploads

**What:** Multer stores up to 10 images locally, with optional Cloudinary upload.

**Why:** support product photography while allowing persistent cloud storage.

**How:** validate MIME and size, write temp disk files, then upload to Cloudinary or create `/uploads/products/...` URL.

**Failure:** Cloudinary failure falls back to local disk; disk failure affects uploads.

**Troubleshoot:** inspect file permissions, disk capacity, Cloudinary credentials, public URL, and public_id.

**DevOps knowledge:** ephemeral filesystems, backups, CDN, upload limits, antivirus, and object storage.

**Questions:**

- Why use object storage instead of local disk?
- How should old images be deleted?
- Why are MIME checks insufficient alone?

## 13. Signed invoice and delivery links

**What:** HMAC-SHA-256 capability links derive a 32-character token from JWT secret and order number.

**Why:** allow public invoice access and zero-login rider updates.

**Failure:** secret mismatch or wrong order number produces 403.

**Troubleshoot:** verify secret, URL encoding, order number, and logs.

**Questions:**

- Why rotate JWT secret invalidates old links?
- Do these links expire?
- What abuse/risk is present if links leak?

## 14. Monitoring and reliability

**What exists:** `/api/health`, console startup logs, and WhatsApp notification logs.

**What is missing:** metrics, structured logs, dashboards, alerts, distributed tracing, uptime probes, and provider health checks.

**DevOps priority:** add health/readiness, log collection, database monitoring, external provider dashboards, backup validation, and alerting.

**Questions:**

- What is the difference between liveness and readiness?
- Why is database health important at startup and runtime?
- What SLO would you set for checkout?

## 15. Deployment from a DevOps perspective

The confirmed deployment is npm-based. Start by installing dependencies, initializing/migrating database, seeding essentials, and starting Node.

Missing pieces are Docker, container registry, IaC, CI/CD, DNS/TLS, load balancer, secret manager, and rollback automation. Add them deliberately without assuming a cloud provider.

**Practical workflow:**

1. Provision MySQL and secrets.
2. Deploy migrated database and test backup/restore.
3. Deploy backend revision.
4. Configure external frontend CORS and URLs.
5. Run health and smoke tests.
6. Monitor.
7. Roll back application while preserving database compatibility.