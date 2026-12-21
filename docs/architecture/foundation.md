# Foundation architecture

## Ownership

- `apps/storefront`: public Persian RTL presentation and indexable content; never authoritative for commerce state.
- `apps/backend`: Medusa API, admin, and future authoritative commerce workflows.
- `packages/store-config`: non-secret business identity, locale, fulfillment flags, and public navigation shared by workspace consumers.

## Local ports

- Storefront: `http://localhost:3000`
- Medusa API and admin: `http://localhost:9000` and `http://localhost:9000/app`
- PostgreSQL: `127.0.0.1:5432`

## Security baseline

The backend accepts exact configured CORS origins and requires secrets from the environment. The storefront emits baseline browser headers. CSP is report-only until monitored with real integrations; production HSTS begins at `max-age=300` without subdomain coverage or preload.

## Later consumers

- Catalog, pricing, and media consumes Medusa, PostgreSQL, `Container`, tokens, and shared config.
- Accounts and wallet consumes the Medusa auth boundary, exact CORS, PostgreSQL, and security-test harness.
- Cart and manual ordering consumes authenticated backend ownership and the shell's account and cart routes.
- Trust and SEO consumes the public shell, metadata base, and shared business configuration.
- Zarinpal and wallet checkout consumes only server-owned stored totals and later provider-specific verification code.
- Production operations consumes Compose concepts but selects its own host, proxy, object storage, backups, and monitoring.
