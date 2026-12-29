import Link from "next/link";
import type { AdminViewServerProps } from "payload";
import { dbToDay, today } from "../../finance/days";
import shared from "../admin.module.css";
import { InvoiceForm, type InvoiceInitial } from "./InvoiceForm";
import { Screen } from "./Screen";
import styles from "./finance.module.css";

const TITLES = { nueva: "Nueva factura interna", editar: "Editar borrador", copiar: "Copia de una factura", corregir: "Corregir factura" };
const LEADS = {
  nueva: "Se guarda como borrador para revisarla. Al emitirla recibe su número y ya no cambia.",
  editar: "Todavía no tiene número: puedes cambiar lo que quieras.",
  copiar: "Con los mismos datos, para no escribirlos de nuevo.",
  corregir: "Se anula la original y se emite esta con un número nuevo. Lo ya cobrado pasa a la nueva.",
};
type Mode = keyof typeof TITLES;
const idOf = (value: unknown) => (value && typeof value === "object" && "id" in value ? (value.id as number) : ((value as number | null | undefined) ?? null));

/** /admin/finanzas/factura, o ?editar=3, ?copiar=3, ?corregir=3 */
export function InvoiceView(props: AdminViewServerProps) {
  const { payload } = props.initPageResult.req;
  return (
    <Screen
      props={props}
      need="manage"
      render={async () => {
        const query = props.searchParams ?? {};
        const mode: Mode = query.editar ? "editar" : query.corregir ? "corregir" : query.copiar ? "copiar" : "nueva";
        const list = async (collection: "empresas" | "clientes" | "proyectos-clientes") => (await payload.find({ collection, where: { active: { equals: true } }, sort: "name", pagination: false, depth: 0, overrideAccess: true })).docs;
        const [companies, clients, projects, doc] = await Promise.all([
          list("empresas"),
          list("clientes"),
          list("proyectos-clientes"),
          mode === "nueva" ? null : payload.findByID({ collection: "facturas", id: Number(query[mode]), depth: 0, disableErrors: true, overrideAccess: true }),
        ]);
        const lost = mode !== "nueva" && (!doc || (mode === "editar" && doc.state !== "borrador") || (mode === "corregir" && doc.state !== "emitida"));
        const day = (value: string | null | undefined) => (value ? dbToDay(value) : "");
        const initial: InvoiceInitial | undefined =
          doc && !lost
            ? {
                id: doc.id,
                company: idOf(doc.company),
                project: idOf(doc.project),
                client: doc.clientName ?? "",
                concept: doc.concept,
                currency: doc.currency,
                lines: (doc.lines ?? []).map(({ description, quantity, unitPrice }) => ({ description, quantity, unitPrice })),
                discountType: doc.discountType,
                discountValue: doc.discountValue,
                depositPercent: doc.depositPercent ?? null,
                date: mode === "copiar" ? "" : day(doc.date),
                dueDate: mode === "copiar" ? "" : day(doc.dueDate),
                terms: doc.terms ?? "",
                notes: doc.notes ?? "",
              }
            : undefined;
        return (
          <div className={styles.registerPage}>
            <header>
              <p className={shared.eyebrow}>Finanzas</p>
              <h1 className={shared.dashTitle}>{lost ? "No se puede abrir" : TITLES[mode]}</h1>
              <p className={shared.dashLead}>{lost ? "Esa factura no existe o ya cambió de estado." : LEADS[mode]}</p>
            </header>
            {lost ? (
              <Link className={shared.siteLink} href="/admin/collections/facturas">
                Ver las facturas
              </Link>
            ) : (
              <InvoiceForm
                key={`${mode}-${initial?.id ?? 0}`}
                mode={mode}
                initial={initial}
                today={today()}
                companies={companies.map((c) => ({ id: c.id, name: c.name, depositPercent: "depositPercent" in c ? (c.depositPercent ?? null) : null }))}
                clients={clients.map((c) => ({ id: c.id, name: c.name }))}
                projects={projects.flatMap((p) => ("company" in p && p.status !== "cancelado" ? [{ id: p.id, name: p.name, company: idOf(p.company)!, client: idOf(p.client), depositPercent: p.depositPercent ?? null }] : []))}
              />
            )}
          </div>
        );
      }}
    />
  );
}
