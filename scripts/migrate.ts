// Applies db/migrations/*.sql not yet recorded in schema_migrations (same table the field bridge uses).
import { SQL } from "bun";
import { readdir } from "node:fs/promises";
import path from "node:path";

const sql = new SQL(process.env.DATABASE_URL!);
const dir = path.resolve(import.meta.dir, "../db/migrations");

await sql`create table if not exists schema_migrations (nom text primary key, appliquee_le timestamptz not null default now())`;
const done = new Set((await sql`select nom from schema_migrations`).map((r: { nom: string }) => r.nom));
const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();

for (const f of files) {
  if (done.has(f)) { console.log(`skip  ${f}`); continue; }
  const body = await Bun.file(path.join(dir, f)).text();
  await sql.begin(async (tx) => {
    await tx.unsafe(body);
    await tx`insert into schema_migrations (nom) values (${f})`;
  });
  console.log(`apply ${f}`);
}
await sql.close();
