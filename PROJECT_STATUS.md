# PROJECT_STATUS – 12 StockPilot

**Status:** complete except the limitations below.

## Links
- Repo: https://github.com/ArmanGrigoryan/stockpilot (branch `main`)
- Live demo: https://stockpilot-wheat.vercel.app (Vercel Hobby + Neon free Postgres)
- Demo logins (fake): `owner@stockpilot.demo` (owner), `staff@stockpilot.demo` (staff), password `demo1234`

## Architecture
Same foundation as 01-11, new domain: Category, Product, Variant (SKU, price, internal cost, reorder threshold), Warehouse, Supplier, StockLevel, Movement (ledger), Enquiry. Pure rules in `src/lib/rules.ts` (availability status, reorder alert, value, margin, fast/slow movers, transfer check, SKU/slug); `src/lib/stock.ts` is the service layer (single `applyMove` primitive, guarded decrement, per-variant advisory lock, all-or-nothing sales, paired transfers, counts). `src/lib/catalog.ts` is the public query that selects only public fields. Raw SQL in the migration adds CHECK constraints and the ledger-immutability trigger.

## Verified (actually run)
- `npx vitest run`: 27 passed (11 rules; 16 integration: purchase ledger row with balance, invalid quantities, oversell refused with nothing changed, all-or-nothing multi-line sale, 10 simultaneous sales of 4 units sell exactly 4, transfer pair with shared reference, same-warehouse and short-source refused, 12 opposite simultaneous transfers without deadlock, adjustment reason required and never below zero, count records difference and nothing when equal, database rejects ledger UPDATE/DELETE and negative stock, duplicate/invalid SKU, update variant, enquiry never changes stock, inactive variant cannot move).
- Playwright e2e locally: 4 passed (EN/NL/FR, search, category filter, honest availability, no cost/supplier data in public HTML, sitemap with products; enquiry leaves stock unchanged; login guard and owner-only pages; full stock journey receive/oversell refused/sale/transfer/same-warehouse refused/adjust/count with exact levels, ledger rows and public availability, owner-only cost value).
- Playwright e2e against the production URL: 4 passed.
- `npm run build`, `npx tsc --noEmit`, `npx eslint src prisma` clean; `node scripts/check-i18n.mjs` ok.
- A real bug was found and fixed during testing: queued transfers waiting on the advisory lock exceeded Prisma's 5 s default transaction timeout under contention; stock transactions now use a 30 s timeout / 15 s max wait (nothing was ever partially applied).

## Known limitations
- No emails/payments/customer accounts; no purchase-order documents; no CSV import/export.
- Stock can never be negative (stricter than "where configured"; no per-warehouse switch).
- Product text is edited only in the shared name field at creation (same text in all languages); no image upload.
- Accessibility audit / Lighthouse not run; layouts not screenshot-reviewed.
- Demo and production share one Neon database; `npx prisma db seed` resets it (TRUNCATE is the ledger maintenance reset).

## Next action
Project 13 (RentHub).
