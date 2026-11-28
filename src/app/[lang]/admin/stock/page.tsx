import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../../dictionaries";
import { adjustAction, countAction, receiveAction, saleAction, transferAction } from "../actions";
import { Flash } from "@/components/Flash";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function StockPage({ params, searchParams }: PageProps<"/[lang]/admin/stock">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  await requireUser(lang);
  const sp = await searchParams;
  const d = await getDictionary(lang);
  const t = d.admin.stock;
  const [variants, warehouses, suppliers, levels] = await Promise.all([
    db.variant.findMany({ where: { active: true }, orderBy: { sku: "asc" }, select: { id: true, sku: true, label: true } }),
    db.warehouse.findMany({ where: { active: true }, orderBy: { code: "asc" } }),
    db.supplier.findMany({ orderBy: { name: "asc" } }),
    db.stockLevel.findMany({ select: { variantId: true, warehouseId: true, qty: true } }),
  ]);
  const qty = new Map(levels.map((l) => [`${l.variantId}|${l.warehouseId}`, l.qty]));
  const extra = typeof sp.count === "string" ? (Number(sp.count) === 0 ? t.countSame : t.countDelta.replace("{n}", sp.count)) : undefined;
  const variantSelect = (id: string) => (
    <div><label className="label" htmlFor={id}>{t.variant}</label>
      <select id={id} name="variant" className="field">{variants.map((v) => <option key={v.id} value={v.id}>{v.sku} · {v.label}</option>)}</select></div>
  );
  const whSelect = (id: string, name = "warehouse", label = t.warehouse) => (
    <div><label className="label" htmlFor={id}>{label}</label>
      <select id={id} name={name} className="field">{warehouses.map((w) => <option key={w.id} value={w.id}>{w.code} · {w.name}</option>)}</select></div>
  );
  const qtyInput = (id: string, name = "qty", label = t.qty) => (
    <div><label className="label" htmlFor={id}>{label}</label><input id={id} name={name} type="number" step="1" min="1" className="field w-28" required /></div>
  );
  const refInput = (id: string) => <div><label className="label" htmlFor={id}>{t.reference}</label><input id={id} name="reference" className="field w-40" maxLength={40} /></div>;
  return (
    <div>
      <h1 className="text-3xl font-bold">{t.title}</h1>
      <Flash sp={sp} errors={d.admin.errors} ok={t.done} extra={extra} />

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <form action={receiveAction.bind(null, lang)} className="card flex flex-wrap items-end gap-3" aria-label={t.receive}>
          <h2 className="w-full text-lg font-bold">{t.receive}</h2>
          {variantSelect("rc-v")}{whSelect("rc-w")}{qtyInput("rc-q")}
          <div><label className="label" htmlFor="rc-s">{t.supplier}</label><select id="rc-s" name="supplier" className="field"><option value="">{t.none}</option>{suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div>
          {refInput("rc-r")}<button className="btn" data-testid="btn-receive">{t.submit}</button>
        </form>
        <form action={saleAction.bind(null, lang)} className="card flex flex-wrap items-end gap-3" aria-label={t.sell}>
          <h2 className="w-full text-lg font-bold">{t.sell}</h2>
          {variantSelect("sl-v")}{whSelect("sl-w")}{qtyInput("sl-q")}{refInput("sl-r")}<button className="btn" data-testid="btn-sell">{t.submit}</button>
        </form>
        <form action={transferAction.bind(null, lang)} className="card flex flex-wrap items-end gap-3" aria-label={t.transfer}>
          <h2 className="w-full text-lg font-bold">{t.transfer}</h2>
          {variantSelect("tr-v")}{whSelect("tr-f", "from", t.from)}{whSelect("tr-t", "to", t.to)}{qtyInput("tr-q")}<button className="btn" data-testid="btn-transfer">{t.submit}</button>
        </form>
        <form action={adjustAction.bind(null, lang)} className="card flex flex-wrap items-end gap-3" aria-label={t.adjust}>
          <h2 className="w-full text-lg font-bold">{t.adjust}</h2>
          {variantSelect("ad-v")}{whSelect("ad-w")}
          <div><label className="label" htmlFor="ad-d">{t.delta}</label><input id="ad-d" name="delta" type="number" step="1" className="field w-28" required /></div>
          <div><label className="label" htmlFor="ad-r">{t.reason}</label><input id="ad-r" name="reason" className="field w-48" required minLength={3} maxLength={200} /></div>
          <button className="btn" data-testid="btn-adjust">{t.submit}</button>
        </form>
        <form action={countAction.bind(null, lang)} className="card flex flex-wrap items-end gap-3" aria-label={t.count}>
          <h2 className="w-full text-lg font-bold">{t.count}</h2>
          {variantSelect("ct-v")}{whSelect("ct-w")}
          <div><label className="label" htmlFor="ct-c">{t.counted}</label><input id="ct-c" name="counted" type="number" step="1" min="0" className="field w-28" required /></div>
          <button className="btn" data-testid="btn-count">{t.submit}</button>
        </form>
      </div>

      <h2 className="mt-8 text-xl font-bold">{t.levels}</h2>
      <div className="card mt-3 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">{t.levels}</caption>
          <thead><tr className="border-b border-line"><th className="py-2">{t.variant}</th>{warehouses.map((w) => <th key={w.id} className="text-right">{w.code}</th>)}</tr></thead>
          <tbody>
            {variants.map((v) => (
              <tr key={v.id} className="border-b border-line" data-testid={`level-${v.sku}`}>
                <th scope="row" className="py-2 font-normal"><span className="font-mono">{v.sku}</span> · {v.label}</th>
                {warehouses.map((w) => <td key={w.id} className="text-right" data-testid={`qty-${v.sku}-${w.code}`}>{qty.get(`${v.id}|${w.id}`) ?? 0}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
