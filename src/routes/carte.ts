import { Hono } from "hono";
import { requireWeb, type Env } from "../auth";
import { sql } from "../db";

const MAX_POINTS = 50_000;

export const carteRoutes = new Hono<Env>()
  .use(requireWeb("admin", "superviseur"))
  /** GeoJSON of positions, optional filters: projet_id, session_id, qualite_min. */
  .get("/positions", async (c) => {
    const q = c.req.query();
    const projet = q.projet_id ? Number(q.projet_id) : null;
    const session = q.session_id ? Number(q.session_id) : null;
    const qualite = q.qualite_min ? Number(q.qualite_min) : null;
    const [r] = await sql`
      with pts as (
        select g.id, g.session_id, g.recu_le, g.qualite_fix, g.satellites, g.hdop, g.precision_m,
               g.hauteur_ellipsoidale_m, g.source, g.geometrie, s.projet_id, p.code as projet_code, u.nom as operateur
        from position_gnss g
        join session_gnss s on s.id = g.session_id
        left join projet p on p.id = s.projet_id
        left join utilisateur u on u.id = s.utilisateur_id
        where g.geometrie is not null
          and (${projet}::bigint is null or s.projet_id = ${projet})
          and (${session}::bigint is null or g.session_id = ${session})
          and (${qualite}::int is null or g.qualite_fix >= ${qualite})
        order by g.recu_le desc nulls last
        limit ${MAX_POINTS}
      )
      select json_build_object(
        'type', 'FeatureCollection',
        'bbox', (select case when count(*) > 0 then json_build_array(
                   st_xmin(st_extent(geometrie)), st_ymin(st_extent(geometrie)),
                   st_xmax(st_extent(geometrie)), st_ymax(st_extent(geometrie))) end from pts),
        'features', coalesce(json_agg(json_build_object(
          'type', 'Feature', 'id', id,
          'geometry', st_asgeojson(st_force2d(geometrie), 9)::json,
          'properties', json_build_object(
            'session_id', session_id, 'recu_le', recu_le, 'qualite_fix', qualite_fix, 'satellites', satellites,
            'hdop', hdop, 'precision_m', precision_m, 'hauteur_m', hauteur_ellipsoidale_m, 'source', source,
            'projet_id', projet_id, 'projet_code', projet_code, 'operateur', operateur)
        )), '[]'::json)
      ) as fc from pts`;
    return c.json(r.fc);
  })
  .get("/stats", async (c) => {
    const [r] = await sql`select
        (select count(*)::int from projet where statut = 'actif') as projets_actifs,
        (select count(*)::int from utilisateur where actif) as utilisateurs_actifs,
        (select count(*)::int from utilisateur where actif and role = 'operateur') as operateurs,
        (select count(*)::int from session_gnss) as sessions,
        (select count(*)::int from session_gnss where projet_id is null) as sessions_non_affectees,
        (select count(*)::int from position_gnss) as positions,
        (select count(*)::int from position_gnss where qualite_fix = 4) as positions_rtk_fixe,
        (select count(*)::int from trame_brute) as trames`;
    return c.json(r);
  });
