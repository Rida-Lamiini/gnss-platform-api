import { SQL } from "bun";

export const sql = new SQL(process.env.DATABASE_URL!, { max: 10, idleTimeout: 30 });

/** Keeps only keys whose value is not undefined, for partial updates. */
export function defined<T extends Record<string, unknown>>(o: T): Partial<T> {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as Partial<T>;
}
