import Link from "next/link";
import { notFound } from "next/navigation";
import type { DocumentViewServerProps } from "payload";
import type { ReactNode } from "react";
import type { Cliente, CuentasPorPagar, Documento, Factura } from "@/payload-types";
import { METHOD_LABELS } from "../../finance/billing";
import { isClosed } from "../../finance/closing";
import { dbToDay, formatDay } from "../../finance/days";
import { idOf } from "../../finance/input";
import { KINDS } from "../../finance/ledger";
import { formatMoney } from "../../finance/money";
import { canManageFinance, isDirection } from "../../roles";
import shared from "../admin.module.css";
import { ClearTrail } from "./ClearTrail";
import { formatDateTime } from "../dates";
import { DocumentActions } from "./DocumentActions";
import { MovementActions } from "./MovementActions";
import { ReceiptButton } from "./ReceiptButton";
import { StatePill } from "./StatePill";
import styles from "./finance.module.css";

const nameOf = (value: unknown) => (value && typeof value === "object" && "name" in value ? String(value.name) : null);

/** Ficha de un movimiento: se lee, se aprueba, se corrige o se anula. Nunca se edita encima. */
export async function MovementDetail({ initPageResult }: DocumentViewServerProps) {
  const { req, docID } = initPageResult;
  const { payload, user } = req;
  if (!canManageFinance(user)) notFound();
  const m = await payload.findByID({ collection: "movimientos", id: Number(docID), depth: 1, disableErrors: true, overrideAccess: false, user });
  if (!m) notFound();
  const money = (cents: number | null | undefined) => (cents ? formatMoney(cents, m.currency) : null);
  const link = (value: unknown, text: string) => {
    const id = value && typeof value === "object" && "id" in value ? value.id : value;
    return id ? <Link href={`/admin/collections/movimientos/${id}`}>{text}</Link> : null;
  };
  const invoice = m.invoice && typeof m.invoice === "object" ? (m.invoice as Factura) : null;
  const payable = m.payable && typeof m.payable === "object" ? (m.payable as CuentasPorPagar) : null;
  const receiptPdf = m.receiptPdf && typeof m.receiptPdf === "object" ? (m.receiptPdf as Documento) : null;
  const splits = m.splits ?? [];
  const paidByOther = splits.some((s) => nameOf(s.company) !== nameOf(m.company));
  const rows: [string, ReactNode][] = [
    ["Fecha", formatDay(m.date)],
    ["Empresa", splits.length === 1 ? nameOf(splits[0].company) : splits.length ? null : nameOf(m.company)],
    ["Proyecto", splits.length === 1 ? nameOf(splits[0].project) : null],
    [m.kind === "ingreso" ? "Recibió el dinero" : "Puso el dinero", paidByOther ? nameOf(m.company) : null],
    ["Empresa que recibe", nameOf(m.toCompany)],
    [m.toAccount ? "Sale de" : "Cuenta", nameOf(m.account)],
    ["Llega a", nameOf(m.toAccount)],
    ["Monto recibido", m.toAmount && m.toAmount !== m.amount && typeof m.toAccount === "object" && m.toAccount ? formatMoney(m.toAmount, m.toAccount.currency) : null],
    ["Tasa", m.rate !== 1 ? `RD$ ${m.rate} por dólar` : null],
    ["Factura", invoice ? <Link href={`/admin/collections/facturas/${invoice.id}`}>{`${invoice.number} · ${invoice.concept}`}</Link> : null],
    ["Abonó a la factura", invoice && m.applied && invoice.currency !== m.currency ? formatMoney(m.applied, invoice.currency) : null],
    ["Cuenta por pagar", payable ? <Link href={`/admin/collections/cuentas-por-pagar/${payable.id}`}>{payable.concept}</Link> : null],
    ["Abonó a la cuenta", payable && m.applied && payable.currency !== m.currency ? formatMoney(m.applied, payable.currency) : null],
    ["Categoría", nameOf(m.category)],
    ["Proveedor", nameOf(m.supplier)],
    ["Cliente", nameOf(m.client)],
    ["Propietario", m.partnerName],
    ["Forma de pago", m.method ? METHOD_LABELS[m.method] : null],
    ["Referencia", m.reference],
    ["Comprobante del proveedor", m.supplierDocument],
    ["ITBIS incluido", money(m.tax)],
    ["Notas", m.notes],
  ];
  const companies = [m.company, m.toCompany, ...splits.map((s) => s.company)].map(idOf).filter((id): id is number => id !== null);
  const closed = m.state !== "anulado" && (await isClosed(payload, companies, dbToDay(m.date)));
  const documents = (m.documents ?? []).filter((d): d is Documento => typeof d === "object");
  const history: [string, string | null | undefined, string | null | undefined, string | null | undefined][] = [
    ["Registró", m.registeredByName, m.createdAt, null],
    ["Aprobó", m.approvedByName, m.approvedAt, m.approvalNote],
    ["Anuló", m.voidedByName, m.voidedAt, m.voidReason],
  ];

  return (
    <div className={shared.dashboard}>
      <ClearTrail />
      <header className={shared.dashHead}>
        <div>
          <p className={shared.eyebrow}>
            {KINDS[m.kind].label} · Nº {m.id}
          </p>
          <h1 className={shared.dashTitle}>{m.concept}</h1>
          <p className={styles.total} data-void={m.state === "anulado" || undefined}>
            {formatMoney(m.amount, m.currency)} <StatePill state={m.state} />
          </p>
        </div>
        <div className={shared.headLinks}>
          <Link className={shared.siteLink} href="/admin/collections/movimientos">
            Todos los movimientos
          </Link>
        </div>
      </header>

      {m.replacedBy ? <p className={styles.notice}>Se corrigió. {link(m.replacedBy, "Ver el movimiento vigente")}</p> : null}
      {m.replaces ? <p className={styles.notice}>Corrige a un movimiento anterior. {link(m.replaces, "Ver el original")}</p> : null}

      {closed ? <p className={styles.notice}>Su mes ya está cerrado. Si lo corriges o lo anulas, el cambio cuenta con fecha de hoy y el mes cerrado queda igual.</p> : null}

      <MovementActions id={m.id} state={m.state} expense={m.kind === "gasto"} canApprove={isDirection(user)} />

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
          {splits.length > 1 ? (
            <table className={styles.table}>
              <caption>Reparto</caption>
              <thead>
                <tr>
                  <th scope="col">Empresa</th>
                  <th scope="col">Proyecto</th>
                  <th scope="col">Monto</th>
                </tr>
              </thead>
              <tbody>
                {splits.map((s, i) => (
                  <tr key={s.id ?? i}>
                    <td>{nameOf(s.company)}</td>
                    <td>{nameOf(s.project) ?? "Sin proyecto"}</td>
                    <td>{money(s.amount)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : null}
        </section>

        <div className={styles.stack}>
          {m.kind === "ingreso" && (m.state !== "anulado" || receiptPdf) ? (
            <section className={shared.panel} aria-labelledby="recibo-pago">
              <h2 id="recibo-pago" className={shared.panelTitle}>
                Recibo de pago{m.receiptNumber ? ` ${m.receiptNumber}` : ""}
              </h2>
              {m.state === "anulado" ? <p className={styles.notice}>Este cobro se anuló: el recibo ya no vale.</p> : null}
              {receiptPdf?.url ? (
                <DocumentActions url={receiptPdf.url} name={`Recibo de pago ${m.receiptNumber}.pdf`} email={(m.client as Cliente | null)?.email ?? ""} send={{ movement: m.id }} />
              ) : (
                <ReceiptButton id={m.id} />
              )}
            </section>
          ) : null}
          <section className={shared.panel} aria-labelledby="recibos">
            <h2 id="recibos" className={shared.panelTitle}>
              {m.kind === "gasto" ? "Recibos" : "Comprobantes"}
            </h2>
            {documents.length === 0 ? <p className={shared.empty}>{payable && m.hasDocument ? "La factura del proveedor está en la cuenta por pagar." : "No tiene."}</p> : null}
            <ul className={styles.receiptList}>
              {documents.map((d) => (
                <li key={d.id}>
                  <a className={styles.receipt} href={d.url ?? "#"} target="_blank" rel="noopener noreferrer">
                    {d.mimeType?.startsWith("image/") ? (
                      // eslint-disable-next-line @next/next/no-img-element -- archivo privado: se pide con la sesión, sin pasar por el optimizador
                      <img src={d.url ?? ""} alt={`Recibo ${d.originalName ?? ""}`} />
                    ) : (
                      <span>PDF</span>
                    )}
                  </a>
                </li>
              ))}
            </ul>
          </section>
          <section className={shared.panel} aria-labelledby="historial">
            <h2 id="historial" className={shared.panelTitle}>
              Historial
            </h2>
            <ul className={styles.history}>
              {history.map(([label, who, when, why]) =>
                who && when ? (
                  <li key={label}>
                    <strong>
                      {label}: {who}
                    </strong>
                    <span>{formatDateTime(when)}</span>
                    {why ? <span>Motivo: {why}</span> : null}
                  </li>
                ) : null,
              )}
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
