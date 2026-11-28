import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../dictionaries";
import { AutoRefresh } from "@/components/AutoRefresh";
import { db } from "@/lib/db";
import { fastMovers, needsReorder, retailValueCents, slowMovers, stockValueCents } from "@/lib/rules";
import { requireUser } from "@/lib/session";
import { formatPrice } from "@/lib/site";

export const dynamic = "force-dynamic";

const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);

export default async function Dashboard({ params, searchParams }: PageProps<"/[lang]/admin">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const user = await requireUser(lang);
  const sp = await searchParams;
  const d = await getDictionary(lang);
  const t = d.admin.dashboard;
  const since = daysAgo(30);
  const [variants, sales, recent, newEnquiries] = await Promise.all([
    db.variant.findMany({ where: { active: true, product: { active: true } }, include: { product: { select: { nameEn: true } }, levels: { where: { warehouse: { active: true } }, select: { qty: true } } } }),
    db.movement.groupBy({ by: ["variantId"], where: { type: "SALE", createdAt: { gte: since } }, _sum: { qtyDelta: true } }),
    db.movement.findMany({ orderBy: { seq: "desc" }, take: 8, include: { variant: { select: { sku: true } }, warehouse: { select: { code: true } } } }),
    db.enquiry.count({ where: { status: "NEW" } }),
  ]);
  const soldBy = new Map(sales.map((s) => [s.variantId, -(s._sum.qtyDelta ?? 0)]));
  const rows = variants.map((v) => ({ v, stock: v.levels.reduce((n, l) => n + l.qty, 0) }));
  const cost = stockValueCents(rows.map((r) => ({ qty: r.stock, costCents: r.v.costCents })));
  const retail = retailValueCents(rows.map((r) => ({ qty: r.stock, priceCents: r.v.priceCents })));
  const low = rows.filter((r) => needsReorder(r.stock, r.v.lowStockAt)).sort((a, b) => a.stock - b.stock);
  const moverRows = rows.map((r) => ({ variantId: r.v.sku, stock: r.stock, sold: soldBy.get(r.v.id) ?? 0 }));
  const owner = user.role === "OWNER";
  const stats: [string, string, string][] = [
    ...(owner ? [[t.stockValue, formatPrice(cost, lang), "stat-cost"] as [string, string, string]] : []),
    [t.retailValue, formatPrice(retail, lang), "stat-retail"],
    [t.skus, String(variants.length), "stat-skus"],
    [t.lowCount, String(low.length), "stat-low"],
    [t.enquiries, String(newEnquiries), "stat-enquiries"],
  ];
  return (
    <div>
      <AutoRefresh seconds={20} />
      <h1 className="text-3xl font-bold">{t.title}</h1>
      {sp.forbidden && <p className="err mt-3" role="alert">{d.admin.forbidden}</p>}
      <dl className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {stats.map(([label, value, id]) => (
          <div key={id} className="card"><dt className="text-sm text-muted">{label}</dt><dd className="mt-1 text-3xl font-bold" data-testid={id}>{value}</dd></div>
        ))}
      </dl>

      <h2 className="mt-8 text-xl font-bold">{t.low}</h2>
      {low.length === 0 ? <p className="mt-2 text-muted">{t.none}</p> : (
        <ul className="mt-2 grid gap-2">
          {low.map((r) => (
            <li key={r.v.id} className="card flex flex-wrap justify-between gap-2 py-2" data-testid="low-row">
              <span><span className="font-mono text-sm">{r.v.sku}</span> {r.v.product.nameEn} · {r.v.label}</span>
              <strong>{r.stock} {t.onHand} ({t.threshold} {r.v.lowStockAt})</strong>
            </li>
          ))}
        </ul>
      )}

      <div className="mt-8 grid gap-6 md:grid-cols-2">
        <section>
          <h2 className="text-xl font-bold">{t.fast}</h2>
          <ol className="mt-2 grid gap-2" data-testid="fast-movers">
            {fastMovers(moverRows).length === 0 ? <li className="text-muted">{t.none}</li> : fastMovers(moverRows).map((m) => <li key={m.variantId} className="card flex justify-between py-2"><span className="font-mono text-sm">{m.variantId}</span><strong>{m.sold} {t.units}</strong></li>)}
          </ol>
        </section>
        <section>
          <h2 className="text-xl font-bold">{t.slow}</h2>
          <ol className="mt-2 grid gap-2" data-testid="slow-movers">
            {slowMovers(moverRows).length === 0 ? <li className="text-muted">{t.none}</li> : slowMovers(moverRows).map((m) => <li key={m.variantId} className="card flex justify-between py-2"><span className="font-mono text-sm">{m.variantId}</span><strong>{m.stock} {t.onHand}</strong></li>)}
          </ol>
        </section>
      </div>

      <h2 className="mt-8 text-xl font-bold">{t.recent}</h2>
      <ul className="mt-2 grid gap-2">
        {recent.map((m) => (
          <li key={m.id} className="card flex flex-wrap justify-between gap-2 py-2 text-sm">
            <span>{d.admin.movements.types[m.type]} · <span className="font-mono">{m.variant.sku}</span> · {m.warehouse.code}</span>
            <strong>{m.qtyDelta > 0 ? "+" : ""}{m.qtyDelta}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}
