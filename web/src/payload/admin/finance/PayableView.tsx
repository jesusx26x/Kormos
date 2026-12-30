import Link from "next/link";
import type { AdminViewServerProps } from "payload";
import { dbToDay, financeStart, today } from "../../finance/days";
import { idOf } from "../../finance/input";
import { payables } from "../../finance/queries";
import shared from "../admin.module.css";
import { companyInUse } from "../nav/menu";
import { PayableForm, type PayableInitial } from "./PayableForm";
import { Screen } from "./Screen";
import styles from "./finance.module.css";

/** /admin/finanzas/cuenta-por-pagar, o ?id=12 para cambiarla. También ?proyecto=3 o ?proveedor=5. */
export function PayableView(props: AdminViewServerProps) {
  return <Screen props={props} need="manage" render={() => Payable(props)} />;
}

async function Payable({ initPageResult, searchParams }: AdminViewServerProps) {
  const { payload } = initPageResult.req;
  const query = searchParams ?? {};
  const all = { sort: "name", pagination: false, depth: 0, overrideAccess: true } as const;
  const inUse = { active: { equals: true } };
  const [companies, projects, categories, suppliers, recent, doc] = await Promise.all([
    payload.find({ collection: "empresas", where: inUse, ...all }).then((r) => r.docs),
    payload.find({ collection: "proyectos-clientes", where: { ...inUse, status: { not_equals: "cancelado" } }, ...all }).then((r) => r.docs),
    payload.find({ collection: "categorias-finanzas", where: { ...inUse, type: { equals: "gasto" } }, ...all }).then((r) => r.docs),
    payload.find({ collection: "proveedores", where: inUse, ...all }).then((r) => r.docs),
    payload.find({ collection: "cuentas-por-pagar", where: { state: { equals: "vigente" } }, sort: "-createdAt", limit: 300, depth: 0, overrideAccess: true, select: { supplier: true, category: true } }).then((r) => r.docs),
    query.id ? payload.findByID({ collection: "cuentas-por-pagar", id: Number(query.id), depth: 1, disableErrors: true, overrideAccess: true }) : null,
  ]);
  const editable = doc?.state === "vigente" ? doc : null;
  const lost = Boolean(query.id) && !editable;
  const notYet = today() < financeStart();
  const project = projects.find((p) => String(p.id) === query.proyecto);
  const initial: PayableInitial | undefined = editable
    ? {
        id: editable.id,
        concept: editable.concept,
        supplier: typeof editable.supplier === "object" ? editable.supplier.name : "",
        company: idOf(editable.company)!,
        project: idOf(editable.project),
        category: idOf(editable.category)!,
        date: dbToDay(editable.date),
        dueDate: editable.dueDate ? dbToDay(editable.dueDate) : "",
        total: editable.total,
        currency: editable.currency,
        rate: editable.rate,
        supplierDocument: editable.supplierDocument ?? "",
        notes: editable.notes ?? "",
        paid: (await payables(payload, { supplier: idOf(editable.supplier)! })).some((p) => p.id === editable.id && p.paid > 0),
      }
    : undefined;
  return (
    <div className={styles.registerPage}>
      <header>
        <p className={shared.eyebrow}>Finanzas</p>
        <h1 className={shared.dashTitle}>{lost ? "No se puede cambiar" : editable ? "Cambiar cuenta por pagar" : "Nueva cuenta por pagar"}</h1>
        <p className={shared.dashLead}>
          {lost ? "Esa cuenta está anulada o no existe." : editable ? (initial?.paid ? "Ya tiene pagos: solo se pueden cambiar el concepto, el total, las fechas y las notas." : "Lo que decía antes queda en el historial de cambios.") : "Algo que ya se compró o se contrató y se pagará después. Cuenta en el costo del proyecto desde hoy, y en la caja al pagarlo."}
        </p>
      </header>
      {lost ? (
        <Link className={shared.siteLink} href="/admin/finanzas/por-pagar">
          Ver por pagar
        </Link>
      ) : notYet ? (
        <p className={styles.notice}>El registro empieza el 1 de enero de 2027, desde cero.</p>
      ) : (
        <PayableForm
          key={editable?.id ?? "nueva"}
          today={today()}
          start={financeStart()}
          companies={companies.map((c) => ({ id: c.id, name: c.name }))}
          projects={projects.map((p) => ({ id: p.id, name: p.name, company: idOf(p.company)!, client: idOf(p.client) }))}
          categories={categories.map((c) => ({ id: c.id, name: c.name }))}
          suppliers={suppliers.map((s) => ({ name: s.name, category: idOf(recent.find((r) => idOf(r.supplier) === s.id)?.category) }))}
          requested={{ company: idOf(project?.company) ?? companyInUse(companies, initPageResult.req.headers), project: project?.id ?? null, supplier: suppliers.find((s) => String(s.id) === query.proveedor)?.name ?? "" }}
          initial={initial}
        />
      )}
    </div>
  );
}
