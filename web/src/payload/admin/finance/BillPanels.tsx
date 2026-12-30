import type { ReactNode } from "react";
import type { Cotizacione, Factura } from "@/payload-types";
import { discountLabel, lineParts, schedule, writtenPercent } from "../../finance/billing";
import { formatAmount, formatMoney } from "../../finance/money";
import shared from "../admin.module.css";
import { formatDateTime } from "../dates";
import styles from "./finance.module.css";

/** Líneas, totales y datos de una cotización o factura. */
export function BillPanel({ doc: f, rows }: { doc: Cotizacione | Factura; rows: [string, ReactNode][] }) {
  const money = (cents: number) => formatMoney(cents, f.currency);
  return (
    <section className={shared.panel} aria-labelledby="detalle">
      <h2 id="detalle" className={shared.panelTitle}>
        Detalle
      </h2>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">Descripción</th>
            <th scope="col">Cantidad y precio</th>
            <th scope="col">Importe</th>
          </tr>
        </thead>
        <tbody>
          {(f.lines ?? []).map((l) => ({ ...l, ...lineParts(l.description) })).map((l) => (
            <tr key={l.id}>
              <td className={styles.multiline}>
                {l.name}
                {l.detail ? <small>{l.detail}</small> : null}
              </td>
              <td>
                {l.quantity} × {formatAmount(l.unitPrice)}
              </td>
              <td>{formatAmount(l.amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className={styles.sums}>
        {f.discount > 0 ? (
          <>
            <div>
              <dt>Subtotal</dt>
              <dd>{money(f.subtotal)}</dd>
            </div>
            <div>
              <dt>{discountLabel({ subtotal: f.subtotal, discount: f.discount, percent: writtenPercent(f.discountType, f.discountValue) })}</dt>
              <dd>{money(-f.discount)}</dd>
            </div>
          </>
        ) : null}
        <div data-total>
          <dt>Total</dt>
          <dd>{money(f.total)}</dd>
        </div>
        {schedule(f.total, f.depositPercent).map((s) => (
          <div key={s.label}>
            <dt>{s.label}</dt>
            <dd>{money(s.amount)}</dd>
          </div>
        ))}
      </dl>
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
  );
}

type Step = [string, string | null | undefined, string | null | undefined, string | null | undefined];
/** Quién hizo cada paso y cuándo. */
export function HistoryPanel({ steps: history }: { steps: Step[] }) {
  return (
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
              {why ? <span>{why}</span> : null}
            </li>
          ) : null,
        )}
      </ul>
    </section>
  );
}
