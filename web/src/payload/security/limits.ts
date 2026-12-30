import crypto from "node:crypto";
import { lt, sql } from "@payloadcms/db-postgres/drizzle";
import type { AnyPgColumn, PgTable } from "@payloadcms/db-postgres/drizzle/pg-core";
import type { Payload } from "payload";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * Cuántas veces se puede hacer cada cosa por ventana de tiempo. Los límites por
 * dirección de internet frenan a un robot; los demás, a quien use muchas.
 */
const LIMITS = {
  "entrada-ip": { max: 30, windowMs: 15 * MINUTE },
  "entrada-ip-cuenta": { max: 8, windowMs: 15 * MINUTE },
  // Alto a propósito: con uno bajo, cualquiera podría dejar fuera a otra persona
  "entrada-cuenta": { max: 100, windowMs: HOUR },
  "clave-actual": { max: 10, windowMs: 15 * MINUTE },
  "aviso-celular": { max: 5, windowMs: 15 * MINUTE },
  "aviso-celular-dia": { max: 25, windowMs: DAY },
  "aviso-prueba": { max: 5, windowMs: 15 * MINUTE },
  "recuperar-ip": { max: 6, windowMs: HOUR },
  "suscribir-ip": { max: 5, windowMs: HOUR },
  "suscribir-correo": { max: 1, windowMs: 10 * MINUTE },
  "suscribir-correo-mes": { max: 3, windowMs: 30 * DAY },
  // El plan del correo tiene un tope diario que también usan facturas y recibos
  "suscribir-todos": { max: 60, windowMs: DAY },
} as const;
export type Limit = keyof typeof LIMITS;

type Table = PgTable & Record<"key" | "count" | "expiresAt", AnyPgColumn>;
type Rows = Promise<{ count: number }[]>;
type Db = {
  drizzle: {
    insert: (t: Table) => { values: (v: object) => { onConflictDoUpdate: (o: object) => { returning: (f: object) => Rows } } };
    update: (t: Table) => { set: (v: object) => { where: (w: unknown) => Promise<unknown> } };
    delete: (t: Table) => { where: (w: unknown) => Promise<unknown> };
  };
  tables: Record<string, Table>;
};
const database = (payload: Payload) => {
  const db = payload.db as unknown as Db;
  return { drizzle: db.drizzle, table: db.tables.limites };
};

/** Nunca se guarda la dirección ni el correo: solo una huella que no se puede deshacer sin la clave del sitio. */
function keyOf(payload: Payload, limit: Limit, subject: string, now: number) {
  const slot = Math.floor(now / LIMITS[limit].windowMs);
  return crypto.createHmac("sha256", payload.secret).update(`${limit}:${slot}:${subject}`).digest("hex");
}

/**
 * Apunta un intento y dice si cabe en el límite. Suma y lee en una sola orden
 * de la base: cien peticiones a la vez no consiguen cien intentos. Va fuera de
 * la operación en curso, así que el apunte queda aunque esta falle.
 */
export async function takeAttempt(payload: Payload, limit: Limit, subject: string, now = Date.now()): Promise<boolean> {
  const { drizzle, table } = database(payload);
  const { max, windowMs } = LIMITS[limit];
  const expiresAt = new Date((Math.floor(now / windowMs) + 1) * windowMs).toISOString();
  const [row] = await drizzle
    .insert(table)
    .values({ key: keyOf(payload, limit, subject, now), count: 1, expiresAt })
    .onConflictDoUpdate({ target: table.key, set: { count: sql`${table.count} + 1` } })
    .returning({ count: table.count });
  // Al estrenar una huella se borran las vencidas: la tabla no crece sin fin
  if (Number(row.count) === 1) await drizzle.delete(table).where(lt(table.expiresAt, new Date(now).toISOString()));
  return Number(row.count) <= max;
}

/** Devuelve el intento de quien demostró ser quien dice: entrar bien no gasta. */
export async function releaseAttempt(payload: Payload, limit: Limit, subject: string, now = Date.now()) {
  const { drizzle, table } = database(payload);
  await drizzle.update(table).set({ count: sql`${table.count} - 1` }).where(sql`${table.key} = ${keyOf(payload, limit, subject, now)} and ${table.count} > 0`);
}

/** Desde dónde llega la petición. Vercel escribe estas cabeceras y descarta las que mande el visitante. */
export function clientIp(headers: Headers | undefined): string | null {
  const value = headers?.get("x-real-ip") ?? headers?.get("x-forwarded-for")?.split(",")[0];
  return value?.trim() || null;
}
