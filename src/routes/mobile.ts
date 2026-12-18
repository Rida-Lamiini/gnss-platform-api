// Endpoints for the field app (APK). It never talks to Postgres directly.
import { Hono } from "hono";
import { z } from "zod";
import { body, issueToken, MOBILE_TTL, requireMobile, type Env } from "../auth";
import { sql } from "../db";
import { checkCredentials } from "./auth";

const Login = z.object({ email: z.string().trim().email(), password: z.string().min(1) });

export const mobileRoutes = new Hono<Env>()
  .post("/login", async (c) => {
    const { email, password } = await body(c, Login);
    const u = await checkCredentials(email, password);
    return c.json({
      token: await issueToken(u, "mobile"),
      expires_in: MOBILE_TTL,
      utilisateur: { id: u.id, nom: u.nom, email: u.email, role: u.role },
    });
  })
  .get("/me", requireMobile, (c) => {
    const u = c.get("user");
    return c.json({ id: u.sub, nom: u.nom, email: u.email, role: u.role });
  })
  /** Projects the signed-in operator is a member of (admins see all active ones). */
  .get("/projets", requireMobile, async (c) => {
    const u = c.get("user");
    const rows = await sql`
      select p.id::int, p.code, p.nom, p.description, p.statut, p.srid_sortie,
             to_char(p.date_debut, 'YYYY-MM-DD') as date_debut, to_char(p.date_fin, 'YYYY-MM-DD') as date_fin,
             m.role_projet
      from projet p
      left join projet_membre m on m.projet_id = p.id and m.utilisateur_id = ${u.sub}
      where p.statut in ('planifie', 'actif')
        and (m.utilisateur_id is not null or ${u.role} = 'admin')
      order by p.nom`;
    return c.json(rows);
  });
