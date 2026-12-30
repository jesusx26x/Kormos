import crypto from "node:crypto";
import { and, eq, gt } from "@payloadcms/db-postgres/drizzle";
import type { AnyPgColumn, PgTable } from "@payloadcms/db-postgres/drizzle/pg-core";
import type { Payload, PayloadRequest } from "payload";
import type { EntradasPendiente } from "@/payload-types";
import { takeAttempt } from "../security/limits";
import { cityOf, deviceName } from "./device";
import { notifyPhones, phonesOf } from "./phones";

export const APPROVAL_MINUTES = 3;

const newKey = () => crypto.randomBytes(32).toString("base64url");
const hash = (key: string) => crypto.createHash("sha256").update(key).digest("hex");
const isKey = (value: unknown): value is string => typeof value === "string" && /^[\w-]{43}$/.test(value);
const now = () => new Date().toISOString();

/** Lo que ve quien está entrando: la clave para esperar la respuesta y el número que debe escribir en el celular. */
export type Waiting = { wait: string; number: string };

/**
 * Avisa a los celulares de quien acaba de dar bien su contraseña. Devuelve null
 * si no tiene, si ninguno recibió el aviso o si ya se enviaron demasiados:
 * entonces se entra con el código, como siempre.
 */
export async function askPhones(req: PayloadRequest, userId: number): Promise<Waiting | null> {
  const { payload } = req;
  const phones = await phonesOf(payload, userId);
  // El tope evita que alguien con la contraseña mande avisos sin parar hasta que se apruebe uno por cansancio
  if (phones.length === 0) return null;
  for (const limit of ["aviso-celular", "aviso-celular-dia"] as const) if (!(await takeAttempt(payload, limit, String(userId)))) return null;
  await payload.delete({ collection: "entradas-pendientes", where: { expiresAt: { less_than: now() } }, overrideAccess: true });

  const wait = newKey();
  const approval = newKey();
  const number = String(crypto.randomInt(10, 100));
  const from = [deviceName(req.headers), cityOf(req.headers)].filter(Boolean).join(" · ");
  const expiresAt = new Date(Date.now() + APPROVAL_MINUTES * 60_000).toISOString();
  const { id } = await payload.create({
    collection: "entradas-pendientes",
    data: { userId, waitHash: hash(wait), approveHash: hash(approval), number, status: "pendiente", from, expiresAt },
    overrideAccess: true,
  });
  const reached = await notifyPhones(payload, phones, { title: "¿Estás entrando al panel?", body: `${from}. Toca para aprobar o rechazar.`, approval }, APPROVAL_MINUTES * 60);
  if (reached > 0) return { wait, number };
  await payload.delete({ collection: "entradas-pendientes", id, overrideAccess: true });
  return null;
}

async function find(payload: Payload, field: "waitHash" | "approveHash", key: unknown) {
  if (!isKey(key)) return null;
  const { docs } = await payload.find({
    collection: "entradas-pendientes",
    where: { and: [{ [field]: { equals: hash(key) } }, { expiresAt: { greater_than: now() } }] },
    limit: 1,
    overrideAccess: true,
  });
  return docs[0] ?? null;
}

export const entryWaiting = (payload: Payload, wait: unknown) => find(payload, "waitHash", wait);
export const entryToApprove = (payload: Payload, approval: unknown) => find(payload, "approveHash", approval);

type Table = PgTable & Record<"id" | "status" | "expiresAt", AnyPgColumn>;
type Db = { drizzle: { update: (t: Table) => { set: (v: object) => { where: (w: unknown) => { returning: (f: object) => Promise<unknown[]> } } } }; tables: Record<string, Table> };

/** La primera respuesta es la que vale: en una sola orden de la base, para que probar varios números a la vez no sirva. */
export async function answer(payload: Payload, entry: EntradasPendiente, status: "aprobada" | "rechazada") {
  const { drizzle, tables } = payload.db as unknown as Db;
  const table = tables.entradas_pendientes;
  const rows = await drizzle
    .update(table)
    .set({ status })
    .where(and(eq(table.id, entry.id), eq(table.status, "pendiente"), gt(table.expiresAt, now())))
    .returning({ id: table.id });
  return rows.length === 1;
}
