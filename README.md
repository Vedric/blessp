![BLE$$ P — Streetwear, from storefront to fulfillment](.github/project-banner.svg)

# BLE$$ P · Streetwear storefront

A shopper adds the last medium hoodie to a guest cart, signs in and checks out. What happens if another customer requests the same size, or the payment provider delivers the same event twice?

BLE$$ P pairs a React and TypeScript storefront with an Express API and PostgreSQL. It tracks stock by size and color, reserves items for 30 minutes and treats payment and fulfillment as separate events.

<p align="center">
  <img src="https://react.dev/favicon.ico" height="30" title="React" alt="React"> &nbsp;
  <img src="https://explore-feed.github.com/topics/typescript/typescript.png" height="30" title="TypeScript" alt="TypeScript"> &nbsp;
  <img src="https://avatars.githubusercontent.com/u/65625612?s=200&v=4" height="30" title="Vite" alt="Vite"> &nbsp;
  <img src="https://avatars.githubusercontent.com/u/67109815?s=200&v=4" height="30" title="Tailwind CSS" alt="Tailwind CSS"> &nbsp;
  <img src="https://avatars.githubusercontent.com/u/9950313?s=200&v=4" height="30" title="Node.js" alt="Node.js"> &nbsp;
  <img src="https://github.com/expressjs.png?size=64" height="30" title="Express" alt="Express"> &nbsp;
  <img src="https://avatars.githubusercontent.com/u/17219288?s=200&v=4" height="30" title="Prisma" alt="Prisma"> &nbsp;
  <img src="https://www.postgresql.org/media/img/about/press/elephant.png" height="30" title="PostgreSQL" alt="PostgreSQL"> &nbsp;
  <img src="https://avatars.githubusercontent.com/u/1529926?s=200&v=4" height="30" title="Redis" alt="Redis"> &nbsp;
  <img src="https://avatars.githubusercontent.com/u/856813?s=200&v=4" height="30" title="Stripe" alt="Stripe"> &nbsp;
  <img src="https://avatars.githubusercontent.com/u/5429470?s=200&v=4" height="30" title="Docker" alt="Docker">
</p>

