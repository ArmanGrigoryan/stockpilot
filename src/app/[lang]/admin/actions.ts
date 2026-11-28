"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser, type Role } from "@/lib/session";
import { StockError, adjustStock, countStock, createProduct, createSupplier, createWarehouse, handleEnquiry, receivePurchase, recordSale, transferStock, updateVariant } from "@/lib/stock";

/** Runs a service call; a StockError becomes a code in the URL so the page shows a translated message. */
async function run(lang: string, path: string, roles: Role[] | undefined, fn: (actor: string) => Promise<unknown>, okFlag = "ok") {
  const user = await requireUser(lang, roles);
  let result: unknown;
  try {
    result = await fn(user.email);
  } catch (e) {
    if (e instanceof StockError) redirect(`/${lang}/admin${path}?err=${e.code}${e.detail ? `&sku=${encodeURIComponent(e.detail)}` : ""}`);
    throw e;
  }
  revalidatePath(`/${lang}`, "layout");
  redirect(`/${lang}/admin${path}?${okFlag}=${typeof result === "number" ? result : 1}`);
}

const num = (fd: FormData, k: string) => Number(fd.get(k));
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "");

export async function receiveAction(lang: string, fd: FormData) {
  await run(lang, "/stock", undefined, (a) => receivePurchase({ variantId: str(fd, "variant"), warehouseId: str(fd, "warehouse"), qty: num(fd, "qty"), supplierId: str(fd, "supplier") || undefined, reference: str(fd, "reference") }, a));
}

export async function saleAction(lang: string, fd: FormData) {
  await run(lang, "/stock", undefined, (a) => recordSale({ reference: str(fd, "reference"), lines: [{ variantId: str(fd, "variant"), warehouseId: str(fd, "warehouse"), qty: num(fd, "qty") }] }, a));
}

export async function transferAction(lang: string, fd: FormData) {
  await run(lang, "/stock", undefined, (a) => transferStock({ variantId: str(fd, "variant"), fromId: str(fd, "from"), toId: str(fd, "to"), qty: num(fd, "qty") }, a));
}

export async function adjustAction(lang: string, fd: FormData) {
  await run(lang, "/stock", undefined, (a) => adjustStock({ variantId: str(fd, "variant"), warehouseId: str(fd, "warehouse"), delta: num(fd, "delta"), reason: str(fd, "reason") }, a));
}

export async function countAction(lang: string, fd: FormData) {
  const user = await requireUser(lang);
  let delta = 0;
  try {
    delta = await countStock({ variantId: str(fd, "variant"), warehouseId: str(fd, "warehouse"), counted: num(fd, "counted") }, user.email);
  } catch (e) {
    if (e instanceof StockError) redirect(`/${lang}/admin/stock?err=${e.code}${e.detail ? `&sku=${encodeURIComponent(e.detail)}` : ""}`);
    throw e;
  }
  revalidatePath(`/${lang}`, "layout");
  redirect(`/${lang}/admin/stock?count=${delta}`);
}

// ---- Owner only ----

export async function createProductAction(lang: string, fd: FormData) {
  await run(lang, "/products", ["OWNER"], (a) => createProduct({ name: str(fd, "name"), categoryId: str(fd, "category"), sku: str(fd, "sku"), label: str(fd, "label"), priceCents: Math.round(num(fd, "price") * 100), costCents: Math.round(num(fd, "cost") * 100), lowStockAt: num(fd, "threshold") }, a), "created");
}

export async function updateVariantAction(lang: string, variantId: string, fd: FormData) {
  await run(lang, "/products", ["OWNER"], (a) => updateVariant(variantId, { priceCents: Math.round(num(fd, "price") * 100), costCents: Math.round(num(fd, "cost") * 100), lowStockAt: num(fd, "threshold"), active: fd.get("active") === "on" }, a));
}

export async function createWarehouseAction(lang: string, fd: FormData) {
  await run(lang, "/setup", ["OWNER"], (a) => createWarehouse({ code: str(fd, "code"), name: str(fd, "name") }, a));
}

export async function createSupplierAction(lang: string, fd: FormData) {
  await run(lang, "/setup", ["OWNER"], (a) => createSupplier({ name: str(fd, "name"), email: str(fd, "email") || undefined }, a));
}

export async function handleEnquiryAction(lang: string, enquiryId: string) {
  await run(lang, "/enquiries", undefined, (a) => handleEnquiry(enquiryId, a));
}
