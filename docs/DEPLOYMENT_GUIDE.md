# Deployment Guide

## Confirmed deployment method

The repository supports direct Node.js deployment. No Docker, cloud IaC, Kubernetes, or CI/CD pipeline is implemented in the checked repository.

## Prerequisites

- Node.js compatible with the dependencies in `package-lock.json`
- npm
- A reachable MySQL database
- Repository-root `.env` file
- Optional credentials for Razorpay, WhatsApp, SMTP, and Cloudinary
- Separate externally deployed frontend if not served by this repository

The repository does not include Node.js or MySQL version constraints.

## Configuration

Copy a secret-bearing template or create the repository-root `.env`. Never commit it.

Required in production:

- `NODE_ENV=production`
- `JWT_SECRET` with at least 32 characters
- `DB_HOST`, `DB_PORT`, `DB_NAME`, `DB_USER`, `DB_PASSWORD` or equivalent `DATABASE_URL`/`MYSQL_URL`
- `PORT`
- `PUBLIC_API_URL`
- `CLIENT_URL`
- `ALLOWED_ORIGINS`
- `ADMIN_EMAIL` and `ADMIN_PASSWORD`

Database SSL variables recognized by code but omitted from the included template:

- `DB_SSL`
- `DB_SSL_CA`
- `DB_SSL_REJECT_UNAUTHORIZED`
- `DB_ALLOW_PUBLIC_KEY_RETRIEVAL`

See [Environment Configuration](PROJECT_DOCUMENTATION.md#20-environment-configuration) for the full grouped list.

## Database initialization

```bash
npm ci
npm run migrate
npm run seed
npm start
```

`npm run seed` calls `runMigrations()` and `runMigrations()` synchronizes Sequelize models and seeds production essentials.

Startup also calls `sequelize.sync()` and `seedProductionEssentials()` automatically, so migration and startup are somewhat coupled. In production, keep the database deployment state under observation and decide whether separate migration execution is needed.

## Direct runtime deployment

```bash
npm ci
npm start
```

Or for development:

```bash
npm run dev
```

The server listens on `PORT` or `5000` and performs five database connection attempts, three seconds apart.

## Frontend deployment

The repository does not contain the frontend. Deploy a Vite-compatible frontend separately and configure:

- API base URL to match `PUBLIC_API_URL`/backend origin
- `CLIENT_URL` to match the deployed frontend origin
- `ALLOWED_ORIGINS` to include the frontend origin(s)
- `CORS_STRICT=true` if Vercel preview fallback should be disabled

The backend includes built-in allowed origins for the two configured Vercel domains and allows matching Vercel preview hosts unless strict CORS is enabled.

## External service setup

### MySQL

Create an account with access to the target database. TLS can be enabled through `DB_SSL` or database URL SSL parameters. The application sets a connection pool and retry policy.

### Cloudinary

Set all of `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET`. With partial or missing credentials, local disk uploads are used.

### Razorpay

Set database settings or environment credentials for key ID and secret. A Razorpay order is created only after checkout when credentials are configured.

### WhatsApp

Set `WHATSAPP_CLOUD_API_TOKEN` and `WHATSAPP_PHONE_NUMBER_ID`. `WHATSAPP_API_VERSION` defaults to `v21.0`. Without both values, the application logs fallback link-only notifications.

### SMTP

Set host, port, credentials, secure mode, and from address. Delivery of status and delivered-invoice emails depends on these values.

## Reverse proxy/TLS

The app sets `trust proxy` to `1` and Helmet security headers. Configure TLS and HTTPS at the actual host or reverse proxy, but no reverse-proxy configuration is included here.

## Post-deployment verification

1. Call `/api/health` and require database `connected`.
2. Call `/api/config` and verify live business settings.
3. Call `/api/categories` and `/api/products`.
4. Verify CORS from the deployed frontend origin.
5. Log in through `/api/auth/admin/login`.
6. Execute the unit test suite: `npm test`.
7. If a MySQL test environment and running server are available, execute `node tests/e2e-workflow.mjs` with `PORT` and test admin credentials. This script mutates and cleans test data.

No readiness/liveness probes beyond `/api/health` are defined.

## Rollback

No automated rollback mechanism exists.

Recommended manual process because no infrastructure is identified:

1. Record the previous application artifact/revision and database state.
2. Stop routing traffic to the new revision.
3. Restore the previous application revision.
4. Re-run `/api/health` and smoke tests.
5. Do not reverse `sequelize.sync()` or migration changes unless a database rollback plan is independently available.

## Not identified

- Docker image build/push
- Container registry
- Kubernetes deployment
- Terraform/Pulumi/CloudFormation
- GitHub Actions/Azure DevOps/Jenkins
- Hosted DNS, certificate, load balancer, or CDN configuration
- Blue/green, canary, rolling, or immutable deployment automation
- Automated backup and restore job