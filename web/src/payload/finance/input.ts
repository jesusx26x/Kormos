import { sql } from "@payloadcms/db-postgres/drizzle";
import { APIError, commitTransaction, initTransaction, killTransaction, type CollectionSlug, type DataFromCollectionSlug, type PayloadRequest } from "payload";
import { canManageFinance } from "../roles";
import { BASE, MAX_CENTS, type Currency } from "./money";

// Piezas comunes de movimientos, facturas y recibos: leer lo que llega de fuera,
// guardar todo o nada, y que dos personas a la vez no se pisen.

/** Lo que manda una pantalla. Llega de fuera: cada dato se comprueba aquí. */
export type Input = Record<string, unknown>;

export const financeError = (message: string, status = 400, data: Record<string, unknown> | null = null) => new APIError(message, status, data, true);

export const idOf = (value: unknown): number | null => {
  const id = value && typeof value === "object" && "id" in value ? value.id : value;
  return typeof id === "number" && Number.isSafeInteger(id) && id > 0 ? id : null;
};
export const textOf = (value: unknown, max: number) => (typeof value === "string" && value.trim() ? value.trim().replace(/\s+/g, " ").slice(0, max) : null);
export const isCents = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value > 0 && value <= MAX_CENTS;

export const personName = (req: PayloadRequest) => req.user?.name?.trim() || req.user?.email || "Sistema";

/** Una ficha que existe y está en uso. `label` dice qué falta con las palabras de la pantalla. */
export async function active(req: PayloadRequest, collection: CollectionSlug, value: unknown, label: string) {
  const id = idOf(value);
  if (!id) throw financeError(`Escoge ${label}.`);
  const doc = (await req.payload.findByID({ collection, id, depth: 0, disableErrors: true, overrideAccess: true, req })) as unknown as Record<string, unknown> | null;
  if (!doc || doc.active === false) throw financeError(`${label[0].toUpperCase()}${label.slice(1)} ya no está disponible. Escoge otra vez.`);
  return { ...doc, id };
}

export const account = async (req: PayloadRequest, value: unknown, label: string) => {
  const doc = await active(req, "cuentas", value, label);
  return { id: doc.id, currency: (doc as { currency?: Currency }).currency ?? BASE };
};

/** Busca por nombre sin distinguir mayúsculas; si no existe, crea la ficha. */
export async function byName(req: PayloadRequest, collection: "clientes" | "proveedores", value: unknown): Promise<number | null> {
  const name = textOf(value, 120);
  if (!name) return null;
  const same = (other: string) => other.trim().toLocaleLowerCase("es") === name.toLocaleLowerCase("es");
  const { docs } = await req.payload.find({ collection, where: { name: { like: name } }, limit: 50, depth: 0, overrideAccess: true, req });
  const found = docs.find((d) => same(d.name));
  return found ? found.id : (await req.payload.create({ collection, data: { name, active: true }, depth: 0, overrideAccess: true, req })).id;
}

/** El proyecto escogido, o uno nuevo de esa empresa si solo se escribió su nombre: así no hay que ir a crearlo antes. */
export async function projectOf(req: PayloadRequest, input: Input, company: number, client: number | null = null): Promise<number | null> {
  const same = (doc: object) => idOf((doc as { company?: unknown }).company) === company;
  if (input.project) {
    const doc = await active(req, "proyectos-clientes", input.project, "el proyecto");
    if (!same(doc)) throw financeError("El proyecto no es de la empresa escogida.");
    return doc.id;
  }
  const name = textOf(input.projectName, 120);
  if (!name) return null;
  if (!canManageFinance(req.user)) throw financeError("Ese proyecto no existe. Pide que lo agreguen.", 403);
  const { docs } = await req.payload.find({ collection: "proyectos-clientes", where: { name: { like: name }, company: { equals: company }, active: { equals: true } }, limit: 50, depth: 0, overrideAccess: true, req });
  const found = docs.find((d) => d.name.trim().toLocaleLowerCase("es") === name.toLocaleLowerCase("es"));
  return found ? found.id : (await req.payload.create({ collection: "proyectos-clientes", data: { name, company, client, status: "en-curso", active: true }, depth: 0, overrideAccess: true, req })).id;
}

