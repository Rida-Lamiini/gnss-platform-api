import { Hono } from "hono";
import { deleteCookie, setCookie } from "hono/cookie";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { body, COOKIE, issueToken, requireWeb, WEB_TTL, type Env, type Role } from "../auth";
import { sql } from "../db";

const Login = z.object({ email: z.string().trim().email(), password: z.string().min(1) });

/** Shared by web and mobile login. Returns the user if email/password match an active account. */
export async function checkCredentials(email: string, password: string) {
  const [u] = await sql`select id::int, email, nom, role, actif, mot_de_passe_hash
    from utilisateur where lower(email) = lower(${email})`;
  // Always run a verify so timing does not reveal whether the email exists.
  const ok = await Bun.password.verify(password, u?.mot_de_passe_hash ?? "$argon2id$v=19$m=65536,t=2,p=1$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA").catch(() => false);
  if (!u || !ok) throw new HTTPException(401, { message: "Wrong email or password" });
  if (!u.actif) throw new HTTPException(403, { message: "This account is disabled" });
  await sql`update utilisateur set derniere_connexion = now() where id = ${u.id}`;
  return u as { id: number; email: string; nom: string; role: Role };
}

// Same site as the web app (dev proxy, or a reverse proxy in prod): "Lax".
// Web app on another domain than the API: set COOKIE_SAMESITE=None (forces Secure, so HTTPS only).
const sameSite = process.env.COOKIE_SAMESITE === "None" ? "None" : process.env.COOKIE_SAMESITE === "Strict" ? "Strict" : "Lax";
const cookieOpts = {
  httpOnly: true, sameSite, path: "/",
  secure: sameSite === "None" || process.env.NODE_ENV === "production",
} as const;

export const authRoutes = new Hono<Env>()
  .post("/login", async (c) => {
    const { email, password } = await body(c, Login);
    const u = await checkCredentials(email, password);
    if (u.role === "operateur") throw new HTTPException(403, { message: "Field operators sign in from the mobile app" });
    setCookie(c, COOKIE, await issueToken(u, "web"), { ...cookieOpts, maxAge: WEB_TTL });
    return c.json({ id: u.id, email: u.email, nom: u.nom, role: u.role });
  })
  .post("/logout", (c) => {
    deleteCookie(c, COOKIE, cookieOpts);
    return c.json({ ok: true });
  })
  .get("/me", requireWeb(), (c) => {
    const u = c.get("user");
    return c.json({ id: u.sub, email: u.email, nom: u.nom, role: u.role });
  });
