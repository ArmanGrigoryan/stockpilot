import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../../dictionaries";
import { EnquiryForm } from "./EnquiryForm";
import { publicProducts } from "@/lib/catalog";
import { alternates, formatPrice, pick, siteUrl } from "@/lib/site";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/[lang]/catalog/[slug]">): Promise<Metadata> {
  const { lang, slug } = await params;
  if (!hasLocale(lang)) return {};
  const [p] = await publicProducts({ slug });
  if (!p) return {};
  return { title: pick(p, "name", lang), description: pick(p, "desc", lang), alternates: alternates(lang, `/catalog/${slug}`) };
}

export default async function ProductPage({ params }: PageProps<"/[lang]/catalog/[slug]">) {
  const { lang, slug } = await params;
  if (!hasLocale(lang)) notFound();
  const [p] = await publicProducts({ slug });
  if (!p) notFound();
  const d = await getDictionary(lang);
  const t = d.product;
  const availText = (v: (typeof p.variants)[number]) => d.avail[v.status].replace("{n}", String(v.left));
  const ld = {
    "@context": "https://schema.org", "@type": "Product", name: pick(p, "name", lang), description: pick(p, "desc", lang),
    offers: p.variants.map((v) => ({ "@type": "Offer", sku: v.sku, price: (v.priceCents / 100).toFixed(2), priceCurrency: "EUR", availability: v.status === "OUT" ? "https://schema.org/OutOfStock" : "https://schema.org/InStock", url: `${siteUrl}/${lang}/catalog/${slug}` })),
  };
  return (
    <div className="mx-auto max-w-4xl px-4 py-12">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld) }} />
      <p><Link className="underline" href={`/${lang}/catalog`}>← {t.back}</Link></p>
      <p className="mt-4 text-xs uppercase tracking-wide text-muted">{pick(p.category, "name", lang)}</p>
      <h1 className="text-4xl font-bold">{pick(p, "name", lang)}</h1>
      <p className="mt-2 text-lg">{pick(p, "desc", lang)}</p>

      <h2 className="mt-8 text-xl font-bold">{t.variants}</h2>
      <div className="card mt-3 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">{t.variants}</caption>
          <thead><tr className="border-b border-line"><th className="py-2">{t.option}</th><th>{t.sku}</th><th>{t.price}</th><th>{t.availability}</th></tr></thead>
          <tbody>
            {p.variants.map((v) => (
              <tr key={v.id} className="border-b border-line" data-testid="variant-row">
                <th scope="row" className="py-2 font-normal">{v.label}</th>
                <td className="font-mono">{v.sku}</td>
                <td>{formatPrice(v.priceCents, lang)}</td>
                <td className={v.status === "OUT" ? "text-danger" : v.status === "LOW" ? "text-brass" : "text-ok"} data-testid={`avail-${v.sku}`}>{availText(v)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 className="mt-8 text-xl font-bold">{t.enquiryTitle}</h2>
      <p className="text-muted">{t.enquiryLead}</p>
      <EnquiryForm lang={lang} slug={slug} d={t} variants={p.variants.map((v) => ({ id: v.id, label: `${v.label} (${v.sku})` }))} />
    </div>
  );
}
