import { describe, expect, it } from "vitest";
import { checkTransfer, fastMovers, isOutgoing, marginPct, needsReorder, normSku, retailValueCents, slowMovers, slugify, stockStatus, stockValueCents, validDelta, validQty } from "./rules";

describe("availability", () => {
  it("out, low and in stock", () => {
    expect(stockStatus(0, 5)).toBe("OUT");
    expect(stockStatus(-1, 5)).toBe("OUT");
    expect(stockStatus(1, 5)).toBe("LOW");
    expect(stockStatus(5, 5)).toBe("LOW");
    expect(stockStatus(6, 5)).toBe("IN_STOCK");
  });
  it("reorder alert includes empty items and the threshold itself", () => {
    expect(needsReorder(0, 0)).toBe(true);
    expect(needsReorder(5, 5)).toBe(true);
    expect(needsReorder(6, 5)).toBe(false);
  });
});

describe("quantities", () => {
  it("validates quantities and deltas", () => {
    expect(validQty(1)).toBe(true);
    expect(validQty(0)).toBe(false);
    expect(validQty(1.5)).toBe(false);
    expect(validQty(100_001)).toBe(false);
    expect(validQty("3")).toBe(false);
    expect(validDelta(-4)).toBe(true);
    expect(validDelta(0)).toBe(false);
    expect(validDelta(NaN)).toBe(false);
  });
  it("transfers need two different warehouses and a positive quantity", () => {
    expect(checkTransfer("a", "b", 3)).toBe("OK");
    expect(checkTransfer("a", "a", 3)).toBe("SAME_WAREHOUSE");
    expect(checkTransfer("a", "b", 0)).toBe("BAD_QTY");
  });
  it("outgoing movements", () => {
    expect(isOutgoing("SALE", -1)).toBe(true);
    expect(isOutgoing("TRANSFER_OUT", -1)).toBe(true);
    expect(isOutgoing("PURCHASE", 5)).toBe(false);
    expect(isOutgoing("ADJUSTMENT", -2)).toBe(true);
  });
});

describe("value and margin", () => {
  it("stock value is quantity times cost, retail value is quantity times price", () => {
    expect(stockValueCents([{ qty: 10, costCents: 1250 }, { qty: 3, costCents: 4000 }])).toBe(24500);
    expect(retailValueCents([{ qty: 10, priceCents: 1999 }])).toBe(19990);
    expect(stockValueCents([])).toBe(0);
  });
  it("margin as a whole percentage, zero for a free item", () => {
    expect(marginPct(2000, 1500)).toBe(25);
    expect(marginPct(1999, 1000)).toBe(50);
    expect(marginPct(0, 0)).toBe(0);
  });
});

describe("fast and slow movers", () => {
  const rows = [
    { variantId: "a", stock: 10, sold: 7 },
    { variantId: "b", stock: 40, sold: 0 },
    { variantId: "c", stock: 0, sold: 0 },
    { variantId: "d", stock: 5, sold: 12 },
    { variantId: "e", stock: 25, sold: 0 },
  ];
  it("fast movers: most sold first, nothing sold is excluded", () => {
    expect(fastMovers(rows).map((r) => r.variantId)).toEqual(["d", "a"]);
    expect(fastMovers(rows, 1)).toHaveLength(1);
  });
  it("slow movers: stock on hand but no sales, biggest stock first, empty shelves excluded", () => {
    expect(slowMovers(rows).map((r) => r.variantId)).toEqual(["b", "e"]);
  });
});

describe("SKU and slug", () => {
  it("normalises SKUs", () => {
    expect(normSku(" tee-blk-m ")).toBe("TEE-BLK-M");
    expect(normSku("a")).toBeNull();
    expect(normSku("bad sku!")).toBeNull();
    expect(normSku("-BAD")).toBeNull();
  });
  it("makes URL slugs", () => {
    expect(slugify("Café Crème Mug!")).toBe("cafe-creme-mug");
    expect(slugify("  --Hello   World-- ")).toBe("hello-world");
  });
});
