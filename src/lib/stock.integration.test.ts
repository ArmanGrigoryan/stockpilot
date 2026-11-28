import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { StockError, adjustStock, countStock, createEnquiry, createProduct, createSupplier, createWarehouse, receivePurchase, recordSale, totalsByVariant, transferStock, updateVariant } from "@/lib/stock";

// Runs against the demo database but only touches its own TEST- warehouses, products and variants.
const tag = `T${Date.now() % 1_000_000}`;
let A = "", B = "", category = "", supplier = "";
const productIds: string[] = [];
const variantIds: string[] = [];
let n = 0;

const newVariant = async (stockA = 0) => {
  const p = await createProduct({ name: `Test item ${tag}-${++n}`, categoryId: category, sku: `TEST-${tag}-${n}`, label: "Std", priceCents: 1000, costCents: 400 }, "test");
  const v = await db.variant.findFirstOrThrow({ where: { productId: p.id } });
  productIds.push(p.id);
  variantIds.push(v.id);
  if (stockA > 0) await receivePurchase({ variantId: v.id, warehouseId: A, qty: stockA }, "test");
  return v.id;
};
const level = async (v: string, w: string) => (await db.stockLevel.findUnique({ where: { variantId_warehouseId: { variantId: v, warehouseId: w } } }))?.qty ?? 0;
const movements = (v: string) => db.movement.findMany({ where: { variantId: v }, orderBy: { seq: "asc" } });

