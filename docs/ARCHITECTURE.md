# Architecture Reference

## Scope and confirmation status

This document describes only components identified in the repository. It does **not** assume a frontend source tree, cloud account, container platform, Kubernetes cluster, load balancer, DNS provider, or CI/CD provider.

## High-Level System Architecture

```mermaid
flowchart LR
    Browser[Customer/Admin Browser or API Client]
    API[Express API]
    DB[(MySQL via Sequelize)]
    Local[Local uploads directory]
    Cloudinary[Cloudinary optional]
    Razorpay[Razorpay API optional]
    WhatsApp[Meta WhatsApp Cloud API optional]
    SMTP[SMTP provider optional]

    Browser -->|HTTP/HTTPS JSON| API
    API -->|Sequelize SQL| DB
    API -->|Multer disk upload| Local
    API -.->|If configured| Cloudinary
    API -->|Create/refund orders| Razorpay
    API -.->|Send messages| WhatsApp
    API -.->|Status/PDF email| SMTP
```

## Application Request Flow

```mermaid
sequenceDiagram
    participant C as Browser/API Client
    participant E as Express
    participant V as Validator/Auth/CORS
    participant R as Route Handler
    participant S as Sequelize
    participant D as MySQL

    C->>E: HTTP request
    E->>V: Helmet, CORS, JSON, rate limiter
    V->>R: Allowed request
    R->>S: Model/query/transaction
    S->>D: SQL
    D-->>S: Result
    S-->>R: Model/result
    R-->>C: JSON or PDF/CSV/static response
```

## Frontend-to-Backend Communication

```mermaid
flowchart LR
    SPA[External Vite frontend, source not in repository]
    Config[/api/config]
    Catalog[/api/categories + /api/products]
    Cart[/api/cart]
    Orders[/api/orders + /api/orders/track]
    Auth[/api/auth/admin/login]
    Admin[/api/admin/*]
    API[Express API]

    SPA --> Config
    SPA --> Catalog
    SPA --> Cart
    SPA --> Orders
    SPA --> Auth
    Auth --> Admin
    Config --> API
    Catalog --> API
    Cart --> API
    Orders --> API
    Admin --> API
```

No frontend files are included. The repository confirms the likely contract through `VITE_*` variable names in `env`, API URLs, CORS origin handling, and route definitions, but the frontend implementation itself is not available for verification.

## Infrastructure Architecture

```mermaid
flowchart TB
    subgraph UnidentifiedHosting[Hosting details not identified]
        Node[Node.js process]
    end

    Internet[Internet/Vercel/frontend deployment, not provisioned in repo]
    Node --> DB[(MySQL database)]
    Node --> Files[/uploads/products local storage]

    Internet -.->|Public API traffic| Node
```

Confirmed infrastructure is limited to a Node process and externally reachable MySQL. Cloud providers and orchestration are not declared in source.

## CI/CD Pipeline

```mermaid
flowchart LR
    Commit[Developer commit]
    Install[npm install/ci]
    Test[node --test tests/*.test.js]
    Start[npm start]
    Migrate[npm run migrate]
    Deploy[Manual/external deployment process]

    Commit --> Install
    Install --> Test
    Test --> Migrate
    Migrate --> Start
    Start --> Deploy
```

This is a conceptual sequence from package scripts. No repository CI trigger or automated deployment stage was found.

## Docker/Kubernetes Deployment Flow

```mermaid
flowchart LR
    Source[Repository source]
    Build[No Docker build definition found]
    Registry[No container registry found]
    Deploy[No Kubernetes manifest found]
    Runtime[Manual Node.js process]

    Source -.-> Build -.-> Registry -.-> Deploy -.-> Runtime
```

**Not implemented or not identified:** Dockerfile, Compose, container registry, Kubernetes, Helm, and orchestration resources.

## Network Architecture

```mermaid
flowchart LR
    Browser[Browser]
    Frontend[Deployed frontend, location unknown]
    ApiHost[Express host, location unknown]
    DB[MySQL host, location unknown]

    Browser --> Frontend
    Browser -->|CORS-controlled API requests| ApiHost
    ApiHost -->|TCP 3306 by default| DB
```

Confirmed ports: API `5000` default, MySQL `3306` default. Reverse proxies, public listeners, TLS termination, DNS, firewalls, ingress, and load balancing are not identified.

## Authentication and Security Flow

```mermaid
sequenceDiagram
    participant A as Admin Browser
    participant Auth as /api/auth/admin/login
    participant DB as MySQL
    participant Admin as /api/admin/*

    A->>Auth: email + password
    Auth->>DB: Find active admin
    DB-->>Auth: password hash
    Auth->>Auth: bcrypt compare
    Auth-->>A: JWT Bearer token
    A->>Admin: Authorization: Bearer token
    Admin->>Admin: jwt.verify + live Admin lookup
    alt Valid/admin active
        Admin-->>A: Protected result
    else Invalid/disabled
        Admin-->>A: 401 or 403
    end
```

The server also secures public signed links with HMAC-SHA-256 derived from `JWT_SECRET`:

- Invoice link: `invoice:<ORDER_NUMBER>`
- Delivery partner link: `delivery:<ORDER_NUMBER>`

These are capability links, not full user sessions.

## Data Flow

```mermaid
flowchart LR
    Customer[Customer]
    Cart[Guest Cart]
    Checkout[Checkout]
    Tx[MySQL Transaction]
    Order[Order + Items]
    Payment[Payment Record]
    Stock[Stock + Inventory Log]
    CustomerDB[Customer Record]
    Notify[WhatsApp/Email]

    Customer --> Cart
    Cart --> Checkout
    Checkout --> Tx
    Tx --> Order
    Tx --> Payment
    Tx --> Stock
    Tx --> CustomerDB
    Order --> Notify
```

## Database Relationships

- Category 1-to-many Products
- Product 1-to-many Images
- Product 1-to-many Variants
- Customer 1-to-many Orders
- Order 1-to-many Items
- Order 1-to-many Status History
- Order 1-to-many Payments
- Order 1-to-one Shipping Detail
- Order 1-to-many WhatsApp Notification logs
- Product 1-to-many Inventory Transactions
- Coupon 1-to-many Coupon Usage
- Coupon Usage belongs to Order and Customer

## Application startup flow

1. Load `.env` from the repository root.
2. Validate production JWT configuration.
3. Resolve database settings from `DATABASE_URL`, `MYSQL_URL`, or individual variables.
4. Retry MySQL authentication five times in `server.js`.
5. Run `sequelize.sync()`.
6. Seed/create essential admin, settings, and categories.
7. Create the Express app and listen on the configured port.

The server does not begin accepting HTTP traffic before database initialization succeeds.