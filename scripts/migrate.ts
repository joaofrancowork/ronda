import { readdir, readFile } from "node:fs/promises";
import pg from "pg";
import { seed } from "../src/demo/seed.ts";
import { fromPostgres } from "../src/server/postgres.ts";

const directory = new URL("../db/migrations/", import.meta.url);
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const db = fromPostgres(pool);

await db.query("create table if not exists migrations (name text primary key)");
for (const name of (await readdir(directory)).filter((file) => file.endsWith(".sql")).sort()) {
  await db.transaction(async (tx) => {
    const { rows } = await tx.query(
      "insert into migrations values ($1) on conflict do nothing returning name",
      [name],
    );
    if (rows.length === 0) return;
    await tx.query(await readFile(new URL(name, directory), "utf8"));
    console.log(`applied ${name}`);
  });
}
if (process.argv.includes("--seed")) await seed(db);
await pool.end();
