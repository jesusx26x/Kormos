import Link from "next/link";
import type { AdminViewServerProps, Payload } from "payload";
import type { Documento, Movimiento } from "@/payload-types";
import { percentOf } from "../../finance/billing";
import { isClosed } from "../../finance/closing";
import { dbToDay, financeStart, today } from "../../finance/days";
import { isKind, type Kind } from "../../finance/ledger";
import { toInput } from "../../finance/movements";
import { formatMoney } from "../../finance/money";
import { payables, receivables } from "../../finance/queries";
import { canManageFinance, isDirection } from "../../roles";
import shared from "../admin.module.css";
import { companyInUse } from "../nav/menu";
import { kindTitle } from "./kindTitle";
import { MovementForm, type FormOptions, type Initial } from "./MovementForm";
import { Screen } from "./Screen";
import styles from "./finance.module.css";

const LEAD: Record<Kind, string> = {
  gasto: "Dinero que ya se pagó. Si fue para varias empresas o proyectos, repártelo: se cuenta una sola vez.",
  ingreso: "Dinero que ya se recibió de un cliente u otra fuente.",
  transferencia: "Dinero de una misma empresa que cambia de cuenta. No es ingreso ni gasto.",
  "entre-empresas": "Una empresa le presta o le devuelve dinero a otra. No es ingreso ni gasto.",
  aporte: "Un propietario pone dinero en una empresa. No es ingreso.",
  retiro: "Un propietario saca dinero de una empresa. No es gasto.",
};

/** Solo nombres: ni saldos, ni teléfonos, ni notas. También lo recibe el personal que registra gastos. */
async function loadOptions(payload: Payload, kind: Kind, full: boolean, correcting: Movimiento | null, headers: Headers): Promise<FormOptions> {
  const list = async (collection: "empresas" | "cuentas" | "categorias-finanzas" | "proyectos-clientes" | "proveedores" | "clientes") =>
    (await payload.find({ collection, where: { active: { equals: true } }, sort: "name", pagination: false, depth: 0, overrideAccess: true })).docs as unknown as Record<string, unknown>[];
  const [companies, accounts, categories, projects, suppliers, clients, owners, open, unpaid] = await Promise.all([
    list("empresas"),
    list("cuentas"),
    list("categorias-finanzas"),
    list("proyectos-clientes"),
    kind === "gasto" ? list("proveedores") : [],
    kind === "ingreso" && full ? list("clientes") : [],
    full ? payload.find({ collection: "usuarios", where: { role: { equals: "direccion" } }, pagination: false, depth: 0, overrideAccess: true }).then((r) => r.docs) : [],
    kind === "ingreso" && full ? receivables(payload) : [],
    kind === "gasto" && full ? payables(payload) : [],
  ]);
  const option = (d: Record<string, unknown>) => ({ id: d.id as number, name: String(d.name) });
  return {
    companies: companies.map(option),
    company: companyInUse(companies as { id: number; brand?: string }[], headers),
    accounts: accounts.map((a) => ({ ...option(a), currency: a.currency as "DOP" | "USD" })),
    categories: categories.filter((c) => c.type === kind).map(option),
    projects: projects.filter((p) => p.status !== "cancelado").map((p) => ({ ...option(p), company: p.company as number, client: full ? ((p.client as number | null) ?? null) : null })),
    partners: owners.map((u) => ({ id: u.id, name: u.name?.trim() || u.email })),
    suppliers: suppliers.map((s) => String(s.name)),
    clients: clients.map((c) => String(c.name)),
    pending: kind === "gasto" ? unpaid.flatMap((p) => {
      const own = correcting && idOf(correcting.payable) === p.id ? (correcting.applied ?? 0) : 0;
      const left = p.left + own;
      return left <= 0
        ? []
        : [{ id: p.id, label: `${p.supplier} · ${p.concept} (faltan ${formatMoney(left, p.currency)})`, company: p.company, currency: p.currency, left, suggested: left, concept: p.concept, category: p.category }];
    }) : open.flatMap((r) => {
      // Al corregir un cobro, lo que él mismo abonó vuelve a estar disponible
      const own = correcting && idOf(correcting.invoice) === r.id ? (correcting.applied ?? 0) : 0;
      const left = r.left + own;
      if (left <= 0) return [];
      const deposit = r.paid === 0 && r.depositPercent && r.depositPercent < 100 ? percentOf(r.total, r.depositPercent) : null;
      const step = deposit ? "Anticipo" : r.paid > 0 ? "Pago final" : "Pago";
      return [
        {
          id: r.id,
          label: `${r.number} · ${r.client} · ${r.concept} (faltan ${formatMoney(left, r.currency)})`,
          company: r.company,
          currency: r.currency,
          left,
          suggested: deposit ?? left,
          concept: `${step}: ${r.concept}`.slice(0, 200),
          category: (categories.find((c) => c.type === "ingreso" && c.name === (deposit ? "Anticipo" : "Pago final"))?.id as number) ?? null,
        },
      ];
    }),
  };
}

