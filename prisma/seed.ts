import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DIRECT_URL ?? process.env.DATABASE_URL }) });

const cats = [
  { slug: "apparel", nameEn: "Apparel", nameNl: "Kleding", nameFr: "Vêtements" },
  { slug: "drinkware", nameEn: "Drinkware", nameNl: "Drinkgerei", nameFr: "Vaisselle à boire" },
  { slug: "stationery", nameEn: "Stationery", nameNl: "Schrijfwaren", nameFr: "Papeterie" },
  { slug: "office", nameEn: "Home office", nameNl: "Thuiskantoor", nameFr: "Bureau à domicile" },
];

type P = { slug: string; cat: number; en: string; nl: string; fr: string; dEn: string; dNl: string; dFr: string };
const products: P[] = [
  { slug: "organic-tee", cat: 0, en: "Organic cotton tee", nl: "Biologisch katoenen T-shirt", fr: "T-shirt en coton bio", dEn: "Soft, mid-weight organic cotton t-shirt.", dNl: "Zacht T-shirt van biologisch katoen.", dFr: "T-shirt doux en coton biologique." },
  { slug: "fleece-hoodie", cat: 0, en: "Fleece hoodie", nl: "Fleece hoodie", fr: "Sweat à capuche en polaire", dEn: "Warm brushed-fleece hoodie.", dNl: "Warme hoodie van geborstelde fleece.", dFr: "Sweat chaud en polaire brossée." },
  { slug: "ceramic-mug", cat: 1, en: "Ceramic mug 350 ml", nl: "Keramische mok 350 ml", fr: "Mug en céramique 350 ml", dEn: "Dishwasher-safe stoneware mug.", dNl: "Vaatwasserbestendige mok van aardewerk.", dFr: "Mug en grès compatible lave-vaisselle." },
  { slug: "steel-bottle", cat: 1, en: "Insulated steel bottle", nl: "Geïsoleerde stalen fles", fr: "Bouteille isotherme en acier", dEn: "Keeps drinks cold for 24 h or hot for 12 h.", dNl: "Houdt dranken 24 uur koud of 12 uur warm.", dFr: "Garde les boissons froides 24 h ou chaudes 12 h." },
  { slug: "notebook-a5", cat: 2, en: "Notebook A5", nl: "Notitieboek A5", fr: "Carnet A5", dEn: "Lay-flat A5 notebook, 192 pages.", dNl: "A5-notitieboek met 192 pagina's dat plat open ligt.", dFr: "Carnet A5 de 192 pages à plat." },
  { slug: "gel-pens", cat: 2, en: "Gel pen set (10)", nl: "Gelpennenset (10)", fr: "Set de stylos gel (10)", dEn: "Ten smooth-writing gel pens in assorted colours.", dNl: "Tien soepel schrijvende gelpennen in diverse kleuren.", dFr: "Dix stylos gel fluides en couleurs assorties." },
  { slug: "led-desk-lamp", cat: 3, en: "LED desk lamp", nl: "LED-bureaulamp", fr: "Lampe de bureau LED", dEn: "Dimmable LED lamp with three colour temperatures.", dNl: "Dimbare LED-lamp met drie kleurtemperaturen.", dFr: "Lampe LED variable avec trois températures de couleur." },
  { slug: "laptop-stand", cat: 3, en: "Aluminium laptop stand", nl: "Aluminium laptopstandaard", fr: "Support d'ordinateur en aluminium", dEn: "Foldable stand that raises the screen to eye level.", dNl: "Opvouwbare standaard die het scherm op ooghoogte brengt.", dFr: "Support pliable qui place l'écran à hauteur des yeux." },
  { slug: "wireless-mouse", cat: 3, en: "Wireless mouse", nl: "Draadloze muis", fr: "Souris sans fil", dEn: "Quiet-click wireless mouse with USB receiver.", dNl: "Draadloze muis met stille klik en USB-ontvanger.", dFr: "Souris sans fil à clic silencieux avec récepteur USB." },
  { slug: "monitor-riser", cat: 3, en: "Oak monitor riser", nl: "Eiken monitorverhoger", fr: "Rehausseur d'écran en chêne", dEn: "Solid oak riser with storage shelf.", dNl: "Massief eiken verhoger met opbergplank.", dFr: "Rehausseur en chêne massif avec étagère." },
];