/** Todo o nada: si algo falla a mitad, no queda ni el movimiento, ni el libro, ni el apunte. */
export async function atomic<T>(req: PayloadRequest, work: () => Promise<T>): Promise<T> {
  const mine = await initTransaction(req);
  try {
    const result = await work();
    if (mine) await commitTransaction(req);
    return result;
  } catch (error) {
    if (mine) await killTransaction(req);
    throw error;
  }
}

type Session = { execute: (query: unknown) => Promise<{ rows: Record<string, unknown>[] }> };
/** La conexión de la operación en curso. Las finanzas necesitan PostgreSQL: SQLite no agrupa operaciones. */
export async function session(req: PayloadRequest): Promise<Session> {
  const db = req.payload.db as unknown as { name: string; sessions: Record<string | number, { db: Session }> };
  const transaction = await req.transactionID;
  if (db.name !== "postgres" || !transaction) throw financeError("Las finanzas necesitan una base PostgreSQL. Avisa a quien administra el sitio.", 501);
  return db.sessions[transaction].db;
}

/** Aparta una ficha hasta terminar: la segunda persona espera y ve lo que hizo la primera. */
export async function lockRow(req: PayloadRequest, table: "movimientos" | "facturas" | "cotizaciones" | "cuentas_por_pagar" | "proyectos_clientes", id: number) {
  await (await session(req)).execute(sql`SELECT id FROM ${sql.identifier(table)} WHERE id = ${id} FOR UPDATE`);
}

const SERIES = { cotizacion: "COT", factura: "FAC", recibo: "REC" } as const;
/**
 * El siguiente número de una empresa: KOR-0001, KOR-0002… Se toma dentro de la
 * misma operación: si algo falla, el número no se gasta y no quedan huecos.
 */
export async function nextNumber(req: PayloadRequest, company: { id: number; prefix: string }, type: keyof typeof SERIES): Promise<string> {
  const { rows } = await (await session(req)).execute(sql`
    INSERT INTO "numeraciones" ("company_id", "type", "last") VALUES (${company.id}, ${type}, 1)
    ON CONFLICT ("company_id", "type") DO UPDATE SET "last" = "numeraciones"."last" + 1, "updated_at" = now()
    RETURNING "last"`);
  return `${SERIES[type]}-${company.prefix}-${String(Number(rows[0].last)).padStart(4, "0")}`;
}

export const requireFinance = (req: PayloadRequest) => {
  if (!req.user) throw financeError("Inicia sesión en el panel.", 401);
  if (!canManageFinance(req.user)) throw financeError("No tienes permiso para esto.", 403);
};
export const reasonOf = (input: Input) => {
  const reason = textOf(input.reason, 300);
  if (!reason || reason.length < 4) throw financeError("Escribe el motivo: queda en el historial.");
  return reason;
};

/** Registra una vez aunque la petición llegue dos (doble toque, o reintento tras quedarse sin señal). */
export async function once<S extends "movimientos" | "facturas" | "cotizaciones" | "cuentas-por-pagar">(req: PayloadRequest, collection: S, input: Input, work: (key: string) => Promise<DataFromCollectionSlug<S>>): Promise<DataFromCollectionSlug<S>> {
  if (typeof input.clientKey !== "string" || !/^[\w-]{16,64}$/.test(input.clientKey)) throw financeError("Recarga la página e inténtalo de nuevo.");
  const key = `${req.user!.id}:${input.clientKey}`;
  const existing = async () => (await req.payload.find({ collection, where: { clientKey: { equals: key } }, limit: 1, depth: 0, overrideAccess: true })).docs[0] as DataFromCollectionSlug<S> | undefined;
  const before = await existing();
  if (before) return before;
  try {
    return await atomic(req, () => work(key));
  } catch (error) {
    const saved = await existing();
    if (saved) return saved;
    throw error;
  }
}

