import type { Payload, PayloadRequest } from "payload";
import { atomic, financeError, idOf, personName, requireFinance, type Input } from "./input";
import { entries, type Entry } from "./queries";

// Conciliar es marcar qué movimientos ya se encontraron en el estado de cuenta
// del banco. No cambia ningún monto. Una transferencia se marca dos veces: una
// en cada cuenta.

const MAX = 500;
const all = { depth: 0, overrideAccess: true } as const;

export type AccountLine = { movement: number; day: string; concept: string; who: string; reference: string; kind: Entry["kind"]; native: number; reversal: boolean; checkedBy: string | null };

/** Lo que pasó por una cuenta, con lo ya encontrado en el banco. */
export async function accountLines(payload: Payload, account: number, period: { from: string; to: string }): Promise<AccountLine[]> {
  const [lines, marks] = await Promise.all([entries(payload, "caja", { ...period, account }), payload.find({ collection: "conciliaciones", where: { account: { equals: account } }, pagination: false, ...all })]);
  const by = new Map(marks.docs.map((d) => [idOf(d.movement), d.checkedByName]));
  const grouped = new Map<string, AccountLine>();
  for (const e of lines) {
    // Un gasto repartido son varias líneas aquí y un solo cargo en el banco
    const key = `${e.movement}${e.reversal ? ":R" : ""}`;
    const line = grouped.get(key);
    if (line) line.native += e.native ?? 0;
    else grouped.set(key, { movement: e.movement, day: e.day, concept: e.concept, who: e.who, reference: e.reference, kind: e.kind, native: e.native ?? 0, reversal: e.reversal, checkedBy: by.get(e.movement) ?? null });
  }
  // Entre empresas dentro de la misma cuenta entra y sale lo mismo: el banco no lo ve
  return [...grouped.values()].filter((l) => l.native !== 0);
}

export async function reconcile(req: PayloadRequest, input: Input) {
  requireFinance(req);
  const account = idOf(input.account);
  const movements = [...new Set((Array.isArray(input.movements) ? input.movements : []).map(idOf))].filter((id): id is number => id !== null);
  if (!account || movements.length === 0 || movements.length > MAX) throw financeError("Escoge al menos un movimiento.");
  await atomic(req, async () => {
    const where = { account: { equals: account }, movement: { in: movements } };
    if (input.checked !== true) {
      await req.payload.delete({ collection: "conciliaciones", where, ...all, req });
      return;
    }
    const passed = await req.payload.find({ collection: "libro", where: { account: { equals: account }, movement: { in: movements } }, pagination: false, ...all, req });
    const valid = new Set(passed.docs.map((l) => idOf(l.movement)));
    if (movements.some((m) => !valid.has(m))) throw financeError("Uno de esos movimientos no pasó por esa cuenta. Recarga la página.");
    const done = new Set((await req.payload.find({ collection: "conciliaciones", where, pagination: false, ...all, req })).docs.map((d) => idOf(d.movement)));
    for (const movement of movements.filter((m) => !done.has(m))) await req.payload.create({ collection: "conciliaciones", data: { key: `${account}:${movement}`, account, movement, checkedByName: personName(req) }, ...all, req });
  });
}
