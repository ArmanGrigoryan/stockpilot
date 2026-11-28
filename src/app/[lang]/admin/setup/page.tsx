import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../../dictionaries";
import { createSupplierAction, createWarehouseAction } from "../actions";
import { Flash } from "@/components/Flash";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function Setup({ params, searchParams }: PageProps<"/[lang]/admin/setup">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  await requireUser(lang, ["OWNER"]);
  const sp = await searchParams;
  const d = await getDictionary(lang);
  const t = d.admin.setup;
  const [warehouses, suppliers] = await Promise.all([db.warehouse.findMany({ orderBy: { code: "asc" } }), db.supplier.findMany({ orderBy: { name: "asc" } })]);
  return (
    <div>
      <h1 className="text-3xl font-bold">{t.title}</h1>
      <Flash sp={sp} errors={d.admin.errors} ok={d.admin.stock.done} />

      <h2 className="mt-6 text-xl font-bold">{t.warehouses}</h2>
      <ul className="mt-2 grid gap-2">{warehouses.map((w) => <li key={w.id} className="card py-2"><span className="font-mono">{w.code}</span> · {w.name}</li>)}</ul>
      <form action={createWarehouseAction.bind(null, lang)} className="card mt-3 flex flex-wrap items-end gap-3">
        <div><label className="label" htmlFor="w-code">{t.code}</label><input id="w-code" name="code" className="field w-32" required maxLength={10} /></div>
        <div><label className="label" htmlFor="w-name">{t.name}</label><input id="w-name" name="name" className="field w-56" required maxLength={60} /></div>
        <button className="btn">{t.addWarehouse}</button>
      </form>

      <h2 className="mt-8 text-xl font-bold">{t.suppliers}</h2>
      <ul className="mt-2 grid gap-2">{suppliers.map((s) => <li key={s.id} className="card py-2">{s.name}{s.email ? <span className="text-sm text-muted"> · {s.email}</span> : null}</li>)}</ul>
      <form action={createSupplierAction.bind(null, lang)} className="card mt-3 flex flex-wrap items-end gap-3">
        <div><label className="label" htmlFor="s-name">{t.name}</label><input id="s-name" name="name" className="field w-56" required maxLength={80} /></div>
        <div><label className="label" htmlFor="s-email">{t.email}</label><input id="s-email" name="email" type="email" className="field w-56" maxLength={120} /></div>
        <button className="btn">{t.addSupplier}</button>
      </form>
    </div>
  );
}