[Local setup](#local-setup) · [Checkout](#checkout) · [Architecture](#architecture) · [Testing](#testing) · [Deployment](#deployment) · [Release evidence](#release-evidence)

> **Launch status** · Canada is the target market. Provider integrations, commercial rules and staging deployment still require validation. The [launch checklist](docs/LAUNCH_CHECKLIST.md) tracks outstanding work.

## Local setup

Install Node.js 22, npm and Docker Compose. The development stack uses PostgreSQL 16. From the repository root, choose the standard setup or the seeded variant.

```bash
bash scripts/setup-local.sh
# For demo data, replace the previous command with bash scripts/setup-local.sh --seed
npm run dev
```

Open [the storefront](http://localhost:5173) and use [the API](http://localhost:3000). Setup preserves existing configuration, fills missing values and applies migrations without resetting the database. Review `.env.example` and `server/.env.example`. Avoid `prisma db push` on a migration-managed database.

<details>
<summary><strong>Manual installation</strong></summary>

```bash
npm ci
npm --prefix server ci
npm --prefix client ci
node scripts/configure-local.cjs
npm --prefix server run db:generate
# Start PostgreSQL and set DATABASE_URL in server/.env first.
npm run db:migrate
npm run dev
```

</details>

Confirm a new account before signing in. Without a mail provider, development messages stay in `email_outbox` for explicit local inspection. Verification links stay out of logs. Google, Apple and Stripe require separate credentials for live provider testing.

## Checkout

### 🛍️ From cart to fulfillment

| Stage | What the application does |
| --- | --- |
| Cart | Merges the guest cart on sign-in and keeps the selected variants. |
| Order | Calculates prices, coupons and delivery on the server. Reserves inventory in a database transaction. |
| Payment | Verifies signed events and deduplicates updates to orders, loyalty, carts and email. |
| Fulfillment | Tracks delivery separately from financial confirmation. |

The [inventory runbook](docs/runbooks/011-inventory.md) covers variant filters, recorded adjustments and conflicting updates. The [provider guide](docs/runbooks/013-paypal-and-provider-testing.md) covers Stripe cards and wallets, PayPal for Canada, and Google and Apple sign-in.

## Architecture

| Area | Responsibility |
| --- | --- |
| [Storefront](client/src/) | React 19, Vite, Tailwind CSS and i18next. Access tokens stay in memory and refresh uses an HttpOnly cookie. |
| [Features](server/src/features/) | Express routes, Zod validation, services and Prisma repositories. |
| [Core](server/src/core/) | Security, transactions, durable email, caching and observability. |
| [Database](server/prisma/) | Schema, versioned migrations and explicit, idempotent administrator seeding. |
| [Automation](scripts/) | Local configuration and isolated test processes. |

The [OpenAPI contract](docs/openapi.yaml) uses `/api/v1` except for health and metrics. Redis provides caching and shared rate limits. Local limits remain active during a Redis outage. PostgreSQL persists transactional email independently.

## Testing

> **Disposable database only** · The name must end in `_test`, `_audit` or `_ci`. Workers use separate schemas and browser tests use the `e2e` schema. Never target a database containing records you need to keep.

```bash
export TEST_DATABASE_URL='postgresql://postgres:postgres@127.0.0.1:5432/blessp_test'
npm run lint
npm run build:test
node scripts/test-env.cjs node scripts/verify-legacy-migration.cjs
node scripts/test-env.cjs npm --prefix server run test:coverage -- --maxWorkers=2
(cd client && npx --no-install playwright install --with-deps chromium)
node scripts/test-env.cjs npm --prefix client run test:e2e
node scripts/test-env.cjs node scripts/lighthouse.mjs
npm audit
npm --prefix server audit
npm --prefix client audit
```

Run Playwright and Lighthouse sequentially because both use port 3107. The test build disables external integrations and the test harness supplies synthetic credentials. Local Stripe events exercise the order workflow without moving money.

### Browser coverage

```bash
(cd client && npx --no-install playwright install --with-deps chromium firefox webkit)
E2E_CROSS_BROWSER=1 node scripts/test-env.cjs npm --prefix client run test:e2e
```

`deep-ui.spec.ts` covers registration, email confirmation, cart merging, error paths and widths from 320 to 1920 pixels. Firefox uses touch events with matching viewport dimensions. Emulation still needs follow-up checks on physical devices.

CI thresholds are 80% for statements and lines, 70% for branches and 75% for functions. Coverage includes `server/src` except process startup and export files.

## Deployment

Start with the [deployment guide](docs/deployment.md), [migration procedure](docs/runbooks/010-audit-remediation-migration.md) and [production readiness review](docs/PRODUCTION_READINESS.md). Run `npm run check:launch -- --static` to identify pending reviews and missing public notices. A failed gate is expected while these items remain open.

The non-root runtime image includes Prisma CLI and the compiled seed. Replace the digest and protected configuration paths before running these commands. The second command is only for initial administrator creation.

```bash
docker run --rm --env-file /protected/migration.env IMAGE@sha256:DIGEST node_modules/prisma/build/index.js migrate deploy
# First administrator only. Supply ADMIN_EMAIL and ADMIN_PASSWORD through the protected file.
docker run --rm --env-file /protected/production.env IMAGE@sha256:DIGEST prisma/seed.js
```

Treat `VITE_*` values as public build inputs. Store server credentials in a secrets manager. Back up `MFA_ENCRYPTION_KEY` securely. Replacing it without re-encrypting existing factors makes them unreadable.

The release workflow builds and scans one image, publishes it, migrates by digest and verifies the served revision before creating the GitHub release. Validate this workflow in staging before launch.

## Release evidence

The September 2026 reports document local checks and their scope. The original audit predates the fixes.

[Audit baseline](docs/audits/2026-09-16/AUDIT.md) · [Remediation](docs/audits/2026-09-16/CORRECTIFS.md) · [Follow-up](docs/audits/2026-09-16/SUITE.md) · [Chromium](docs/audits/2026-09-16/INTERFACE.md) · [Cross-browser checks](docs/audits/2026-09-16/APPROFONDISSEMENT.md) · [10,000-product benchmark](docs/audits/2026-09-16/FLUIDITE.md) · [Gallery and UX](docs/audits/2026-09-16/EXPERIENCE.md) · [Inventory concurrency](docs/audits/2026-09-16/STOCKS.md) · [Launch review](docs/audits/2026-09-16/LANCEMENT.md)

[Launch guide for a new environment](docs/GUIDE_LANCEMENT.md)
