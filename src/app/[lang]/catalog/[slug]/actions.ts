"use server";

import { redirect } from "next/navigation";
import { StockError, createEnquiry } from "@/lib/stock";

export type EnquiryState = { error?: string } | null;

export async function submitEnquiry(lang: string, _prev: EnquiryState, fd: FormData): Promise<EnquiryState> {
  const s = (k: string) => String(fd.get(k) ?? "").trim();
  let no: number;
  try {
    const e = await createEnquiry({ name: s("name"), email: s("email"), message: s("message") || undefined, lines: [{ variantId: s("variant"), quantity: Number(s("qty")) }] });
    no = e.enquiryNo;
  } catch (err) {
    if (err instanceof StockError) return { error: err.code };
    throw err;
  }
  redirect(`/${lang === "nl" || lang === "fr" ? lang : "en"}/thanks?no=${no}`);
}
