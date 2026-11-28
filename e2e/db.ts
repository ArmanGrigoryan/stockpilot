import "dotenv/config";
import pg from "pg";

const connect = async () => {
  const c = new pg.Client({ connectionString: process.env.DIRECT_URL ?? process.env.DATABASE_URL });
  await c.connect();
  return c;
};

/** Removes the product, stock and ledger rows an e2e run created (the ledger maintenance switch is only used for cleanup), and its enquiries. */
export async function cleanup(skuPrefix: string, emailDomain: string) {
  const c = await connect();
  try {
    await c.query("begin");
    await c.query(`select set_config('app.ledger_maintenance', 'on', true)`);
    const v = (await c.query(`select id, "productId" from "Variant" where sku like $1`, [`${skuPrefix}%`])).rows;
    const vids = v.map((r) => r.id);
    const pids = v.map((r) => r.productId);
    await c.query(`delete from "Movement" where "variantId" = any($1)`, [vids]);
    await c.query(`delete from "StockLevel" where "variantId" = any($1)`, [vids]);
    await c.query(`delete from "EnquiryLine" where "variantId" = any($1)`, [vids]);
    await c.query(`delete from "Variant" where id = any($1)`, [vids]);
    await c.query(`delete from "Product" where id = any($1)`, [pids]);
    await c.query(`delete from "EnquiryLine" where "enquiryId" in (select id from "Enquiry" where email like $1)`, [`%${emailDomain}`]);
    await c.query(`delete from "Enquiry" where email like $1`, [`%${emailDomain}`]);
    await c.query("commit");
  } catch (e) {
    await c.query("rollback");
    throw e;
  } finally {
    await c.end();
  }
}

export async function demoStock(sku: string): Promise<number> {
  const c = await connect();
  try {
    return Number((await c.query(`select coalesce(sum(l.qty),0) as n from "StockLevel" l join "Variant" v on v.id = l."variantId" where v.sku = $1`, [sku])).rows[0].n);
  } finally {
    await c.end();
  }
}
