import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../../dictionaries";
import { AutoRefresh } from "@/components/AutoRefresh";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

const TYPES = ["PURCHASE", "SALE", "TRANSFER_OUT", "TRANSFER_IN", "ADJUSTMENT", "COUNT"] as const;

export default async function Movements({ params, searchParams }: PageProps<"/[lang]/admin/movements">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  await requireUser(lang);
  const sp = await searchParams;
  const type = TYPES.find((x) => x === sp.type);
  const sku = typeof sp.sku === "string" ? sp.sku.trim().toUpperCase().slice(0, 24) : "";
  const d = await getDictionary(lang);
  const t = d.admin.movements;
  const rows = await db.movement.findMany({
    where: { ...(type ? { type } : {}), ...(sku ? { variant: { sku: { contains: sku } } } : {}) },
    orderBy: { seq: "desc" }, take: 100,
    include: { variant: { select: { sku: true } }, warehouse: { select: { code: true } } },
  });
  return (
    <div>
      <AutoRefresh seconds={20} />
      <h1 className="text-3xl font-bold">{t.title}</h1>
      <p className="mt-1 text-muted">{t.note}</p>
      <form method="get" className="mt-4 flex flex-wrap items-end gap-3">
        <div><label className="label" htmlFor="type">{t.type}</label>
          <select id="type" name="type" defaultValue={type ?? ""} className="field"><option value="">{t.all}</option>{TYPES.map((x) => <option key={x} value={x}>{t.types[x]}</option>)}</select></div>
        <div><label className="label" htmlFor="sku">{t.variant}</label><input id="sku" name="sku" defaultValue={sku} className="field w-40" maxLength={24} /></div>
        <button className="btn btn-ghost">{t.filter}</button>
      </form>
      {rows.length === 0 ? <p className="mt-6 text-muted">{t.empty}</p> : (
        <div className="card mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm" data-testid="ledger">
            <caption className="sr-only">{t.title}</caption>
            <thead><tr className="border-b border-line"><th className="py-2">{t.time}</th><th>{t.type}</th><th>{t.variant}</th><th>{t.warehouse}</th><th className="text-right">{t.delta}</th><th className="text-right">{t.balance}</th><th>{t.ref}</th><th>{t.actor}</th></tr></thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id} className="border-b border-line" data-testid="ledger-row">
                  <td className="py-2 font-mono"><time dateTime={m.createdAt.toISOString()}>{m.createdAt.toISOString().slice(0, 16).replace("T", " ")}</time></td>
                  <td>{t.types[m.type]}</td><td className="font-mono">{m.variant.sku}</td><td>{m.warehouse.code}</td>
                  <td className="text-right font-semibold">{m.qtyDelta > 0 ? "+" : ""}{m.qtyDelta}</td><td className="text-right">{m.balanceAfter}</td>
                  <td className="font-mono">{m.reference}</td><td>{m.actor}{m.note ? ` · ${m.note}` : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
