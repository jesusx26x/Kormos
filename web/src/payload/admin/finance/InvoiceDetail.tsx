import Link from "next/link";
import { notFound } from "next/navigation";
import type { DocumentViewServerProps } from "payload";
import type { ReactNode } from "react";
import type { Cliente, Documento } from "@/payload-types";
import { INVOICE_TITLE, schedule, statusOf } from "../../finance/billing";
import { dbToDay, formatDay, today } from "../../finance/days";
import { formatAmount, formatMoney } from "../../finance/money";
import { canManageFinance } from "../../roles";
import shared from "../admin.module.css";
import { formatDateTime } from "../dates";
import { DocumentActions } from "./DocumentActions";
import { InvoiceActions } from "./InvoiceActions";
import { InvoicePill } from "./StatePill";
import styles from "./finance.module.css";

const populated = <T extends object>(value: unknown) => (value && typeof value === "object" ? (value as T) : null);

/** Ficha de una factura interna: su estado, su PDF, lo cobrado y lo que falta. */
export async function InvoiceDetail({ initPageResult }: DocumentViewServerProps) {
  const { req, docID } = initPageResult;
  const { payload, user } = req;
  if (!canManageFinance(user)) notFound();
  const f = await payload.findByID({ collection: "facturas", id: Number(docID), depth: 1, disableErrors: true, overrideAccess: false, user });
  if (!f) notFound();
  const [company, project, client, pdf] = [populated<{ id: number; name: string }>(f.company), populated<{ id: number; name: string }>(f.project), populated<Cliente>(f.client), populated<Documento>(f.pdf)];
  const payments = (await payload.find({ collection: "movimientos", where: { invoice: { equals: f.id }, state: { not_equals: "anulado" } }, sort: ["date", "id"], pagination: false, depth: 0, overrideAccess: true })).docs;
  const paid = payments.reduce((sum, m) => sum + (m.applied ?? 0), 0);
  const left = f.total - paid;
  const status = statusOf({ state: f.state, total: f.total, paid, dueDay: f.dueDate ? dbToDay(f.dueDate) : null }, today());

  // Ingresos de la misma empresa y proyecto que todavía no son de ninguna factura
  const loose =
    f.state === "emitida" && left > 0 && company
      ? (
          await payload.find({
            collection: "movimientos",
            where: {
              and: [
                { kind: { equals: "ingreso" } },
                { state: { not_equals: "anulado" } },
                { invoice: { exists: false } },
                { currency: { equals: f.currency } },
                { amount: { less_than_equal: left } },
                { "splits.company": { equals: company.id } },
                project ? { "splits.project": { equals: project.id } } : { "splits.project": { exists: false } },
              ],
            },
            sort: "-date",
            limit: 30,
            depth: 0,
            overrideAccess: true,
          })
        ).docs.filter((m) => m.splits?.length === 1)
      : [];

  const money = (cents: number) => formatMoney(cents, f.currency);
  const invoiceLink = (value: unknown, text: string) => {
    const id = populated<{ id: number }>(value)?.id ?? value;
    return id ? <Link href={`/admin/collections/facturas/${id}`}>{text}</Link> : null;
  };
  const rows: [string, ReactNode][] = [
    ["Empresa", company?.name],
    ["Cliente", client ? <Link href={`/admin/collections/clientes/${client.id}`}>{f.clientName}</Link> : f.clientName],
    ["Proyecto", project?.name],
    ["Fecha", f.date ? formatDay(f.date) : f.state === "borrador" ? "La del día en que se emita" : null],
    ["Vence", f.dueDate ? formatDay(f.dueDate) : null],
    ["Condiciones", f.terms],
    ["Observaciones", f.notes],
  ];
  const history: [string, string | null | undefined, string | null | undefined, string | null | undefined][] = [
    ["Creó", f.createdByName, f.createdAt, null],
    ["Emitió", f.issuedByName, f.issuedAt, null],
    ["Último envío", f.lastSentTo, f.lastSentAt, null],
    ["Anuló", f.voidedByName, f.voidedAt, f.voidReason],
  ];

  return (
    <div className={shared.dashboard}>
      <header className={shared.dashHead}>
        <div>
          <p className={shared.eyebrow}>{f.number ? `Factura interna · ${f.number}` : "Factura interna · sin número"}</p>
          <h1 className={shared.dashTitle}>{f.concept}</h1>
          <p className={styles.total} data-void={f.state === "anulada" || undefined}>
            {money(f.total)} <InvoicePill status={status} />
          </p>
        </div>
        <div className={shared.headLinks}>
          <Link className={shared.siteLink} href="/admin/collections/facturas">
            Todas las facturas
          </Link>
        </div>
      </header>

      {f.replacedBy ? <p className={styles.notice}>Se corrigió. {invoiceLink(f.replacedBy, "Ver la vigente")}</p> : null}
      {f.replaces ? <p className={styles.notice}>Corrige a una anterior. {invoiceLink(f.replaces, "Ver la original")}</p> : null}

      <InvoiceActions id={f.id} state={f.state} left={left} paid={paid} loose={loose.map((m) => ({ id: m.id, label: `${formatDay(m.date)} · ${m.concept} · ${formatMoney(m.amount, m.currency)}` }))} />

      {f.state === "emitida" ? (
        <dl className={styles.figures}>
          <div>
            <dt>Total</dt>
            <dd>{money(f.total)}</dd>
          </div>
          <div>
            <dt>Cobrado</dt>
            <dd>{money(paid)}</dd>
          </div>
          <div>
            <dt>Pendiente</dt>
            <dd>{money(left)}</dd>
          </div>
        </dl>
      ) : null}

      <div className={shared.columns}>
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
              {(f.lines ?? []).map((l) => (
                <tr key={l.id}>
                  <td className={styles.multiline}>{l.description}</td>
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
                  <dt>Descuento</dt>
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

        <div className={styles.stack}>
          {pdf?.url ? (
            <section className={shared.panel} aria-labelledby="pdf">
              <h2 id="pdf" className={shared.panelTitle}>
                PDF
              </h2>
              <DocumentActions url={pdf.url} name={`${INVOICE_TITLE} ${f.number}.pdf`} email={client?.email ?? ""} send={{ invoice: f.id }} />
            </section>
          ) : null}
          {f.state === "emitida" ? (
            <section className={shared.panel} aria-labelledby="cobros">
              <h2 id="cobros" className={shared.panelTitle}>
                Cobros
              </h2>
              {payments.length === 0 ? (
                <p className={shared.empty}>Todavía no se ha cobrado nada.</p>
              ) : (
                <ul className={styles.movements}>
                  {payments.map((m) => (
                    <li key={m.id}>
                      <Link href={`/admin/collections/movimientos/${m.id}`}>
                        <span>
                          <strong>{m.concept}</strong>
                          <small>{[formatDay(m.date), m.receiptNumber].filter(Boolean).join(" · ")}</small>
                        </span>
                        <span className={styles.amount}>{money(m.applied ?? 0)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ) : null}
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
