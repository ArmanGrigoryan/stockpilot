// Pure inventory rules (no database access) so they are easy to test. Money is integer cents.

export type StockStatus = "IN_STOCK" | "LOW" | "OUT";

/** Public availability. LOW means at or below the reorder threshold (but not empty). */
export function stockStatus(total: number, lowStockAt: number): StockStatus {
  if (total <= 0) return "OUT";
  return total <= lowStockAt ? "LOW" : "IN_STOCK";
}

/** Admin alert: at or below the threshold, including empty. */
export const needsReorder = (total: number, lowStockAt: number) => total <= lowStockAt;

/** Valid quantity for a stock operation: a whole number from 1 to 100000. */
export const validQty = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 100_000;

/** Valid adjustment delta: a whole non-zero number within +-100000. */
export const validDelta = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n) && n !== 0 && Math.abs(n) <= 100_000;

/** Internal stock value at cost price. */
export const stockValueCents = (rows: { qty: number; costCents: number }[]) => rows.reduce((s, r) => s + r.qty * r.costCents, 0);

/** What the shop could sell the stock for at list price. */
export const retailValueCents = (rows: { qty: number; priceCents: number }[]) => rows.reduce((s, r) => s + r.qty * r.priceCents, 0);

/** Margin of one variant as a whole percentage of price (0 when the price is 0). */
export const marginPct = (priceCents: number, costCents: number) => (priceCents <= 0 ? 0 : Math.round(((priceCents - costCents) / priceCents) * 100));

export type MoverRow = { variantId: string; stock: number; sold: number };

/** Fast movers: most units sold in the period (sold > 0), best first. */
export const fastMovers = (rows: MoverRow[], limit = 5) =>
  rows.filter((r) => r.sold > 0).sort((a, b) => b.sold - a.sold || a.variantId.localeCompare(b.variantId)).slice(0, limit);

/** Slow movers: stock on hand but nothing sold in the period, biggest stock first. */
export const slowMovers = (rows: MoverRow[], limit = 5) =>
  rows.filter((r) => r.stock > 0 && r.sold === 0).sort((a, b) => b.stock - a.stock || a.variantId.localeCompare(b.variantId)).slice(0, limit);

/** Direction of each ledger type: transfers are recorded as a pair of movements. */
export const isOutgoing = (type: string, delta: number) => delta < 0 || type === "SALE" || type === "TRANSFER_OUT";

export type TransferCheck = "OK" | "SAME_WAREHOUSE" | "BAD_QTY";
export function checkTransfer(from: string, to: string, qty: number): TransferCheck {
  if (from === to) return "SAME_WAREHOUSE";
  if (!validQty(qty)) return "BAD_QTY";
  return "OK";
}

/** Normalises an SKU: trimmed, upper case, letters, digits and dashes only. Returns null when invalid. */
export function normSku(s: string): string | null {
  const v = s.trim().toUpperCase();
  return /^[A-Z0-9][A-Z0-9-]{1,23}$/.test(v) ? v : null;
}

export const slugify = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
