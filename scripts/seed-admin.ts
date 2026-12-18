// Creates the first admin from ADMIN_EMAIL / ADMIN_PASSWORD / ADMIN_NOM if it does not exist yet.
import { SQL } from "bun";

const { ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NOM = "Administrateur" } = process.env;
if (!ADMIN_EMAIL || !ADMIN_PASSWORD) throw new Error("ADMIN_EMAIL and ADMIN_PASSWORD are required");

const sql = new SQL(process.env.DATABASE_URL!);
const [existing] = await sql`select id from utilisateur where lower(email) = lower(${ADMIN_EMAIL})`;
if (existing) {
  console.log(`admin already exists (id ${existing.id})`);
} else {
  const hash = await Bun.password.hash(ADMIN_PASSWORD);
  const [u] = await sql`insert into utilisateur (email, nom, mot_de_passe_hash, role)
    values (${ADMIN_EMAIL}, ${ADMIN_NOM}, ${hash}, 'admin') returning id`;
  console.log(`admin created (id ${u.id})`);
}
await sql.close();
