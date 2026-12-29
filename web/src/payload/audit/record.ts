import type { CollectionAfterChangeHook, CollectionAfterDeleteHook, CollectionConfig, CollectionSlug, PayloadRequest } from "payload";
import type { Bitacora } from "@/payload-types";

type Entry = {
  action: Bitacora["action"];
  collection: CollectionSlug;
  docId: number | string;
  title?: string | null;
  summary?: string;
  changes?: Change[];
  /** Quién lo hizo, cuando todavía no hay sesión (al entrar) */
  actor?: { id: number; email: string };
};
type Change = { field: string; before: unknown; after: unknown };

/** Apunta en la bitácora dentro de la misma operación: si el cambio no se guarda, el apunte tampoco. */
export async function recordAudit(req: PayloadRequest, { action, collection, docId, title, summary, changes, actor }: Entry) {
  const user = actor ?? req.user;
  await req.payload.create({
    collection: "bitacora",
    data: {
      action,
      userId: user?.id ?? null,
      userEmail: user?.email ?? "Sistema",
      collectionSlug: collection,
      docId: String(docId),
      docTitle: title ?? null,
      summary: summary ?? null,
      changes: changes ?? null,
    },
    depth: 0,
    overrideAccess: true,
    req,
  });
}

/** Una relación puede llegar como número o como ficha completa: se compara por su número. */
const plain = (value: unknown): unknown => {
  if (Array.isArray(value)) return value.map(plain);
  if (value && typeof value === "object") {
    if ("id" in value && ("createdAt" in value || "updatedAt" in value)) return value.id;
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, plain(v)]));
  }
  return value === undefined || value === "" ? null : value;
};

type Tracked = { name: string; label: string; format?: (value: unknown) => string };

const show = ({ format }: Tracked, value: unknown) => (value == null ? "vacío" : format ? format(value) : typeof value === "object" ? JSON.stringify(value) : String(value));

/** Ganchos para dejar en la bitácora los cambios de una colección, solo en los campos indicados. */
export function auditHooks(tracked: Tracked[], title: string): Required<Pick<NonNullable<CollectionConfig["hooks"]>, "afterChange" | "afterDelete">> {
  const afterChange: CollectionAfterChangeHook = async ({ collection, doc, operation, previousDoc, req }) => {
    const changes = tracked
      .map((t) => ({ t, before: operation === "create" ? null : plain(previousDoc?.[t.name]), after: plain(doc[t.name]) }))
      .filter((c) => JSON.stringify(c.before) !== JSON.stringify(c.after));
    const passwordChanged = operation === "update" && req.context.passwordChanged === true;
    if (operation === "update" && changes.length === 0 && !passwordChanged) return doc;
    const lines = changes.map(({ t, before, after }) => `${t.label}: ${operation === "create" ? "" : `${show(t, before)} → `}${show(t, after)}`);
    if (passwordChanged) lines.push("Contraseña cambiada.");
    await recordAudit(req, {
      action: operation === "create" ? "crear" : "modificar",
      collection: collection.slug,
      docId: doc.id,
      title: String(doc[title] ?? ""),
      summary: lines.join("\n"),
      changes: changes.map(({ t, before, after }) => ({ field: t.name, before, after })),
    });
    return doc;
  };
  const afterDelete: CollectionAfterDeleteHook = async ({ collection, doc, id, req }) => {
    await recordAudit(req, {
      action: "borrar",
      collection: collection.slug,
      docId: id,
      title: String(doc?.[title] ?? ""),
      summary: tracked.map((t) => `${t.label}: ${show(t, plain(doc?.[t.name]))}`).join("\n"),
      changes: tracked.map((t) => ({ field: t.name, before: plain(doc?.[t.name]), after: null })),
    });
    return doc;
  };
  return { afterChange: [afterChange], afterDelete: [afterDelete] };
}
