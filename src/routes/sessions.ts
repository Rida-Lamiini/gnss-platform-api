import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { body, idParam, requireWeb, type Env } from "../auth";
import { defined, sql } from "../db";

const Assign = z.object({
  projet_id: z.number().int().positive().nullable().optional(),
  utilisateur_id: z.number().int().positive().nullable().optional(),
});

export const sessionRoutes = new Hono<Env>()
  .use(requireWeb("admin", "superviseur"))
  .get("/", async (c) => {
    const projet = c.req.query("projet_id");
    const rows = await sql`
      select s.id::int, s.uuid, s.debut, s.fin, to_char(s.date_capture, 'YYYY-MM-DD') as date_capture,
             s.origine, s.fichier_source, s.methode_connexion, s.statut_final, s.message_erreur,
             s.recepteur->>'marque' as recepteur_marque, s.recepteur->>'modele' as recepteur_modele,
             s.recepteur->>'numeroSerie' as recepteur_serie, s.appareil->>'nom' as appareil_nom,
             s.projet_id::int, p.code as projet_code, p.nom as projet_nom,
             s.utilisateur_id::int, u.nom as utilisateur_nom,
             (select count(*)::int from trame_brute t where t.session_id = s.id) as nb_trames,
             (select count(*)::int from position_gnss g where g.session_id = s.id) as nb_positions,
             (select count(*)::int from evenement_gnss e where e.session_id = s.id) as nb_evenements
      from session_gnss s
      left join projet p on p.id = s.projet_id
      left join utilisateur u on u.id = s.utilisateur_id
      where ${projet === "none" ? sql`s.projet_id is null` : projet ? sql`s.projet_id = ${Number(projet)}` : sql`true`}
      order by coalesce(s.debut, s.date_capture::timestamptz) desc nulls last, s.id desc
      limit 500`;
    return c.json(rows);
  })
  .patch("/:id", async (c) => {
    const patch = defined(await body(c, Assign));
    if (!Object.keys(patch).length) throw new HTTPException(400, { message: "Nothing to update" });
    const [s] = await sql`update session_gnss set ${sql(patch)} where id = ${idParam(c)} returning id::int`;
    if (!s) throw new HTTPException(404, { message: "Session not found" });
    return c.json(s);
  });
