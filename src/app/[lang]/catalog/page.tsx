import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../dictionaries";
import { db } from "@/lib/db";
import { publicProducts } from "@/lib/catalog";
import { alternates, formatPrice, pick } from "@/lib/site";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/[lang]/catalog">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const d = await getDictionary(lang);
  return { title: d.meta.catalogTitle, description: d.meta.catalogDesc, alternates: alternates(lang, "/catalog") };
}

export default async function Catalog({ params, searchParams }: PageProps<"/[lang]/catalog">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.slice(0, 60) : "";
  const category = typeof sp.category === "string" ? sp.category : "";
  const d = await getDictionary(lang);
  const t = d.catalog;
  const [cats, products] = await Promise.all([db.category.findMany({ orderBy: { sortOrder: "asc" } }), publicProducts({ q, categorySlug: category || undefined })]);
  return (
    <div className="mx-auto max-w-6xl px-4 py-12">
      <h1 className="text-4xl font-bold">{t.title}</h1>
      <form method="get" role="search" className="mt-6 flex flex-wrap items-end gap-3">
        <div className="grow">
          <label className="label" htmlFor="q">{t.search}</label>
          <input id="q" name="q" defaultValue={q} placeholder={t.placeholder} className="field" maxLength={60} />
        </div>
        <div>
          <label className="label" htmlFor="category">{d.admin.products.category}</label>
          <select id="category" name="category" defaultValue={category} className="field">
            <option value="">{t.all}</option>
            {cats.map((c) => <option key={c.id} value={c.slug}>{pick(c, "name", lang)}</option>)}
          </select>
        </div>
        <button className="btn">{t.go}</button>
      </form>
      <p className="mt-4 text-muted" role="status" data-testid="result-count">{t.results.replace("{n}", String(products.length))}</p>
      {products.length === 0 ? <p className="mt-4">{t.none}</p> : (
        <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {products.map((p) => {
            const min = Math.min(...p.variants.map((v) => v.priceCents));
            const anyIn = p.variants.some((v) => v.status !== "OUT");
            return (
              <li key={p.id} className="card" data-testid="product-card">
                <p className="text-xs uppercase tracking-wide text-muted">{pick(p.category, "name", lang)}</p>
                <h2 className="text-xl font-bold"><Link href={`/${lang}/catalog/${p.slug}`} className="underline">{pick(p, "name", lang)}</Link></h2>
                <p className="mt-1 text-sm text-muted">{pick(p, "desc", lang)}</p>
                <p className="mt-2 font-semibold">{t.from.replace("{price}", formatPrice(min, lang))}</p>
                <p className={`text-sm ${anyIn ? "text-ok" : "text-danger"}`}>{anyIn ? d.avail.IN_STOCK : d.avail.OUT}</p>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
