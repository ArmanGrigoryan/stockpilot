import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getDictionary, hasLocale } from "../dictionaries";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function Thanks({ params, searchParams }: PageProps<"/[lang]/thanks">) {
  const { lang } = await params;
  if (!hasLocale(lang)) notFound();
  const sp = await searchParams;
  const no = String(sp.no ?? "").replace(/\D/g, "").slice(0, 9);
  const d = await getDictionary(lang);
  return (
    <div className="mx-auto max-w-xl px-4 py-16">
      <h1 className="text-4xl font-bold">{d.thanks.title}</h1>
      <p className="mt-3" role="status" data-testid="thanks-text">{d.thanks.text.replace("{no}", no)}</p>
      <Link href={`/${lang}/catalog`} className="btn mt-6">{d.thanks.back}</Link>
    </div>
  );
}
