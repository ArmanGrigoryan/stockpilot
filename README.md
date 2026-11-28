# StockPilot

A demo online catalogue and warehouse back office. Customers browse products with honest availability and send enquiries; staff run purchases, sales, transfers, adjustments and stock counts against an **immutable stock ledger** that can never take stock below zero.

All businesses, products and prices are fictional.

## Features

**Public site (EN / NL / FR)**
- Home, catalogue with text search and category filter, product pages with options (SKUs), price and availability (**In stock / Low stock – only N left / Out of stock**, totalled over all warehouses).
- Enquiry form per product. An enquiry never reserves or changes stock.
- Cost prices, thresholds, suppliers and warehouses never leave the server (public queries select only public fields; an e2e test checks the page HTML).
- SEO: per-page metadata and hreflang, sitemap with active product pages, `robots.txt`, `Product` JSON-LD from real data only. Admin, login and thank-you pages are `noindex`.

**Back office (`/{lang}/admin`, login required, roles OWNER / STAFF)**
- Dashboard: stock value at cost (owner only) and at list price, SKUs to reorder, low-stock/empty list, fast movers and slow movers (last 30 days), recent movements.
- Stock: receive purchase, record sale, transfer between warehouses, adjust (reason required), stock count; per-warehouse levels.
- Movements: the full ledger with running balance, filter by type and SKU.
- Products and SKUs: create products (owner), edit price, cost, reorder threshold and active flag, margin; enquiries inbox; warehouses and suppliers (owner); activity log (owner).

**Stock guarantees (tested)**
- Every change goes through one function that updates the level and appends a ledger row in a single transaction.
- Outgoing quantities use a guarded update (`qty >= needed`), so 10 simultaneous sales of the last 4 units sell exactly 4.
- A database `CHECK (qty >= 0)` blocks negative stock even for raw writes; a trigger makes ledger rows immutable (corrections are new movements).
- Per-variant advisory locks make opposite simultaneous transfers safe (no deadlocks); multi-line sales are all-or-nothing.

## Stack
Next.js 16 (App Router) · TypeScript · Tailwind CSS 4 · PostgreSQL + Prisma 7 · Auth.js v5 · Zod · Vitest · Playwright. Dictionary i18n with a key-parity check.

## Run locally
```bash
npm install
cp .env.example .env        # fill in DATABASE_URL, DIRECT_URL, AUTH_SECRET
npx prisma migrate deploy
npx prisma db seed          # demo data; also resets it
npm run dev
```
Demo logins (fake): `owner@stockpilot.demo` (owner), `staff@stockpilot.demo` (staff), password `demo1234`.

## Tests
```bash
npx vitest run              # 11 rule unit tests + 16 integration tests (use the configured database)
npm run build && npx playwright test
BASE_URL=https://your-deployment.vercel.app npx playwright test
node scripts/check-i18n.mjs
```

## Deploy
Vercel (Hobby) + Neon (free Postgres). Set `DATABASE_URL`, `DIRECT_URL`, `AUTH_SECRET`, `AUTH_TRUST_HOST=true`, `NEXT_PUBLIC_SITE_URL`.

## Limitations
No emails, payments or customer accounts; no purchase-order documents (receiving is recorded directly); stock is never negative anywhere (not configurable per warehouse); polling instead of WebSockets.
