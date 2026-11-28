import { randomBytes } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { checkTransfer, normSku, slugify, validDelta, validQty } from "@/lib/rules";

export class StockError extends Error {
  constructor(
    public code: "INVALID" | "NOT_FOUND" | "INSUFFICIENT" | "SAME_WAREHOUSE" | "DUPLICATE" | "INACTIVE",
    public detail?: string,
  ) {
    super(code);
  }
}

type Tx = Prisma.TransactionClient;
type MoveType = "PURCHASE" | "SALE" | "TRANSFER_OUT" | "TRANSFER_IN" | "ADJUSTMENT" | "COUNT";

type Move = { variantId: string; warehouseId: string; delta: number; type: MoveType; actor: string; reference?: string; note?: string; supplierId?: string };

/** Interactive transaction with a generous timeout: operations on the same variant queue behind an advisory lock, so waiting must not count as failure. */
const inTx = <T>(fn: (tx: Tx) => Promise<T>) => db.$transaction(fn, { maxWait: 15_000, timeout: 30_000 });

const ref = (prefix: string) => `${prefix}-${randomBytes(3).toString("hex").toUpperCase()}`;

/** Serialises stock changes per variant so concurrent operations (and opposite transfers) can never deadlock or interleave. */
const lockVariant = (tx: Tx, variantId: string) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"variant:" + variantId}))`;

/**
 * The single place where stock changes. Updates the level and appends the immutable ledger row in the caller's transaction.
 * Outgoing quantities are taken with a guarded UPDATE (qty >= needed), so stock can never go below zero.
 */
async function applyMove(tx: Tx, m: Move) {
  const variant = await tx.variant.findUnique({ where: { id: m.variantId } });
  const warehouse = await tx.warehouse.findUnique({ where: { id: m.warehouseId } });
  if (!variant || !warehouse) throw new StockError("NOT_FOUND");
  if (!variant.active || !warehouse.active) throw new StockError("INACTIVE", variant.sku);
  await lockVariant(tx, m.variantId);
  await tx.stockLevel.upsert({ where: { variantId_warehouseId: { variantId: m.variantId, warehouseId: m.warehouseId } }, update: {}, create: { variantId: m.variantId, warehouseId: m.warehouseId, qty: 0 } });
  if (m.delta < 0) {
    const res = await tx.stockLevel.updateMany({ where: { variantId: m.variantId, warehouseId: m.warehouseId, qty: { gte: -m.delta } }, data: { qty: { decrement: -m.delta } } });
    if (res.count === 0) throw new StockError("INSUFFICIENT", variant.sku);
  } else {
    await tx.stockLevel.update({ where: { variantId_warehouseId: { variantId: m.variantId, warehouseId: m.warehouseId } }, data: { qty: { increment: m.delta } } });
  }
  const level = await tx.stockLevel.findUniqueOrThrow({ where: { variantId_warehouseId: { variantId: m.variantId, warehouseId: m.warehouseId } } });
  return tx.movement.create({ data: { variantId: m.variantId, warehouseId: m.warehouseId, type: m.type, qtyDelta: m.delta, balanceAfter: level.qty, reference: m.reference, note: m.note, supplierId: m.supplierId, actor: m.actor } });
}

const log = (tx: Tx, actor: string, action: string, entity: string, entityId?: string, detail?: string) => tx.activityLog.create({ data: { actor, action, entity, entityId, detail } });

/** Goods received from a supplier. */
export async function receivePurchase(i: { variantId: string; warehouseId: string; qty: number; supplierId?: string; reference?: string }, actor: string) {
  if (!validQty(i.qty)) throw new StockError("INVALID");
  return inTx(async (tx) => {
    if (i.supplierId && !(await tx.supplier.findUnique({ where: { id: i.supplierId } }))) throw new StockError("NOT_FOUND");
    const m = await applyMove(tx, { variantId: i.variantId, warehouseId: i.warehouseId, delta: i.qty, type: "PURCHASE", actor, supplierId: i.supplierId || undefined, reference: i.reference?.trim() || ref("PO") });
    await log(tx, actor, "stock.purchase", "Movement", m.id, `+${i.qty}`);
    return m;
  });
}

/** A sale of one or more lines. All-or-nothing: if any line is short, nothing is taken. */
export async function recordSale(i: { reference?: string; lines: { variantId: string; warehouseId: string; qty: number }[] }, actor: string) {
  if (i.lines.length === 0 || i.lines.length > 50 || i.lines.some((l) => !validQty(l.qty))) throw new StockError("INVALID");
  const reference = i.reference?.trim() || ref("SO");
  // Stable order avoids deadlocks between simultaneous sales that share variants.
  const lines = [...i.lines].sort((a, b) => a.variantId.localeCompare(b.variantId) || a.warehouseId.localeCompare(b.warehouseId));
  return inTx(async (tx) => {
    const out = [];
    for (const l of lines) out.push(await applyMove(tx, { variantId: l.variantId, warehouseId: l.warehouseId, delta: -l.qty, type: "SALE", actor, reference }));
    await log(tx, actor, "stock.sale", "Movement", out[0].id, `${reference} ${lines.length} line(s)`);
    return out;
  });
}

/** Moves stock between warehouses as a linked pair of ledger rows. */
export async function transferStock(i: { variantId: string; fromId: string; toId: string; qty: number }, actor: string) {
  const c = checkTransfer(i.fromId, i.toId, i.qty);
  if (c === "SAME_WAREHOUSE") throw new StockError("SAME_WAREHOUSE");
  if (c !== "OK") throw new StockError("INVALID");
  const reference = ref("TR");
  return inTx(async (tx) => {
    const out = await applyMove(tx, { variantId: i.variantId, warehouseId: i.fromId, delta: -i.qty, type: "TRANSFER_OUT", actor, reference });
    const inn = await applyMove(tx, { variantId: i.variantId, warehouseId: i.toId, delta: i.qty, type: "TRANSFER_IN", actor, reference });
    await log(tx, actor, "stock.transfer", "Movement", out.id, `${reference} ${i.qty}`);
    return [out, inn];
  });
}

/** Manual correction (damage, loss, found stock). A reason is required. */
export async function adjustStock(i: { variantId: string; warehouseId: string; delta: number; reason: string }, actor: string) {
  const reason = i.reason.trim();
  if (!validDelta(i.delta) || reason.length < 3 || reason.length > 200) throw new StockError("INVALID");
  return inTx(async (tx) => {
    const m = await applyMove(tx, { variantId: i.variantId, warehouseId: i.warehouseId, delta: i.delta, type: "ADJUSTMENT", actor, note: reason, reference: ref("ADJ") });
    await log(tx, actor, "stock.adjustment", "Movement", m.id, `${i.delta > 0 ? "+" : ""}${i.delta}: ${reason}`);
    return m;
  });
}

/** Stock count: sets the level to the counted quantity by recording the difference. Returns the delta (0 = already correct, nothing recorded). */
export async function countStock(i: { variantId: string; warehouseId: string; counted: number }, actor: string) {
  if (!Number.isInteger(i.counted) || i.counted < 0 || i.counted > 1_000_000) throw new StockError("INVALID");
  return inTx(async (tx) => {
    await lockVariant(tx, i.variantId);
    const level = await tx.stockLevel.findUnique({ where: { variantId_warehouseId: { variantId: i.variantId, warehouseId: i.warehouseId } } });
    const delta = i.counted - (level?.qty ?? 0);
    if (delta === 0) return 0;
    const m = await applyMove(tx, { variantId: i.variantId, warehouseId: i.warehouseId, delta, type: "COUNT", actor, note: `counted ${i.counted}`, reference: ref("CNT") });
    await log(tx, actor, "stock.count", "Movement", m.id, `${i.counted} (${delta > 0 ? "+" : ""}${delta})`);
    return delta;
  });
}

// ---- Catalogue management ----

export const productInput = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(400).default(""),
  categoryId: z.string().min(1),
  sku: z.string().trim(),
  label: z.string().trim().min(1).max(40),
  priceCents: z.number().int().min(0).max(10_000_000),
  costCents: z.number().int().min(0).max(10_000_000),
  lowStockAt: z.number().int().min(0).max(100_000).default(5),
});

/** Creates a product with its first variant. The same name is used in all three languages until edited. */
export async function createProduct(raw: unknown, actor: string) {
  const p = productInput.safeParse(raw);
  if (!p.success) throw new StockError("INVALID");
  const i = p.data;
  const sku = normSku(i.sku);
  if (!sku) throw new StockError("INVALID");
  if (!(await db.category.findUnique({ where: { id: i.categoryId } }))) throw new StockError("NOT_FOUND");
  if (await db.variant.findUnique({ where: { sku } })) throw new StockError("DUPLICATE", sku);
  const base = slugify(i.name) || "product";
  const slug = (await db.product.findUnique({ where: { slug: base } })) ? `${base}-${randomBytes(2).toString("hex")}` : base;
  const desc = i.description || i.name;
  return inTx(async (tx) => {
    const product = await tx.product.create({ data: { slug, nameEn: i.name, nameNl: i.name, nameFr: i.name, descEn: desc, descNl: desc, descFr: desc, categoryId: i.categoryId, variants: { create: { sku, label: i.label, priceCents: i.priceCents, costCents: i.costCents, lowStockAt: i.lowStockAt } } } });
    await log(tx, actor, "product.created", "Product", product.id, `${sku} ${i.name}`);
    return product;
  });
}

export const variantInput = z.object({ priceCents: z.number().int().min(0).max(10_000_000), costCents: z.number().int().min(0).max(10_000_000), lowStockAt: z.number().int().min(0).max(100_000), active: z.boolean() });

export async function updateVariant(variantId: string, raw: unknown, actor: string) {
  const p = variantInput.safeParse(raw);
  if (!p.success) throw new StockError("INVALID");
  return inTx(async (tx) => {
    const v = await tx.variant.findUnique({ where: { id: variantId } });
    if (!v) throw new StockError("NOT_FOUND");
    await tx.variant.update({ where: { id: variantId }, data: p.data });
    await log(tx, actor, "variant.updated", "Variant", variantId, `${v.sku} price ${p.data.priceCents} cost ${p.data.costCents}`);
  });
}

export async function createWarehouse(i: { code: string; name: string }, actor: string) {
  const code = i.code.trim().toUpperCase();
  const name = i.name.trim();
  if (!/^[A-Z0-9-]{2,10}$/.test(code) || name.length < 2 || name.length > 60) throw new StockError("INVALID");
  if (await db.warehouse.findUnique({ where: { code } })) throw new StockError("DUPLICATE", code);
  return inTx(async (tx) => {
    const w = await tx.warehouse.create({ data: { code, name } });
    await log(tx, actor, "warehouse.created", "Warehouse", w.id, code);
    return w;
  });
}

export async function createSupplier(i: { name: string; email?: string }, actor: string) {
  const name = i.name.trim();
  const email = i.email?.trim() || null;
  if (name.length < 2 || name.length > 80 || (email && !z.string().email().safeParse(email).success)) throw new StockError("INVALID");
  if (await db.supplier.findUnique({ where: { name } })) throw new StockError("DUPLICATE", name);
  return inTx(async (tx) => {
    const s = await tx.supplier.create({ data: { name, email } });
    await log(tx, actor, "supplier.created", "Supplier", s.id, name);
    return s;
  });
}

// ---- Public enquiries ----

export const enquiryInput = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(120),
  message: z.string().trim().max(500).optional(),
  lines: z.array(z.object({ variantId: z.string().min(1), quantity: z.number().int().min(1).max(1000) })).min(1).max(20),
});

/** A customer's enquiry. It never reserves or changes stock; it only tells the shop what they want. */
export async function createEnquiry(raw: unknown) {
  const p = enquiryInput.safeParse(raw);
  if (!p.success) throw new StockError("INVALID");
  const i = p.data;
  const found = await db.variant.findMany({ where: { id: { in: i.lines.map((l) => l.variantId) }, active: true, product: { active: true } }, select: { id: true } });
  if (found.length !== new Set(i.lines.map((l) => l.variantId)).size) throw new StockError("NOT_FOUND");
  return inTx(async (tx) => {
    const e = await tx.enquiry.create({ data: { name: i.name, email: i.email.toLowerCase(), message: i.message || null, lines: { create: i.lines.map((l) => ({ variantId: l.variantId, quantity: l.quantity })) } } });
    await log(tx, "customer", "enquiry.created", "Enquiry", e.id, `#${e.enquiryNo}`);
    return e;
  });
}

export async function handleEnquiry(enquiryId: string, actor: string) {
  const e = await db.enquiry.findUnique({ where: { id: enquiryId } });
  if (!e) throw new StockError("NOT_FOUND");
  await db.$transaction([db.enquiry.update({ where: { id: enquiryId }, data: { status: "HANDLED" } }), db.activityLog.create({ data: { actor, action: "enquiry.handled", entity: "Enquiry", entityId: enquiryId } })]);
}

/** Total stock of each variant across active warehouses. */
export async function totalsByVariant(variantIds?: string[]) {
  const rows = await db.stockLevel.groupBy({ by: ["variantId"], where: { warehouse: { active: true }, ...(variantIds ? { variantId: { in: variantIds } } : {}) }, _sum: { qty: true } });
  return new Map(rows.map((r) => [r.variantId, r._sum.qty ?? 0]));
}
