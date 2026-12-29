import Link from "next/link";
import type { AdminViewServerProps, Payload } from "payload";
import type { Documento, Movimiento } from "@/payload-types";
import { financeStart, today } from "../../finance/days";
import { isKind, type Kind } from "../../finance/ledger";
import { toInput } from "../../finance/movements";
import { canManageFinance, isDirection } from "../../roles";
import shared from "../admin.module.css";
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
async function loadOptions(payload: Payload, kind: Kind, full: boolean): Promise<FormOptions> {
  const list = async (collection: "empresas" | "cuentas" | "categorias-finanzas" | "proyectos-clientes" | "proveedores" | "clientes") =>
    (await payload.find({ collection, where: { active: { equals: true } }, sort: "name", pagination: false, depth: 0, overrideAccess: true })).docs as unknown as Record<string, unknown>[];
  const [companies, accounts, categories, projects, suppliers, clients, owners] = await Promise.all([
    list("empresas"),
    list("cuentas"),
    list("categorias-finanzas"),
    list("proyectos-clientes"),
    kind === "gasto" ? list("proveedores") : [],
    kind === "ingreso" && full ? list("clientes") : [],
    full ? payload.find({ collection: "usuarios", where: { role: { equals: "direccion" } }, pagination: false, depth: 0, overrideAccess: true }).then((r) => r.docs) : [],
  ]);
  const option = (d: Record<string, unknown>) => ({ id: d.id as number, name: String(d.name) });
  return {
    companies: companies.map(option),
    accounts: accounts.map((a) => ({ ...option(a), currency: a.currency as "DOP" | "USD" })),
    categories: categories.filter((c) => c.type === kind).map(option),
    projects: projects.filter((p) => p.status !== "cancelado").map((p) => ({ ...option(p), company: p.company as number })),
    partners: owners.map((u) => ({ id: u.id, name: u.name?.trim() || u.email })),
    suppliers: suppliers.map((s) => String(s.name)),
    clients: clients.map((c) => String(c.name)),
  };
}

const nameOf = (value: unknown) => (value && typeof value === "object" && "name" in value ? String(value.name) : "");

function initialOf(m: Movimiento): Initial {
  return {
    ...toInput(m),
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
        const options = await loadOptions(payload, kind, full);
        const lost = Boolean(query.corregir) && !editable;
        const notYet = today() < financeStart();
        return (
          <div className={styles.registerPage}>
            <header>
              <p className={shared.eyebrow}>Finanzas</p>
              <h1 className={shared.dashTitle}>{lost ? "No se puede corregir" : kindTitle(kind, Boolean(editable))}</h1>
              <p className={shared.dashLead}>
                {lost ? "Ese movimiento ya está anulado o no existe." : editable ? "Se anula el original y se guarda este en su lugar. Los dos quedan en el historial." : LEAD[kind]}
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
                key={editable?.id ?? kind}
                kind={kind}
                options={options}
                today={today()}
                start={financeStart()}
                canManage={full}
                canApprove={full && isDirection(user)}
                initial={editable ? initialOf(editable) : undefined}
              />
            )}
          </div>
        );
      }}
    />
  );
}
