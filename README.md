# GNSS Platform — API

Backend for the GNSS field data platform. Bun + Hono over Neon Postgres + PostGIS.
Serves the admin web app ([gnss-platform-web](https://github.com/Rida-Lamiini/gnss-platform-web)) and the field app (APK).

```
APK (field) ──HTTPS + Bearer token──▶  this API  ──▶  Neon Postgres + PostGIS
admin web app ────── cookie session ──▲
```

## Run

Needs [Bun](https://bun.sh) 1.3+.

```bash
bun install
cp .env.example .env     # fill DATABASE_URL, JWT_SECRET, ADMIN_*
bun run migrate          # applies db/migrations/*.sql not yet in schema_migrations
bun run seed:admin       # creates the first admin from ADMIN_EMAIL / ADMIN_PASSWORD
bun run dev              # http://localhost:3000
bun run typecheck
```

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Postgres connection string (PostGIS required) |
| `JWT_SECRET` | 32+ chars; signs web cookies and mobile tokens |
| `PORT` | default 3000 |
| `WEB_ORIGIN` | web app origin(s) allowed by CORS, comma-separated |
| `COOKIE_SAMESITE` | `Lax` when web and API share a site; `None` when the web app is on another domain (HTTPS only) |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NOM` | first admin, used by `seed:admin` |

## Roles

| Role | Web platform | Mobile app |
|---|---|---|
| `admin` | everything, including users | yes, sees all active projects |
| `superviseur` | projects, members, sessions, map | yes |
| `operateur` | refused at login | yes, sees projects they are a member of |

## Database

`db/migrations/0003_utilisateurs_projets.sql` adds `utilisateur`, `projet`, `projet_membre`, and nullable
`projet_id` / `utilisateur_id` on `session_gnss`. Migrations 0001–0002 come from the field bridge and are already
applied; keep every migration in one shared, numbered sequence, recorded in `schema_migrations`.

`position_gnss` columns are **generated from the `donnees` JSON**, so a position is written by inserting `donnees` only:

```json
{ "latitude": 33.5731, "longitude": -7.6198, "hauteurEllipsoidaleM": 62.25,
  "qualiteFix": 4, "satellitesUtilises": 18, "hdop": 0.7, "precisionM": 0.012, "source": "GGA" }
```

`qualiteFix` follows NMEA GGA: 0 none, 1 GPS, 2 DGPS, 4 RTK fixed, 5 RTK float.

## API for the field app (APK)

The APK never holds the database connection string.

| Method | Path | Body / header | Returns |
|---|---|---|---|
| POST | `/api/mobile/login` | `{ "email", "password" }` | `{ token, expires_in, utilisateur }` (30 days) |
| GET | `/api/mobile/me` | `Authorization: Bearer <token>` | signed-in user |
| GET | `/api/mobile/projets` | `Authorization: Bearer <token>` | projects the operator is assigned to |

Planned: an upload endpoint (session + NMEA sentences + positions, batched, idempotent on `session_gnss.uuid`).

## Web endpoints (cookie session)

`/api/auth/{login,logout,me}` · `/api/utilisateurs` (admin writes) · `/api/projets` + `/:id/membres` ·
`/api/sessions` (list, assign project/operator) · `/api/carte/positions` (GeoJSON, `?projet_id=&session_id=`) ·
`/api/carte/stats` · `/api/health`
