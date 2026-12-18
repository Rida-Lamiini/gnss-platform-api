import { Hono } from "hono";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { logger } from "hono/logger";
import { secureHeaders } from "hono/secure-headers";
import { sql } from "./db";
import { authRoutes } from "./routes/auth";
import { carteRoutes } from "./routes/carte";
import { mobileRoutes } from "./routes/mobile";
import { projetRoutes } from "./routes/projets";
import { sessionRoutes } from "./routes/sessions";
import { utilisateurRoutes } from "./routes/utilisateurs";

const app = new Hono()
  .use(logger())
  .use(secureHeaders())
  // WEB_ORIGIN: comma-separated list of web app origins allowed to call the API with cookies.
  .use("/api/*", cors({
    origin: (process.env.WEB_ORIGIN ?? "http://localhost:5173").split(",").map((o) => o.trim()).filter(Boolean),
    credentials: true,
  }))
  .get("/api/health", async (c) => {
    await sql`select 1`;
    return c.json({ ok: true });
  })
  .route("/api/auth", authRoutes)
  .route("/api/utilisateurs", utilisateurRoutes)
  .route("/api/projets", projetRoutes)
  .route("/api/sessions", sessionRoutes)
  .route("/api/carte", carteRoutes)
  .route("/api/mobile", mobileRoutes);

app.onError((err, c) => {
  if (err instanceof HTTPException) return c.json({ error: err.message }, err.status);
  const pg = err as { errno?: string; code?: string; detail?: string };
  if (pg.errno === "23505") return c.json({ error: "Already exists (duplicate email or code)" }, 409);
  if (pg.errno === "23503") return c.json({ error: "Linked record not found" }, 400);
  console.error(err);
  return c.json({ error: "Server error" }, 500);
});

export type AppType = typeof app;
export default { port: Number(process.env.PORT ?? 3000), fetch: app.fetch };
