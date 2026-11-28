import { expect, test, type Page } from "@playwright/test";
import { cleanup, demoStock } from "./db";

const stamp = String(Date.now()).slice(-7);
const SKU = `E2E-${stamp}`;
const NAME = `E2E Widget ${stamp}`;
const emailDomain = "@stockpilot-e2e.example";

test.afterAll(async () => {
  await cleanup("E2E-", emailDomain);
});

const login = async (page: Page, who: "owner" | "staff") => {
  await page.goto("/en/login");
  await page.getByLabel("Email").fill(`${who}@stockpilot.demo`);
  await page.getByLabel("Password").fill("demo1234");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/en\/admin$/);
};

const pick = async (page: Page, formName: string, field: string, optionText: string) => {
  const form = page.getByRole("form", { name: formName });
  const value = await form.locator(`select[name="${field}"] option`, { hasText: optionText }).first().getAttribute("value");
  await form.locator(`select[name="${field}"]`).selectOption(value!);
};

test("public catalogue: languages, search, category filter and honest availability", async ({ page, request }) => {
  await page.goto("/nl");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Weet wat er in het schap ligt");
  await page.goto("/fr");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Sachez ce qu'il y a en rayon");
  await page.goto("/en/catalog");
  await expect(page.getByTestId("product-card").first()).toBeVisible();
  const all = await page.getByTestId("product-card").count();
  expect(all).toBeGreaterThanOrEqual(10);

  await page.getByLabel("Search products").fill("mug");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(page.getByTestId("product-card")).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "Ceramic mug 350 ml" })).toBeVisible();

  await page.goto("/en/catalog?category=office");
  expect(await page.getByTestId("product-card").count()).toBeGreaterThanOrEqual(4);
  await page.goto("/en/catalog?q=zzzz-no-match");
  await expect(page.getByText("No products match your search.")).toBeVisible();

  // Honest availability, and no internal data on the page.
  await page.goto("/en/catalog/fleece-hoodie");
  await expect(page.getByTestId("avail-HOOD-GRY-M")).toContainText("Low stock – only");
  await expect(page.getByTestId("avail-HOOD-GRY-L")).toHaveText("Out of stock");
  const html = await (await request.get("/en/catalog/fleece-hoodie")).text();
  for (const secret of ["Nordic Textiles", "costCents", "22.00", "MAIN"]) expect(html).not.toContain(secret);
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).toContain("/en/catalog/ceramic-mug");
  expect(sitemap).not.toContain("/admin");
});

test("an enquiry is accepted and never changes stock", async ({ page }) => {
  const before = await demoStock("MUG-WHT");
  await page.goto("/en/catalog/ceramic-mug");
  await page.getByLabel("Quantity").fill("2");
  await page.getByLabel("Your name").fill("E2E Buyer");
  await page.getByLabel("Email", { exact: true }).fill(`buyer-${stamp}${emailDomain}`);
  await page.getByRole("button", { name: "Send enquiry" }).click();
  await expect(page).toHaveURL(/\/en\/thanks\?no=\d+/);
  await expect(page.getByTestId("thanks-text")).toContainText("no stock is reserved");
  expect(await demoStock("MUG-WHT")).toBe(before);
});

test("admin pages require login; staff cannot reach owner pages", async ({ page }) => {
  await page.goto("/en/admin/stock");
  await expect(page).toHaveURL(/\/en\/login/);
  await login(page, "staff");
  await page.goto("/en/admin/setup");
  await expect(page).toHaveURL(/\/en\/admin\?forbidden=1/);
  await expect(page.locator("p[role=alert]")).toContainText("do not have access");
  await page.goto("/en/admin/products");
  await expect(page.getByRole("button", { name: "Create product" })).toHaveCount(0); // owner-only form
});