// sku, product index, label, price, cost, low, main stock bought, shop stock bought, units sold from the shop in the last 30 days
const variants: [string, number, string, number, number, number, number, number, number][] = [
  ["TEE-BLK-S", 0, "Black / S", 1900, 800, 6, 40, 20, 4],
  ["TEE-BLK-M", 0, "Black / M", 1900, 800, 6, 40, 30, 22],
  ["TEE-BLK-L", 0, "Black / L", 1900, 800, 6, 30, 15, 9],
  ["HOOD-GRY-M", 1, "Grey / M", 4900, 2200, 5, 2, 3, 0],
  ["HOOD-GRY-L", 1, "Grey / L", 4900, 2200, 5, 0, 0, 0],
  ["MUG-WHT", 2, "White", 1200, 450, 10, 120, 40, 31],
  ["MUG-NVY", 2, "Navy", 1200, 450, 10, 60, 20, 6],
  ["BTL-500", 3, "500 ml", 2400, 1100, 8, 50, 25, 12],
  ["BTL-750", 3, "750 ml", 2800, 1300, 8, 30, 8, 3],
  ["NB-A5-DOT", 4, "Dotted", 1100, 400, 10, 80, 30, 14],
  ["NB-A5-LIN", 4, "Lined", 1100, 400, 10, 80, 30, 0],
  ["PEN-GEL-10", 5, "Assorted", 850, 300, 10, 6, 4, 0],
  ["LAMP-LED-BLK", 6, "Black", 5900, 2600, 4, 15, 6, 5],
  ["LAMP-LED-WHT", 6, "White", 5900, 2600, 4, 3, 1, 0],
  ["STAND-ALU", 7, "Silver", 3900, 1700, 5, 35, 10, 0],
  ["MOUSE-WL-BLK", 8, "Black", 2900, 1200, 6, 45, 20, 17],
  ["RISER-OAK", 9, "Oak", 4500, 2000, 5, 20, 5, 0],
];

