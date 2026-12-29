import Link from "next/link";
import { notFound } from "next/navigation";
import type { DocumentViewServerProps } from "payload";
import type { ComponentProps, ReactNode } from "react";
import type { Documento, Proveedore } from "@/payload-types";
import { statusOf } from "../../finance/billing";
import { dbToDay, formatDay, today } from "../../finance/days";
import { formatMoney } from "../../finance/money";
import { canManageFinance } from "../../roles";
import shared from "../admin.module.css";
import { ClearTrail } from "./ClearTrail";
import { HistoryPanel } from "./BillPanels";
import { PayableActions } from "./PayableActions";
import { InvoicePill, StatePill } from "./StatePill";
import styles from "./finance.module.css";

const populated = <T extends object>(value: unknown) => (value && typeof value === "object" ? (value as T) : null);
type Named = { id: number; name: string };

/** Ficha de una cuenta por pagar: cuánto falta, sus pagos y la factura del proveedor. */
export async function PayableDetail({ initPageResult }: DocumentViewServerProps) {
  const { req, docID } = initPageResult;
  const { payload, user } = req;
  if (!canManageFinance(user)) notFound();
  const p = await payload.findByID({ collection: "cuentas-por-pagar", id: Number(docID), depth: 1, disableErrors: true, overrideAccess: false, user });
  if (!p) notFound();
  const [payments, changes] = await Promise.all([
    payload.find({ collection: "movimientos", where: { payable: { equals: p.id }, state: { not_equals: "anulado" } }, sort: ["date", "id"], pagination: false, depth: 0, overrideAccess: true }).then((r) => r.docs),
    payload.find({ collection: "bitacora", where: { collectionSlug: { equals: "cuentas-por-pagar" }, docId: { equals: String(p.id) }, action: { equals: "modificar" } }, sort: "createdAt", limit: 50, depth: 0, overrideAccess: true }).then((r) => r.docs),
  ]);
  const paid = payments.reduce((sum, m) => sum + (m.applied ?? 0), 0);
  const left = p.total - paid;
  const voided = p.state === "anulada";
  const status = statusOf({ state: voided ? "anulada" : "emitida", total: p.total, paid, dueDay: p.dueDate ? dbToDay(p.dueDate) : null }, today());
  const money = (cents: number) => formatMoney(cents, p.currency);
  const [supplier, project] = [populated<Proveedore>(p.supplier), populated<Named>(p.project)];
  const documents = (p.documents ?? []).filter((d): d is Documento => typeof d === "object");
  const rows: [string, ReactNode][] = [
    ["Se le debe a", supplier ? <Link href={`/admin/finanzas/proveedor?id=${supplier.id}`}>{supplier.name}</Link> : null],
    ["Teléfono", supplier?.phone],
    ["Empresa", populated<Named>(p.company)?.name],
    ["Proyecto", project ? <Link href={`/admin/finanzas/proyecto?id=${project.id}`}>{project.name}</Link> : null],
    ["Categoría", populated<Named>(p.category)?.name],
    ["Fecha", formatDay(p.date)],
    ["Vence", p.dueDate ? formatDay(p.dueDate) : "Sin vencimiento"],
    ["Comprobante del proveedor", p.supplierDocument],
    ["Tasa estimada", p.rate !== 1 ? `RD$ ${p.rate} por dólar` : null],
    ["Notas", p.notes],
  ];
  const history: ComponentProps<typeof HistoryPanel>["steps"] = [
    ["Registró", p.registeredByName, p.createdAt, null],
    ...changes.map((c, i): [string, string, string, string | null | undefined] => [`Cambio ${i + 1}`, c.userEmail ?? "", c.createdAt, c.summary]),
    ["Anuló", p.voidedByName, p.voidedAt, p.voidReason && `Motivo: ${p.voidReason}`],
  ];

  return (
    <div className={shared.dashboard}>
      <ClearTrail />
      <header className={shared.dashHead}>
        <div>
          <p className={shared.eyebrow}>Cuenta por pagar</p>
          <h1 className={shared.dashTitle}>{p.concept}</h1>
          <p className={styles.total} data-void={voided || undefined}>
            {money(p.total)} <InvoicePill status={status} />
          </p>
        </div>
        <div className={shared.headLinks}>
          <Link className={shared.siteLink} href="/admin/finanzas/por-pagar">
            Por pagar
          </Link>
        </div>
      </header>

      {voided ? null : <PayableActions id={p.id} left={left} paid={paid} />}
      {voided ? null : (
        <dl className={styles.figures}>
          <div>
            <dt>Total</dt>
            <dd>{money(p.total)}</dd>
          </div>
          <div>
            <dt>Pagado</dt>
            <dd>{money(paid)}</dd>
          </div>
          <div>
            <dt>Falta</dt>
            <dd>{money(left)}</dd>
          </div>
        </dl>
      )}

      <div className={shared.columns}>
        <section className={shared.panel} aria-labelledby="datos">
          <h2 id="datos" className={shared.panelTitle}>
            Datos
          </h2>
          <dl className={styles.data}>
            {rows.map(([label, value]) =>
              value ? (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ) : null,
            )}
          </dl>
        </section>
        <div className={styles.stack}>
          <section className={shared.panel} aria-labelledby="pagos">
            <h2 id="pagos" className={shared.panelTitle}>
              Pagos
            </h2>
            {payments.length === 0 ? (
              <p className={shared.empty}>Todavía no se ha pagado nada.</p>
            ) : (
              <ul className={styles.movements}>
                {payments.map((m) => (
                  <li key={m.id}>
                    <Link href={`/admin/collections/movimientos/${m.id}`}>
                      <span>
                        <strong>{m.concept}</strong>
                        <small>{formatDay(m.date)}</small>
                      </span>
                      <span className={styles.amount}>
                        {money(m.applied ?? 0)}
                        {m.state === "por-aprobar" ? <StatePill state={m.state} /> : null}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className={shared.panel} aria-labelledby="archivos">
            <h2 id="archivos" className={shared.panelTitle}>
              Factura del proveedor
            </h2>
            {documents.length === 0 ? <p className={shared.empty}>No tiene.</p> : null}
            <ul className={styles.receiptList}>
              {documents.map((d) => (
                <li key={d.id}>
                  <a className={styles.receipt} href={d.url ?? "#"} target="_blank" rel="noopener noreferrer">
                    {d.mimeType?.startsWith("image/") ? (
                      // eslint-disable-next-line @next/next/no-img-element -- archivo privado: se pide con la sesión, sin pasar por el optimizador
                      <img src={d.url ?? ""} alt={`Archivo ${d.originalName ?? ""}`} />
                    ) : (
                      <span>PDF</span>
                    )}
                  </a>
                </li>
              ))}
            </ul>
          </section>
          <HistoryPanel steps={history} />
        </div>
      </div>
    </div>
  );
}
