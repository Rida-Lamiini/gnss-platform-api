import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { body, idParam, requireWeb, type Env } from "../auth";
import { defined, sql } from "../db";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional();
const Fields = {
  code: z.string().trim().min(2).max(32),
  nom: z.string().trim().min(2),
  description: z.string().trim().nullable().optional(),
  client: z.string().trim().nullable().optional(),
  statut: z.enum(["planifie", "actif", "termine", "archive"]).optional(),
  srid_sortie: z.number().int().positive().optional(),
  date_debut: date,
  date_fin: date,
};
const Create = z.object(Fields);
const Update = z.object(Fields).partial();
const Membre = z.object({ utilisateur_id: z.number().int().positive(), role_projet: z.enum(["chef", "operateur"]).default("operateur") });

const editors = requireWeb("admin", "superviseur");

export const projetRoutes = new Hono<Env>()
  .use(editors)
  .get("/", async (c) => {
    const rows = await sql`
      select p.id::int, p.code, p.nom, p.description, p.client, p.statut, p.srid_sortie,
             to_char(p.date_debut, 'YYYY-MM-DD') as date_debut, to_char(p.date_fin, 'YYYY-MM-DD') as date_fin, p.cree_le,
             (select count(*)::int from projet_membre m where m.projet_id = p.id) as nb_membres,
             (select count(*)::int from session_gnss s where s.projet_id = p.id) as nb_sessions,
             (select count(*)::int from position_gnss g join session_gnss s on s.id = g.session_id where s.projet_id = p.id) as nb_positions,
             (select max(coalesce(s.fin, s.debut, s.date_capture::timestamptz)) from session_gnss s where s.projet_id = p.id) as derniere_activite
      from projet p
      order by case p.statut when 'actif' then 0 when 'planifie' then 1 when 'termine' then 2 else 3 end, p.cree_le desc`;
    return c.json(rows);
  })
  .post("/", async (c) => {
    const d = await body(c, Create);
    const [p] = await sql`insert into projet ${sql({ ...defined(d), cree_par: c.get("user").sub })} returning id::int, code, nom`;
    return c.json(p, 201);
  })
  .get("/:id", async (c) => {
    const id = idParam(c);
    const [p] = await sql`select id::int, code, nom, description, client, statut, srid_sortie,
        to_char(date_debut, 'YYYY-MM-DD') as date_debut, to_char(date_fin, 'YYYY-MM-DD') as date_fin, cree_le
      from projet where id = ${id}`;
    if (!p) throw new HTTPException(404, { message: "Project not found" });
    const membres = await sql`select u.id::int, u.nom, u.email, u.role, u.actif, m.role_projet, m.ajoute_le
      from projet_membre m join utilisateur u on u.id = m.utilisateur_id
      where m.projet_id = ${id} order by m.role_projet, u.nom`;
    return c.json({ ...p, membres });
  })
  .patch("/:id", async (c) => {
    const id = idParam(c);
    const patch = defined(await body(c, Update));
    if (!Object.keys(patch).length) throw new HTTPException(400, { message: "Nothing to update" });
    const [p] = await sql`update projet set ${sql(patch)}, modifie_le = now() where id = ${id} returning id::int, code, nom`;
    if (!p) throw new HTTPException(404, { message: "Project not found" });
    return c.json(p);
  })
  .post("/:id/membres", async (c) => {
    const id = idParam(c);
    const d = await body(c, Membre);
    await sql`insert into projet_membre (projet_id, utilisateur_id, role_projet)
      values (${id}, ${d.utilisateur_id}, ${d.role_projet})
      on conflict (projet_id, utilisateur_id) do update set role_projet = excluded.role_projet`;
    return c.json({ ok: true }, 201);
  })
  .delete("/:id/membres/:uid", async (c) => {
    await sql`delete from projet_membre where projet_id = ${idParam(c)} and utilisateur_id = ${idParam(c, "uid")}`;
    return c.json({ ok: true });
  });
