# Esmaili Commerce

Persian right-to-left retail storefront and catalog management foundation. The workspace includes a Next.js storefront and a Medusa backend.

## Local development

1. Use Node 24 and pnpm 11.19.0.
2. Copy `apps/backend/.env.example` to `apps/backend/.env`. Set your local `DATABASE_URL` and generate your own values for the three blank secret fields. `AUTH_MFA_ENCRYPTION_KEY` is required for two-step login, which every catalog operator screen needs.
3. Copy `apps/storefront/.env.local.example` to `apps/storefront/.env.local`.
4. Run `docker compose up -d postgres`.
5. Run `pnpm install`, then `pnpm --dir apps/backend medusa db:migrate`.
6. Run `pnpm dev:backend` and `pnpm dev:storefront` in separate terminals.

Medusa and its admin run at `http://localhost:9000` and `http://localhost:9000/app`. The storefront runs at `http://localhost:3000`. The «عملیات کاتالوگ» screens open only after the admin user enables two-step login in their profile.

## Verification

Run `pnpm verify`, then `pnpm --dir apps/backend test:integration:http`, then `pnpm test:e2e`.

The HTTP integration suite creates a temporary database and can take several minutes on its first run. Local Playwright checks use the installed Google Chrome channel. `CI=true` selects bundled Chromium.

## Phase boundary

This phase contains infrastructure, configuration, the public RTL shell, and test and security baselines only. Catalog, authentication, wallet, cart, orders, Hesabfa compatibility, and Zarinpal are separate plans.

## License

The source is available under the [MIT license](LICENSE).
