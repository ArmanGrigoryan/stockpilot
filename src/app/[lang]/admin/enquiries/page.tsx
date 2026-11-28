import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../../dictionaries";
import { handleEnquiryAction } from "../actions";
import { AutoRefresh } from "@/components/AutoRefresh";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function Enquiries({ params }: PageProps<"/[lang]/admin/enquiries">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  await requireUser(lang);
  const d = await getDictionary(lang);
  const t = d.admin.enquiries;
  const rows = await db.enquiry.findMany({ orderBy: { createdAt: "desc" }, take: 50, include: { lines: { include: { variant: { select: { sku: true, label: true } } } } } });
  return (
    <div>
      <AutoRefresh seconds={20} />
      <h1 className="text-3xl font-bold">{t.title}</h1>
      {rows.length === 0 ? <p className="mt-6 text-muted">{t.empty}</p> : (
        <ul className="mt-4 grid gap-3">
          {rows.map((e) => (
            <li key={e.id} className="card" data-testid="enquiry-row">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <strong>#{e.enquiryNo} · {e.name}</strong>
                <span className="rounded bg-white px-2 py-0.5 text-sm">{t.status[e.status]}</span>
              </div>
              <p className="text-sm text-muted">{e.email}</p>
              <p className="mt-1">{e.lines.map((l) => `${l.quantity} × ${l.variant.sku} (${l.variant.label})`).join(", ")}</p>
              {e.message && <p className="mt-1 text-muted">{e.message}</p>}
              {e.status === "NEW" && <form action={handleEnquiryAction.bind(null, lang, e.id)} className="mt-3"><button className="btn btn-ghost">{t.handle}</button></form>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
