import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../../dictionaries";
import { createProductAction, updateVariantAction } from "../actions";
import { Flash } from "@/components/Flash";
import { db } from "@/lib/db";
import { marginPct } from "@/lib/rules";
import { requireUser } from "@/lib/session";
import { totalsByVariant } from "@/lib/stock";
import { formatPrice, pick } from "@/lib/site";

export const dynamic = "force-dynamic";

export default async function Products({ params, searchParams }: PageProps<"/[lang]/admin/products">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const user = await requireUser(lang);
  const sp = await searchParams;
  const d = await getDictionary(lang);
  const t = d.admin.products;
  const [products, cats, totals] = await Promise.all([
    db.product.findMany({ include: { category: true, variants: { orderBy: { sku: "asc" } } }, orderBy: { nameEn: "asc" } }),
    db.category.findMany({ orderBy: { sortOrder: "asc" } }),
    totalsByVariant(),
  ]);
  const owner = user.role === "OWNER";
  return (
    <div>
      <h1 className="text-3xl font-bold">{t.title}</h1>
      <Flash sp={sp} errors={d.admin.errors} ok={t.created} />

      {owner && (
        <form action={createProductAction.bind(null, lang)} className="card mt-6 grid gap-3 md:grid-cols-3">
          <h2 className="text-lg font-bold md:col-span-3">{t.add}</h2>
          <div><label className="label" htmlFor="np-name">{t.name}</label><input id="np-name" name="name" className="field" required minLength={2} maxLength={80} /></div>
          <div><label className="label" htmlFor="np-cat">{t.category}</label><select id="np-cat" name="category" className="field">{cats.map((c) => <option key={c.id} value={c.id}>{pick(c, "name", lang)}</option>)}</select></div>
          <div><label className="label" htmlFor="np-sku">{t.sku}</label><input id="np-sku" name="sku" className="field" required maxLength={24} /></div>
          <div><label className="label" htmlFor="np-label">{t.label}</label><input id="np-label" name="label" className="field" required maxLength={40} defaultValue="Standard" /></div>
          <div><label className="label" htmlFor="np-price">{t.price}</label><input id="np-price" name="price" type="number" step="0.01" min="0" className="field" required /></div>
          <div><label className="label" htmlFor="np-cost">{t.cost}</label><input id="np-cost" name="cost" type="number" step="0.01" min="0" className="field" required /></div>
          <div><label className="label" htmlFor="np-th">{t.threshold}</label><input id="np-th" name="threshold" type="number" step="1" min="0" defaultValue={5} className="field" required /></div>
          <div className="flex items-end"><button className="btn">{t.create}</button></div>
        </form>
      )}

      <div className="mt-6 grid gap-4">
        {products.map((p) => (
          <section key={p.id} className="card" data-testid="product-admin">
            <h2 className="text-lg font-bold">{p.nameEn} <span className="text-sm font-normal text-muted">· {pick(p.category, "name", lang)}</span></h2>
            <ul className="mt-2 grid gap-3">
              {p.variants.map((v) => (
                <li key={v.id} className="rounded border border-line bg-white p-3" data-testid={`variant-${v.sku}`}>
                  <p><span className="font-mono">{v.sku}</span> · {v.label} · {t.total}: <strong data-testid={`total-${v.sku}`}>{totals.get(v.id) ?? 0}</strong>{owner && <> · {t.margin}: {marginPct(v.priceCents, v.costCents)}%</>}</p>
                  {owner ? (
                    <form action={updateVariantAction.bind(null, lang, v.id)} className="mt-2 flex flex-wrap items-end gap-2">
                      <div><label className="label" htmlFor={`pr-${v.id}`}>{t.price}</label><input id={`pr-${v.id}`} name="price" type="number" step="0.01" min="0" defaultValue={(v.priceCents / 100).toFixed(2)} className="field w-28" /></div>
                      <div><label className="label" htmlFor={`co-${v.id}`}>{t.cost}</label><input id={`co-${v.id}`} name="cost" type="number" step="0.01" min="0" defaultValue={(v.costCents / 100).toFixed(2)} className="field w-28" /></div>
                      <div><label className="label" htmlFor={`th-${v.id}`}>{t.threshold}</label><input id={`th-${v.id}`} name="threshold" type="number" step="1" min="0" defaultValue={v.lowStockAt} className="field w-24" /></div>
                      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" name="active" defaultChecked={v.active} /> {t.active}</label>
                      <button className="btn btn-ghost">{t.save}</button>
                    </form>
                  ) : <p className="text-sm text-muted">{formatPrice(v.priceCents, lang)} · {t.threshold} {v.lowStockAt}</p>}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}
