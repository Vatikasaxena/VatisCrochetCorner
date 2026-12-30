# Troubleshooting Guide

## Server exits or cannot start

**Symptoms:** Startup logs show database connection failures or `Failed to start server`.

**Checks:**

1. Confirm `.env` is at the repository root.
2. Confirm MySQL credentials and database host/port.
3. Confirm TLS variables match the provider.
4. Call the database directly and verify the account can access the configured database.
5. Check `NODE_ENV=production`: a weak/missing `JWT_SECRET` is intentionally fatal.

Relevant files: `src/config/env.js`, `src/config/database.js`, `src/server.js`.

## `/api/health` returns 503

The endpoint executes `sequelize.authenticate()`.

Check:

- Network reachability
- Firewall/NSG/host allowlist
- Database user permissions
- SSL and public key retrieval settings
- Connection pool exhaustion
- `DATABASE_URL` parsing conflicts

## CORS rejects the frontend

CORS allows:

- `CLIENT_URL`
- comma-separated `ALLOWED_ORIGINS`
- two hard-coded Vercel domains
- matching Vercel preview hosts unless `CORS_STRICT=true`
- requests with no origin

CORS failures are silent from the browser's perspective. Confirm the exact frontend origin, including scheme and port, and check `/` versus trailing slashes.

## Admin login fails

- `ADMIN_EMAIL`/`ADMIN_PASSWORD` seed only when no admin exists.
- Existing admins are not reset automatically.
- Password must be at least six characters for the login validator.
- Account must be `is_active=true`.
- JWT verification requires the same `JWT_SECRET` used to issue the token.

Relevant file: `src/routes/auth.routes.js`, `src/middleware/auth.js`.

## JWT secret changed

Existing admin tokens become invalid. HMAC invoice and delivery partner links created under the old secret also stop validating.

Do not rotate the secret without announcing admin re-login and link invalidation impact.

## Products or categories missing

Public APIs only return:

- categories where `is_active=true`
- products where `status=published` and `is_available=true`

In addition, migration/seeding only creates default categories and no dummy products.

## Checkout stock or transaction errors

Checkout uses `READ_COMMITTED` and locks products/settings. It rollbacks on validation or stock failure.

Check:

- product availability and status
- `stock_quantity`
- live business settings
- coupon validity, minimum amount, usage, and expiry
- transaction failures in server logs

## COD unexpectedly accepted or rejected

COD is checked against `BusinessSetting.cod_enabled`. The default seed is false. Admin settings update the live database setting.

## UPI order stuck pending

UPI/UTR only places or records payment intent. It does not automatically verify UTR. An admin must set the payment status to `Paid`, or it must be Razorpay-verified.

## Razorpay verification fails

Check:

- `razorpay_key_id` and `razorpay_key_secret` configured in settings or environment
- gateway order ID returned at checkout matches the verification request
- order number and payment IDs are correct
- HMAC-SHA-256 signature generation
- provider/API credentials

The failed verification endpoint marks payment and order payment status but keeps fulfillment pending.

## WhatsApp not sent automatically

If token or phone ID is missing, the system uses click-to-chat fallback and records `fallback_link_only`. If Cloud API is configured but provider request fails, it records `failed` and server error text.

Review `WhatsappNotification` records and Meta API configuration.

## Email not sent

A missing SMTP host/user/password returns `not_configured`. Authentication or network failures return `failed`. The application catches email failures in many status workflows and should not treat email as the database transaction authority.

## PDF invoice invalid or missing

The PDF endpoint requires a valid 32-character HMAC signature derived from `JWT_SECRET` and order number.

Check:

- `PUBLIC_API_URL` used to build the link
- order exists and is not soft-deleted
- secret has not changed
- order number is uppercase and URL-encoded

## Upload failures

- Allowed types: JPEG, PNG, WebP, AVIF
- Maximum file size: 8 MB
- Maximum files: 10
- Cloudinary upload failure falls back to local storage
- Local files are stored in `uploads/products`

Check disk permissions and persistent storage. Local uploads are ephemeral if hosting has no persistent volume.

## Delivery partner link rejected

The delivery link is HMAC-protected using `JWT_SECRET`. It has no explicit expiration. Verify the order number and token and confirm the secret has not rotated.

## E2E test failures

Use only a disposable test database. The script creates a product, customer, and order, then cleans most test rows.

Check:

- server is running on `PORT`
- admin credentials match `ADMIN_EMAIL`/`ADMIN_PASSWORD`
- default COD is disabled
- default shipping is free
- database is reachable
- API is not behind CORS or proxy restrictions affecting direct fetch

## Logs and observability

The repository has console logging and database WhatsApp notification logs, but no structured logger, metrics, tracing, log shipping, alerting, or monitoring configuration.

For incident analysis, collect:

- process console output
- request timestamp and route
- database error code
- payment ID/signature verification result
- external provider response
- `WhatsappNotification` status
- current business settings and product stock

Never include secrets or raw credentials in logs or tickets.