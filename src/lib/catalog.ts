import { db } from "@/lib/db";
import { stockStatus, type StockStatus } from "@/lib/rules";
import { totalsByVariant } from "@/lib/stock";

export type PublicVariant = { id: string; sku: string; label: string; priceCents: number; status: StockStatus; left: number };

/**
 * Public catalogue query. Only public fields are selected: cost price, thresholds, warehouses and suppliers never leave the server.
 * Availability is the total across active warehouses.
 */
export async function publicProducts(opts: { q?: string; categorySlug?: string; slug?: string } = {}) {
  const q = opts.q?.trim();
  const products = await db.product.findMany({
    where: {
      active: true,
      ...(opts.slug ? { slug: opts.slug } : {}),
      ...(opts.categorySlug ? { category: { slug: opts.categorySlug } } : {}),
      ...(q ? { OR: [{ nameEn: { contains: q, mode: "insensitive" } }, { nameNl: { contains: q, mode: "insensitive" } }, { nameFr: { contains: q, mode: "insensitive" } }, { variants: { some: { sku: { contains: q, mode: "insensitive" } } } }] } : {}),
    },
    select: {
      id: true, slug: true, nameEn: true, nameNl: true, nameFr: true, descEn: true, descNl: true, descFr: true,
      category: { select: { slug: true, nameEn: true, nameNl: true, nameFr: true } },
      variants: { where: { active: true }, orderBy: { sku: "asc" }, select: { id: true, sku: true, label: true, priceCents: true, lowStockAt: true } },
    },
    orderBy: { nameEn: "asc" },
  });
  const totals = await totalsByVariant(products.flatMap((p) => p.variants.map((v) => v.id)));
  return products
    .filter((p) => p.variants.length > 0)
    .map((p) => ({
      ...p,
      variants: p.variants.map((v): PublicVariant => {
        const total = totals.get(v.id) ?? 0;
        return { id: v.id, sku: v.sku, label: v.label, priceCents: v.priceCents, status: stockStatus(total, v.lowStockAt), left: total };
      }),
    }));
}