beforeAll(async () => {
  category = (await db.category.findFirstOrThrow()).id;
  A = (await createWarehouse({ code: `TA${tag}`.slice(0, 10), name: "Test A" }, "test")).id;
  B = (await createWarehouse({ code: `TB${tag}`.slice(0, 10), name: "Test B" }, "test")).id;
  supplier = (await createSupplier({ name: `Test supplier ${tag}` }, "test")).id;
});
afterAll(async () => {
  await db.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT set_config('app.ledger_maintenance', 'on', true)`; // documented maintenance switch
    await tx.movement.deleteMany({ where: { variantId: { in: variantIds } } });
  });
  await db.enquiryLine.deleteMany({ where: { variantId: { in: variantIds } } });
  await db.enquiry.deleteMany({ where: { email: { endsWith: "@stockpilot-test.example" } } });
  await db.stockLevel.deleteMany({ where: { variantId: { in: variantIds } } });
  await db.product.deleteMany({ where: { id: { in: productIds } } });
  await db.warehouse.deleteMany({ where: { id: { in: [A, B] } } });
  await db.supplier.deleteMany({ where: { id: supplier } });
  await db.activityLog.deleteMany({ where: { actor: "test" } });
  await db.$disconnect();
});

describe("purchases and sales", () => {
  it("a purchase raises the level and writes a ledger row with the balance after", async () => {
    const v = await newVariant();
    await receivePurchase({ variantId: v, warehouseId: A, qty: 12, supplierId: supplier, reference: "PO-X" }, "test");
    expect(await level(v, A)).toBe(12);
    const [m] = await movements(v);
    expect([m.type, m.qtyDelta, m.balanceAfter, m.reference, m.supplierId]).toEqual(["PURCHASE", 12, 12, "PO-X", supplier]);
  });
  it("rejects zero, negative and fractional quantities", async () => {
    const v = await newVariant(5);
    for (const qty of [0, -3, 1.5]) await expect(receivePurchase({ variantId: v, warehouseId: A, qty }, "test")).rejects.toMatchObject({ code: "INVALID" });
    await expect(recordSale({ lines: [{ variantId: v, warehouseId: A, qty: 0 }] }, "test")).rejects.toMatchObject({ code: "INVALID" });
    expect(await level(v, A)).toBe(5);
  });
  it("selling more than the stock fails and changes nothing", async () => {
    const v = await newVariant(3);
    await expect(recordSale({ lines: [{ variantId: v, warehouseId: A, qty: 4 }] }, "test")).rejects.toMatchObject({ code: "INSUFFICIENT" });
    expect(await level(v, A)).toBe(3);
    expect(await movements(v)).toHaveLength(1); // only the purchase
  });
  it("a multi-line sale is all-or-nothing", async () => {
    const ok = await newVariant(10);
    const short = await newVariant(1);
    await expect(recordSale({ lines: [{ variantId: ok, warehouseId: A, qty: 4 }, { variantId: short, warehouseId: A, qty: 2 }] }, "test")).rejects.toBeInstanceOf(StockError);
    expect(await level(ok, A)).toBe(10); // the first line was rolled back
    await recordSale({ reference: "SO-OK", lines: [{ variantId: ok, warehouseId: A, qty: 4 }, { variantId: short, warehouseId: A, qty: 1 }] }, "test");
    expect(await level(ok, A)).toBe(6);
    expect(await level(short, A)).toBe(0);
    expect((await movements(ok)).at(-1)).toMatchObject({ type: "SALE", qtyDelta: -4, balanceAfter: 6, reference: "SO-OK" });
  });
  it("never oversells under 10 simultaneous sales of the last 4 units", async () => {
    const v = await newVariant(4);
    const results = await Promise.allSettled(Array.from({ length: 10 }, () => recordSale({ lines: [{ variantId: v, warehouseId: A, qty: 1 }] }, "test")));
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(4);
    expect(await level(v, A)).toBe(0);
    const sales = (await movements(v)).filter((m) => m.type === "SALE");
    expect(sales.map((m) => m.balanceAfter).sort()).toEqual([0, 1, 2, 3]);
  });
});

describe("transfers", () => {
  it("moves stock between warehouses as a linked pair, total unchanged", async () => {
    const v = await newVariant(10);
    await transferStock({ variantId: v, fromId: A, toId: B, qty: 4 }, "test");
    expect([await level(v, A), await level(v, B)]).toEqual([6, 4]);
    const [out, inn] = (await movements(v)).slice(-2);
    expect([out.type, out.qtyDelta, inn.type, inn.qtyDelta]).toEqual(["TRANSFER_OUT", -4, "TRANSFER_IN", 4]);
    expect(out.reference).toBe(inn.reference);
    expect((await totalsByVariant([v])).get(v)).toBe(10);
  });
  it("rejects the same warehouse, bad quantities and a short source (nothing moves)", async () => {
    const v = await newVariant(3);
    await expect(transferStock({ variantId: v, fromId: A, toId: A, qty: 1 }, "test")).rejects.toMatchObject({ code: "SAME_WAREHOUSE" });
    await expect(transferStock({ variantId: v, fromId: A, toId: B, qty: 0 }, "test")).rejects.toMatchObject({ code: "INVALID" });
    await expect(transferStock({ variantId: v, fromId: A, toId: B, qty: 4 }, "test")).rejects.toMatchObject({ code: "INSUFFICIENT" });
    expect([await level(v, A), await level(v, B)]).toEqual([3, 0]);
  });
  it("opposite simultaneous transfers do not deadlock and keep the total", async () => {
    const v = await newVariant(20);
    await transferStock({ variantId: v, fromId: A, toId: B, qty: 10 }, "test");
    const jobs = Array.from({ length: 12 }, (_, i) => transferStock(i % 2 ? { variantId: v, fromId: A, toId: B, qty: 1 } : { variantId: v, fromId: B, toId: A, qty: 1 }, "test"));
    const results = await Promise.allSettled(jobs);
    expect(results.filter((r) => r.status === "rejected").map((r) => String((r as PromiseRejectedResult).reason?.message ?? r)).join(" | ")).toBe("");
    expect((await level(v, A)) + (await level(v, B))).toBe(20);
  });
});

describe("adjustments and counts", () => {
  it("an adjustment needs a reason and a non-zero change", async () => {
    const v = await newVariant(5);
    await expect(adjustStock({ variantId: v, warehouseId: A, delta: -1, reason: "" }, "test")).rejects.toMatchObject({ code: "INVALID" });
    await expect(adjustStock({ variantId: v, warehouseId: A, delta: 0, reason: "nothing" }, "test")).rejects.toMatchObject({ code: "INVALID" });
    await adjustStock({ variantId: v, warehouseId: A, delta: -2, reason: "Damaged in handling" }, "test");
    expect(await level(v, A)).toBe(3);
    expect((await movements(v)).at(-1)).toMatchObject({ type: "ADJUSTMENT", qtyDelta: -2, note: "Damaged in handling" });
  });
  it("an adjustment can never take stock below zero", async () => {
    const v = await newVariant(2);
    await expect(adjustStock({ variantId: v, warehouseId: A, delta: -3, reason: "Lost pallet" }, "test")).rejects.toMatchObject({ code: "INSUFFICIENT" });
    expect(await level(v, A)).toBe(2);
  });
  it("a count records the difference; a correct count records nothing", async () => {
    const v = await newVariant(8);
    expect(await countStock({ variantId: v, warehouseId: A, counted: 8 }, "test")).toBe(0);
    expect(await movements(v)).toHaveLength(1);
    expect(await countStock({ variantId: v, warehouseId: A, counted: 5 }, "test")).toBe(-3);
    expect(await level(v, A)).toBe(5);
    expect(await countStock({ variantId: v, warehouseId: A, counted: 9 }, "test")).toBe(4);
    expect((await movements(v)).at(-1)).toMatchObject({ type: "COUNT", qtyDelta: 4, balanceAfter: 9 });
    await expect(countStock({ variantId: v, warehouseId: A, counted: -1 }, "test")).rejects.toMatchObject({ code: "INVALID" });
  });
});

describe("database guarantees", () => {
  it("the ledger is immutable: UPDATE and DELETE are rejected by the database", async () => {
    const v = await newVariant(2);
    const [m] = await movements(v);
    await expect(db.$executeRaw`UPDATE "Movement" SET "qtyDelta" = 99 WHERE id = ${m.id}`).rejects.toThrow(/immutable/);
    await expect(db.$executeRaw`DELETE FROM "Movement" WHERE id = ${m.id}`).rejects.toThrow(/immutable/);
    expect((await movements(v))[0].qtyDelta).toBe(2);
  });
  it("a raw write cannot make stock negative either", async () => {
    const v = await newVariant(1);
    await expect(db.$executeRaw`UPDATE "StockLevel" SET qty = -1 WHERE "variantId" = ${v}`).rejects.toThrow();
    expect(await level(v, A)).toBe(1);
  });
});

describe("catalogue management and enquiries", () => {
  it("rejects invalid and duplicate SKUs; updates price, cost and threshold", async () => {
    const v = await newVariant();
    const sku = (await db.variant.findUniqueOrThrow({ where: { id: v } })).sku;
    await expect(createProduct({ name: "Dup", categoryId: category, sku, label: "x", priceCents: 1, costCents: 1 }, "test")).rejects.toMatchObject({ code: "DUPLICATE" });
    await expect(createProduct({ name: "Bad sku", categoryId: category, sku: "bad sku!", label: "x", priceCents: 1, costCents: 1 }, "test")).rejects.toMatchObject({ code: "INVALID" });
    await expect(createProduct({ name: "Neg", categoryId: category, sku: `NEG-${tag}`, label: "x", priceCents: -1, costCents: 1 }, "test")).rejects.toMatchObject({ code: "INVALID" });
    await updateVariant(v, { priceCents: 1599, costCents: 700, lowStockAt: 9, active: true }, "test");
    expect(await db.variant.findUniqueOrThrow({ where: { id: v } })).toMatchObject({ priceCents: 1599, costCents: 700, lowStockAt: 9 });
    await expect(updateVariant(v, { priceCents: -5, costCents: 1, lowStockAt: 1, active: true }, "test")).rejects.toMatchObject({ code: "INVALID" });
  });
  it("an enquiry never changes stock; unknown or inactive variants are refused", async () => {
    const v = await newVariant(5);
    const e = await createEnquiry({ name: "Test Buyer", email: "buyer@stockpilot-test.example", lines: [{ variantId: v, quantity: 3 }] });
    expect(e.enquiryNo).toBeGreaterThan(0);
    expect(await level(v, A)).toBe(5);
    await expect(createEnquiry({ name: "Test Buyer", email: "buyer@stockpilot-test.example", lines: [{ variantId: "nope", quantity: 1 }] })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(createEnquiry({ name: "x", email: "bad", lines: [] })).rejects.toMatchObject({ code: "INVALID" });
    await updateVariant(v, { priceCents: 1000, costCents: 400, lowStockAt: 5, active: false }, "test");
    await expect(createEnquiry({ name: "Test Buyer", email: "buyer@stockpilot-test.example", lines: [{ variantId: v, quantity: 1 }] })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });
  it("an inactive variant cannot be moved", async () => {
    const v = await newVariant(2);
    await updateVariant(v, { priceCents: 1000, costCents: 400, lowStockAt: 5, active: false }, "test");
    await expect(recordSale({ lines: [{ variantId: v, warehouseId: A, qty: 1 }] }, "test")).rejects.toMatchObject({ code: "INACTIVE" });
  });
});
