import type { Context, MiddlewareHandler } from "hono";
import { getCookie } from "hono/cookie";
import { HTTPException } from "hono/http-exception";
import { sign, verify } from "hono/jwt";
import type { ZodType } from "zod";

export type Role = "admin" | "superviseur" | "operateur";
export type Claims = { sub: number; role: Role; nom: string; email: string; aud: "web" | "mobile"; exp: number };
export type Env = { Variables: { user: Claims } };

const SECRET = process.env.JWT_SECRET!;
if (!SECRET || SECRET.length < 32) throw new Error("JWT_SECRET must be set (32+ chars)");

export const COOKIE = "gnss_session";
export const WEB_TTL = 60 * 60 * 12; // 12 h
export const MOBILE_TTL = 60 * 60 * 24 * 30; // 30 days: field teams work offline for long stretches

export function issueToken(u: { id: number; role: Role; nom: string; email: string }, aud: Claims["aud"]) {
  const ttl = aud === "web" ? WEB_TTL : MOBILE_TTL;
  const claims: Claims = { sub: u.id, role: u.role, nom: u.nom, email: u.email, aud, exp: Math.floor(Date.now() / 1000) + ttl };
  return sign(claims, SECRET, "HS256");
}

async function readToken(token: string | undefined, aud: Claims["aud"]) {
  if (!token) return null;
  try {
    const c = (await verify(token, SECRET, "HS256")) as unknown as Claims;
    return c.aud === aud ? c : null;
  } catch {
    return null;
  }
}

/** Web platform: cookie session, restricted to the given roles. */
export const requireWeb = (...roles: Role[]): MiddlewareHandler<Env> => async (c, next) => {
  const claims = await readToken(getCookie(c, COOKIE), "web");
  if (!claims) throw new HTTPException(401, { message: "Not signed in" });
  if (roles.length && !roles.includes(claims.role)) throw new HTTPException(403, { message: "Not allowed for your role" });
  c.set("user", claims);
  await next();
};

/** Field app (APK): Authorization: Bearer <token>. */
export const requireMobile: MiddlewareHandler<Env> = async (c, next) => {
  const h = c.req.header("authorization");
  const claims = await readToken(h?.startsWith("Bearer ") ? h.slice(7) : undefined, "mobile");
  if (!claims) throw new HTTPException(401, { message: "Invalid or expired token" });
  c.set("user", claims);
  await next();
};

export async function body<T>(c: Context, schema: ZodType<T>): Promise<T> {
  const raw = await c.req.json().catch(() => {
    throw new HTTPException(400, { message: "Invalid JSON body" });
  });
  const r = schema.safeParse(raw);
  if (!r.success) {
    const i = r.error.issues[0];
    throw new HTTPException(400, { message: `${i.path.join(".") || "body"}: ${i.message}` });
  }
  return r.data;
}

export function idParam(c: Context, name = "id") {
  const n = Number(c.req.param(name));
  if (!Number.isInteger(n) || n <= 0) throw new HTTPException(400, { message: `Invalid ${name}` });
  return n;
}