async function main() {
  await db.activityLog.deleteMany();
  await db.enquiryLine.deleteMany();
  await db.enquiry.deleteMany();
  await db.$executeRawUnsafe(`TRUNCATE "Movement"`); // the ledger is append-only; TRUNCATE is the maintenance reset
  await db.stockLevel.deleteMany();
  await db.variant.deleteMany();
  await db.product.deleteMany();
  await db.category.deleteMany();
  await db.warehouse.deleteMany();
  await db.supplier.deleteMany();
  await db.user.deleteMany();

  const hash = await bcrypt.hash("demo1234", 10);
  await db.user.create({ data: { email: "owner@stockpilot.demo", name: "Demo Owner", passwordHash: hash, role: "OWNER" } });
  await db.user.create({ data: { email: "staff@stockpilot.demo", name: "Demo Warehouse Staff", passwordHash: hash, role: "STAFF" } });

  const main = await db.warehouse.create({ data: { code: "MAIN", name: "Main warehouse" } });
  const shop = await db.warehouse.create({ data: { code: "SHOP", name: "Showroom" } });
  const suppliers: Awaited<ReturnType<typeof db.supplier.create>>[] = [];
  for (const s of [["Nordic Textiles BV", "orders@nordic-textiles.example"], ["Kiln & Co", "sales@kiln-co.example"], ["Deskworks Trading", "hello@deskworks.example"]]) suppliers.push(await db.supplier.create({ data: { name: s[0], email: s[1] } }));
  const supplierFor = (pIdx: number) => suppliers[pIdx <= 1 ? 0 : pIdx <= 3 ? 1 : 2].id;

  const categories = [];
  for (const [i, c] of cats.entries()) categories.push(await db.category.create({ data: { ...c, sortOrder: i } }));
  const prods = [];
  for (const p of products) prods.push(await db.product.create({ data: { slug: p.slug, nameEn: p.en, nameNl: p.nl, nameFr: p.fr, descEn: p.dEn, descNl: p.dNl, descFr: p.dFr, categoryId: categories[p.cat].id } }));

  const vid: Record<string, string> = {};
  const events: { sku: string; wh: string; type: "PURCHASE" | "SALE" | "TRANSFER_OUT" | "TRANSFER_IN" | "ADJUSTMENT" | "COUNT"; delta: number; day: number; ref: string; note?: string; supplier?: string }[] = [];
  for (const [sku, pIdx, label, price, cost, low, m, s, sold] of variants) {
    const v = await db.variant.create({ data: { sku, productId: prods[pIdx].id, label, priceCents: price, costCents: cost, lowStockAt: low } });
    vid[sku] = v.id;
    if (m > 0) events.push({ sku, wh: main.id, type: "PURCHASE", delta: m, day: 45, ref: "PO-SEED1", supplier: supplierFor(pIdx) });
    if (s > 0) events.push({ sku, wh: shop.id, type: "PURCHASE", delta: s, day: 44, ref: "PO-SEED2", supplier: supplierFor(pIdx) });
    // Sales spread over the last 29 days in small chunks.
    let left = sold, day = 29, n = 0;
    while (left > 0) {
      const q = Math.min(left, 1 + ((n * 7) % 3));
      events.push({ sku, wh: shop.id, type: "SALE", delta: -q, day, ref: `SO-${1000 + events.length}` });
      left -= q; day = Math.max(1, day - 2); n++;
    }
  }
  events.push({ sku: "BTL-500", wh: main.id, type: "TRANSFER_OUT", delta: -10, day: 8, ref: "TR-SEED1" });
  events.push({ sku: "BTL-500", wh: shop.id, type: "TRANSFER_IN", delta: 10, day: 8, ref: "TR-SEED1" });
  events.push({ sku: "MUG-WHT", wh: main.id, type: "ADJUSTMENT", delta: -2, day: 5, ref: "ADJ-SEED1", note: "Two mugs broken in handling" });
  events.push({ sku: "NB-A5-DOT", wh: shop.id, type: "COUNT", delta: 1, day: 3, ref: "CNT-SEED1", note: "counted 17" });

  const balance = new Map<string, number>();
  const base = Date.now();
  events.sort((a, b) => b.day - a.day);
  for (const [i, e] of events.entries()) {
    const key = `${e.sku}|${e.wh}`;
    const bal = (balance.get(key) ?? 0) + e.delta;
    if (bal < 0) throw new Error(`Seed would make ${key} negative`);
    balance.set(key, bal);
    await db.movement.create({ data: { variantId: vid[e.sku], warehouseId: e.wh, type: e.type, qtyDelta: e.delta, balanceAfter: bal, reference: e.ref, note: e.note, supplierId: e.supplier, actor: e.type === "PURCHASE" ? "owner@stockpilot.demo" : "staff@stockpilot.demo", createdAt: new Date(base - e.day * 86_400_000 + i * 60_000) } });
  }
  for (const [key, qty] of balance) {
    const [sku, wh] = key.split("|");
    await db.stockLevel.create({ data: { variantId: vid[sku], warehouseId: wh, qty } });
  }

  const e1 = await db.enquiry.create({ data: { name: "Demo Buyer", email: "demo.buyer@example.com", message: "Do you ship in bulk for a team of 20?", lines: { create: [{ variantId: vid["TEE-BLK-M"], quantity: 20 }] } } });
  await db.enquiry.create({ data: { name: "Demo Office", email: "demo.office@example.com", status: "HANDLED", lines: { create: [{ variantId: vid["LAMP-LED-BLK"], quantity: 4 }, { variantId: vid["STAND-ALU"], quantity: 4 }] } } });
  console.log(`Seeded: ${cats.length} categories, ${products.length} products, ${variants.length} SKUs, 2 warehouses, ${suppliers.length} suppliers, ${events.length} movements, 2 enquiries (first #${e1.enquiryNo}). Logins: owner@stockpilot.demo / staff@stockpilot.demo, password demo1234`);
}

main().finally(() => db.$disconnect());
