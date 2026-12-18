import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { body, idParam, requireWeb, type Env } from "../auth";
import { defined, sql } from "../db";

const Role = z.enum(["admin", "superviseur", "operateur"]);
const Create = z.object({
  email: z.string().trim().email(),
  nom: z.string().trim().min(2),
  telephone: z.string().trim().optional().nullable(),
  role: Role,
  password: z.string().min(8, "at least 8 characters"),
});
const Update = z.object({
  nom: z.string().trim().min(2).optional(),
  telephone: z.string().trim().nullable().optional(),
  role: Role.optional(),
  actif: z.boolean().optional(),
  password: z.string().min(8, "at least 8 characters").optional(),
});

export const utilisateurRoutes = new Hono<Env>()
  // Supervisors can list users (to pick project members); only admins change them.
  .get("/", requireWeb("admin", "superviseur"), async (c) => {
    const rows = await sql`
      select u.id::int, u.email, u.nom, u.telephone, u.role, u.actif, u.derniere_connexion, u.cree_le,
             (select count(*)::int from projet_membre m where m.utilisateur_id = u.id) as nb_projets,
             (select count(*)::int from session_gnss s where s.utilisateur_id = u.id) as nb_sessions
      from utilisateur u order by u.actif desc, u.nom`;
    return c.json(rows);
  })
  .post("/", requireWeb("admin"), async (c) => {
    const d = await body(c, Create);
    const hash = await Bun.password.hash(d.password);
    const [u] = await sql`insert into utilisateur (email, nom, telephone, role, mot_de_passe_hash)
      values (${d.email}, ${d.nom}, ${d.telephone ?? null}, ${d.role}, ${hash})
      returning id::int, email, nom, telephone, role, actif`;
    return c.json(u, 201);
  })
  .patch("/:id", requireWeb("admin"), async (c) => {
    const id = idParam(c);
    const d = await body(c, Update);
    const me = c.get("user");
    if (id === me.sub && (d.actif === false || (d.role && d.role !== "admin")))
      throw new HTTPException(400, { message: "You cannot disable or demote your own account" });
    const patch = defined({
      nom: d.nom, telephone: d.telephone, role: d.role, actif: d.actif,
      mot_de_passe_hash: d.password ? await Bun.password.hash(d.password) : undefined,
    });
    if (!Object.keys(patch).length) throw new HTTPException(400, { message: "Nothing to update" });
    const [u] = await sql`update utilisateur set ${sql(patch)}, modifie_le = now() where id = ${id}
      returning id::int, email, nom, telephone, role, actif`;
    if (!u) throw new HTTPException(404, { message: "User not found" });
    return c.json(u);
  });