test("dashboard shows reorder alerts and movers; stock operations keep the ledger correct", async ({ browser }) => {
  // Owner creates a product; staff runs the stock operations.
  const owner = await (await browser.newContext()).newPage();
  await login(owner, "owner");
  await owner.goto("/en/admin");
  await expect(owner.getByTestId("stat-cost")).toBeVisible(); // owner sees cost value
  await expect(owner.getByTestId("low-row").filter({ hasText: "HOOD-GRY-L" })).toBeVisible();
  await expect(owner.getByTestId("fast-movers")).toContainText("MUG-WHT");
  await expect(owner.getByTestId("slow-movers")).toContainText("STAND-ALU");

  await owner.goto("/en/admin/products");
  await owner.getByLabel("Product name").fill(NAME);
  await owner.getByLabel("SKU", { exact: true }).fill(SKU);
  await owner.getByLabel("Price (EUR)").first().fill("19.99");
  await owner.getByLabel("Cost (EUR, internal)").first().fill("8.00");
  await owner.getByRole("button", { name: "Create product" }).click();
  await expect(owner.getByTestId("flash-ok")).toHaveText("Product created.");
  await expect(owner.getByTestId(`variant-${SKU}`)).toContainText("Margin: 60%");
  // A duplicate SKU is refused.
  await owner.getByLabel("Product name").fill(`${NAME} copy`);
  await owner.getByLabel("SKU", { exact: true }).fill(SKU);
  await owner.getByLabel("Price (EUR)").first().fill("1");
  await owner.getByLabel("Cost (EUR, internal)").first().fill("1");
  await owner.getByRole("button", { name: "Create product" }).click();
  await expect(owner.getByTestId("flash-error")).toContainText(`${SKU} already exists`);

  const staff = await (await browser.newContext()).newPage();
  await login(staff, "staff");
  await staff.goto("/en/admin");
  await expect(staff.getByTestId("stat-cost")).toHaveCount(0); // cost value is owner-only
  await staff.goto("/en/admin/stock");
  const qty = (wh: string) => staff.getByTestId(`qty-${SKU}-${wh}`);

  // Receive 10 into MAIN.
  await pick(staff, "Receive purchase", "variant", SKU);
  await staff.locator("#rc-q").fill("10");
  await staff.getByTestId("btn-receive").click();
  await expect(staff.getByTestId("flash-ok")).toBeVisible();
  await expect(qty("MAIN")).toHaveText("10");

  // Overselling is refused and nothing changes.
  await pick(staff, "Record sale", "variant", SKU);
  await staff.locator("#sl-q").fill("11");
  await staff.getByTestId("btn-sell").click();
  await expect(staff.getByTestId("flash-error")).toContainText(`Not enough stock for ${SKU}`);
  await expect(qty("MAIN")).toHaveText("10");

  // Sell 3, transfer 2 to the showroom.
  await pick(staff, "Record sale", "variant", SKU);
  await staff.locator("#sl-q").fill("3");
  await staff.getByTestId("btn-sell").click();
  await expect(qty("MAIN")).toHaveText("7");
  await pick(staff, "Transfer between warehouses", "variant", SKU);
  await pick(staff, "Transfer between warehouses", "from", "MAIN");
  await pick(staff, "Transfer between warehouses", "to", "SHOP");
  await staff.locator("#tr-q").fill("2");
  await staff.getByTestId("btn-transfer").click();
  await expect(qty("MAIN")).toHaveText("5");
  await expect(qty("SHOP")).toHaveText("2");

  // The same warehouse twice is refused.
  await pick(staff, "Transfer between warehouses", "variant", SKU);
  await pick(staff, "Transfer between warehouses", "from", "MAIN");
  await pick(staff, "Transfer between warehouses", "to", "MAIN");
  await staff.locator("#tr-q").fill("1");
  await staff.getByTestId("btn-transfer").click();
  await expect(staff.getByTestId("flash-error")).toContainText("two different warehouses");

  // Adjustment needs a reason; a count records the difference.
  await pick(staff, "Adjust stock", "variant", SKU);
  await staff.locator("#ad-d").fill("-1");
  await staff.locator("#ad-r").fill("Damaged in handling");
  await staff.getByTestId("btn-adjust").click();
  await expect(qty("MAIN")).toHaveText("4");
  await pick(staff, "Stock count", "variant", SKU);
  await staff.locator("#ct-c").fill("6");
  await staff.getByTestId("btn-count").click();
  await expect(staff.getByTestId("flash-ok")).toContainText("difference 2");
  await expect(qty("MAIN")).toHaveText("6");

  // The ledger lists every movement with the running balance, newest first.
  await staff.goto(`/en/admin/movements?sku=${SKU}`);
  const rows = staff.getByTestId("ledger-row");
  await expect(rows).toHaveCount(6); // purchase, sale, transfer out + in, adjustment, count (refused operations leave no row)
  const text = await rows.allInnerTexts();
  expect(text[0]).toContain("Count");
  expect(text.at(-1)).toContain("Purchase");
  expect(text.join("\n")).toContain("Damaged in handling");

  // Public availability follows the stock: 6 + 2 = 8 units, threshold 5 -> in stock.
  await staff.goto(`/en/catalog/${NAME.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`);
  await expect(staff.getByTestId(`avail-${SKU}`)).toHaveText("In stock");
});
