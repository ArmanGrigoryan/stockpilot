import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "./dictionaries";
import { db } from "@/lib/db";
import { publicProducts } from "@/lib/catalog";
import { alternates, formatPrice, pick } from "@/lib/site";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/[lang]">): Promise<Metadata> {
  const { lang } = await params;
  if (!hasLocale(lang)) return {};
  const d = await getDictionary(lang);
  return { title: d.meta.homeTitle, description: d.meta.homeDesc, alternates: alternates(lang) };
}

export default async function Home({ params }: PageProps<"/[lang]">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const d = await getDictionary(lang);
  const h = d.home;
  const [cats, products] = await Promise.all([db.category.findMany({ orderBy: { sortOrder: "asc" } }), publicProducts()]);
  const featured = products.slice(0, 4);
  const ld = { "@context": "https://schema.org", "@type": "Store", name: "StockPilot Demo Shop", description: d.meta.homeDesc };
  return (
    <div>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld) }} />
      <section className="bg-charcoal text-[#eef3f6]">
        <div className="mx-auto max-w-6xl px-4 py-16">
          <p className="text-sm uppercase tracking-widest opacity-80">{h.eyebrow}</p>
          <h1 className="mt-2 max-w-2xl text-5xl font-bold">{h.title}</h1>
          <p className="mt-4 max-w-xl text-lg opacity-90">{h.lead}</p>
          <Link href={`/${lang}/catalog`} className="btn mt-8" style={{ background: "#9db4ff", color: "#14213d", borderColor: "#9db4ff" }}>{h.cta}</Link>
        </div>
      </section>
      <section className="mx-auto max-w-6xl px-4 py-12">
        <h2 className="text-2xl font-bold">{h.categories}</h2>
        <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {cats.map((c) => (
            <li key={c.id}><Link href={`/${lang}/catalog?category=${c.slug}`} className="card block font-semibold hover:bg-white">{pick(c, "name", lang)}</Link></li>
          ))}
        </ul>
      </section>
      <section className="mx-auto max-w-6xl px-4">
        <h2 className="text-2xl font-bold">{h.featured}</h2>
        <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {featured.map((p) => {
            const min = Math.min(...p.variants.map((v) => v.priceCents));
            return (
              <li key={p.id} className="card">
                <Link href={`/${lang}/catalog/${p.slug}`} className="font-semibold underline">{pick(p, "name", lang)}</Link>
                <p className="mt-1 text-sm text-muted">{d.catalog.from.replace("{price}", formatPrice(min, lang))}</p>
              </li>
            );
          })}
        </ul>
      </section>
      <section className="mx-auto mt-12 max-w-6xl px-4">
        <div className="card"><h2 className="text-xl font-bold">{h.honestTitle}</h2><p className="mt-2">{h.honestText}</p></div>
      </section>
    </div>
  );
}
