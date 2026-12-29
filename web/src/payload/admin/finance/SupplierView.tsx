import Link from "next/link";
import type { AdminViewServerProps } from "payload";
import { formatDay, today } from "../../finance/days";
import { formatMoney } from "../../finance/money";
import { payables, pendingByCurrency, supplierSpent } from "../../finance/queries";
import shared from "../admin.module.css";
import { PayableList } from "./ReceivablesView";
import { Screen } from "./Screen";
import styles from "./finance.module.css";

const LIMIT = 50;
const nameOf = (value: unknown) => (value && typeof value === "object" && "name" in value ? String(value.name) : "");

/** /admin/finanzas/proveedor?id=5: lo comprado, lo pagado y lo que se le debe. */
export function SupplierView(props: AdminViewServerProps) {
  return <Screen props={props} need="manage" render={() => SupplierPage(props)} />;
}

async function SupplierPage({ initPageResult, searchParams }: AdminViewServerProps) {
  const { payload } = initPageResult.req;
  const id = Number(searchParams?.id) || 0;
  const supplier = id > 0 ? await payload.findByID({ collection: "proveedores", id, depth: 0, disableErrors: true, overrideAccess: true }) : null;
  if (!supplier)
    return (
      <header className={shared.dashHead}>
        <div>
          <p className={shared.eyebrow}>Finanzas</p>
          <h1 className={shared.dashTitle}>No se encontró el proveedor</h1>
        </div>
        <div className={shared.headLinks}>
          <Link className={shared.siteLink} href="/admin/collections/proveedores">
            Ver los proveedores
          </Link>
        </div>
      </header>
    );
  const year = today().slice(0, 4);
  const [bills, total, thisYear, companies, purchases] = await Promise.all([
    payables(payload, { supplier: id }),
    supplierSpent(payload, id),
    supplierSpent(payload, id, `${year}-01-01`),
    payload.find({ collection: "empresas", pagination: false, depth: 0, overrideAccess: true }).then((r) => r.docs),
    payload.find({ collection: "movimientos", where: { and: [{ supplier: { equals: id } }, { state: { not_equals: "anulado" } }] }, sort: ["-date", "-id"], limit: LIMIT, depth: 1, overrideAccess: true }),
  ]);
  const unpaid = bills.filter((b) => b.left > 0);
  const contact = [supplier.phone, supplier.email, supplier.taxId].filter(Boolean).join(" · ");

  return (
    <>
      <header className={shared.dashHead}>
        <div>
          <p className={shared.eyebrow}>Proveedor</p>
          <h1 className={shared.dashTitle}>{supplier.name}</h1>
          {contact ? <p className={shared.dashLead}>{contact}</p> : null}
        </div>
        <nav className={styles.register} aria-label="Acciones">
          <Link className={styles.primary} href={`/admin/finanzas/cuenta-por-pagar?proveedor=${id}`}>
            Nueva cuenta por pagar
          </Link>
          <Link className={styles.secondary} href={`/admin/collections/proveedores/${id}`}>
            Editar sus datos
          </Link>
        </nav>
      </header>
      <dl className={styles.figures}>
        <div>
          <dt>Se le debe</dt>
          <dd>{unpaid.length ? pendingByCurrency(unpaid).map((x) => formatMoney(x.amount, x.currency)).join(" + ") : formatMoney(0)}</dd>
        </div>
        <div>
          <dt>Pagado en {year}</dt>
          <dd>{formatMoney(thisYear)}</dd>
        </div>
        <div>
          <dt>Pagado desde el inicio</dt>
          <dd>{formatMoney(total)}</dd>
        </div>
      </dl>
      <div className={shared.columns}>
        <section className={shared.panel} aria-labelledby="pagar">
          <h2 id="pagar" className={shared.panelTitle}>
            Por pagar
          </h2>
          {unpaid.length === 0 ? <p className={shared.empty}>No se le debe nada.</p> : <PayableList list={unpaid} companies={companies} />}
        </section>
        <section className={shared.panel} aria-labelledby="compras">
          <h2 id="compras" className={shared.panelTitle}>
            Pagos ({purchases.totalDocs})
          </h2>
          {purchases.docs.length === 0 ? (
            <p className={shared.empty}>Todavía no hay ninguno.</p>
          ) : (
            <ul className={styles.movements}>
              {purchases.docs.map((m) => (
                <li key={m.id}>
                  <Link href={`/admin/collections/movimientos/${m.id}`}>
                    <span>
                      <strong>{m.concept}</strong>
                      <small>{[formatDay(m.date), ...new Set((m.splits ?? []).map((s) => nameOf(s.project) || nameOf(s.company))), m.supplierDocument].filter(Boolean).join(" · ")}</small>
                    </span>
                    <span className={styles.amount}>{formatMoney(m.amount, m.currency)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          {purchases.totalDocs > LIMIT ? <p className={styles.muted}>Se muestran los {LIMIT} más recientes.</p> : null}
        </section>
      </div>
    </>
  );
}