const idOf = (value: unknown) => (value && typeof value === "object" && "id" in value ? value.id : value);
const nameOf = (value: unknown) => (value && typeof value === "object" && "name" in value ? String(value.name) : "");

function initialOf(m: Movimiento, closed: boolean): Initial {
  return {
    ...toInput(m),
    // Su mes ya no admite cambios: el nuevo va en el mes abierto
    ...(closed ? { date: today() } : {}),
    id: m.id,
    supplier: nameOf(m.supplier),
    client: nameOf(m.client),
    receipts: (m.documents ?? []).filter((d): d is Documento => typeof d === "object").map((d) => ({ id: d.id, name: d.originalName ?? "archivo", url: d.url ?? "", image: Boolean(d.mimeType?.startsWith("image/")) })),
  };
}

/** /admin/finanzas/registrar?tipo=gasto, o ?corregir=12 */
export function RegisterView(props: AdminViewServerProps) {
  const { req } = props.initPageResult;
  const { payload, user } = req;
  return (
    <Screen
      props={props}
      need="record"
      render={async () => {
        const full = canManageFinance(user);
        const query = props.searchParams ?? {};
        const correcting = full && query.corregir ? await payload.findByID({ collection: "movimientos", id: Number(query.corregir), depth: 1, disableErrors: true, overrideAccess: false, user }) : null;
        const editable = correcting && correcting.state !== "anulado" ? correcting : null;
        const kind: Kind = editable ? editable.kind : full && isKind(query.tipo) ? query.tipo : "gasto";
        const options = await loadOptions(payload, kind, full, editable, req.headers);
        const lost = Boolean(query.corregir) && !editable;
        const pendingId = Number(kind === "gasto" ? query["por-pagar"] : query.factura) || undefined;
        const closed = Boolean(editable) && (await isClosed(payload, [editable!.company, editable!.toCompany, ...(editable!.splits ?? []).map((s) => s.company)].map(idOf).filter((id): id is number => typeof id === "number"), dbToDay(editable!.date)));
        const notYet = today() < financeStart();
        return (
          <div className={styles.registerPage}>
            <header>
              <p className={shared.eyebrow}>Finanzas</p>
              <h1 className={shared.dashTitle}>{lost ? "No se puede corregir" : kindTitle(kind, Boolean(editable))}</h1>
              <p className={shared.dashLead}>
                {lost ? "Ese movimiento ya está anulado o no existe." : closed ? "Su mes ya está cerrado: el original se resta hoy y este se guarda con fecha de hoy. Los dos quedan en el historial." : editable ? "Se anula el original y se guarda este en su lugar. Los dos quedan en el historial." : LEAD[kind]}
              </p>
            </header>
            {lost ? (
              <Link className={shared.siteLink} href="/admin/collections/movimientos">
                Ver los movimientos
              </Link>
            ) : notYet ? (
              <p className={styles.notice}>El registro empieza el 1 de enero de 2027, desde cero. Mientras tanto, prepara las cuentas, los clientes y los proyectos en el menú.</p>
            ) : options.accounts.length === 0 ? (
              <p className={styles.notice}>
                Antes hace falta una cuenta. {full ? <Link href="/admin/collections/cuentas/create">Agregar la primera cuenta</Link> : "Pídele a un propietario que la agregue."}
              </p>
            ) : (
              <MovementForm
                key={editable?.id ?? `${kind}-${pendingId ?? ""}`}
                kind={kind}
                options={options}
                today={today()}
                start={financeStart()}
                canManage={full}
                canApprove={full && isDirection(user)}
                initial={editable ? initialOf(editable, closed) : undefined}
                pendingId={pendingId}
              />
            )}
          </div>
        );
      }}
    />
  );
}
