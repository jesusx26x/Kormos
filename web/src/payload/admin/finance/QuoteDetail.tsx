import Link from "next/link";
import { notFound } from "next/navigation";
import type { DocumentViewServerProps } from "payload";
import type { ReactNode } from "react";
import type { Cliente, Documento } from "@/payload-types";
import { QUOTE_TITLE, quoteStatusOf } from "../../finance/billing";
import { dbToDay, formatDay, today } from "../../finance/days";
import { formatMoney } from "../../finance/money";
import { canManageFinance } from "../../roles";
import shared from "../admin.module.css";
import { ClearTrail } from "./ClearTrail";
import { BillPanel, HistoryPanel } from "./BillPanels";
import { DocumentActions } from "./DocumentActions";
import { QuoteActions } from "./QuoteActions";
import { InvoiceStatePill, QuotePill } from "./StatePill";
import styles from "./finance.module.css";

const populated = <T extends object>(value: unknown) => (value && typeof value === "object" ? (value as T) : null);

/** Ficha de una cotización: la respuesta del cliente, su PDF y lo que ya se facturó. */
export async function QuoteDetail({ initPageResult }: DocumentViewServerProps) {
  const { req, docID } = initPageResult;
  const { payload, user } = req;
  if (!canManageFinance(user)) notFound();
  const q = await payload.findByID({ collection: "cotizaciones", id: Number(docID), depth: 1, disableErrors: true, overrideAccess: false, user });
  if (!q) notFound();
  const [company, project, client, pdf] = [populated<{ name: string }>(q.company), populated<{ id: number; name: string }>(q.project), populated<Cliente>(q.client), populated<Documento>(q.pdf)];
  const invoices = (await payload.find({ collection: "facturas", where: { quote: { equals: q.id }, state: { not_equals: "anulada" } }, sort: "id", pagination: false, depth: 0, overrideAccess: true })).docs;
  const billed = invoices.reduce((sum, f) => (f.state === "emitida" ? sum + f.total : sum), 0);
  const left = q.total - billed;
  const money = (cents: number) => formatMoney(cents, q.currency);
  const version = (value: unknown, text: string) => {
    const id = populated<{ id: number }>(value)?.id ?? value;
    return id ? <Link href={`/admin/collections/cotizaciones/${id}`}>{text}</Link> : null;
  };
  const rows: [string, ReactNode][] = [
    ["Empresa", company?.name],
    ["Cliente", client ? <Link href={`/admin/collections/clientes/${client.id}`}>{q.clientName}</Link> : q.clientName],
    ["Proyecto", project ? <Link href={`/admin/finanzas/proyecto?id=${project.id}`}>{project.name}</Link> : null],
    ["Fecha", q.date ? formatDay(q.date) : q.state === "borrador" ? "La del día en que se emita" : null],
    ["Válida hasta", q.dueDate ? formatDay(q.dueDate) : null],
    ["Entrega", q.deliveryTime],
    ["Condiciones", q.terms],
    ["Nota", q.notes],
  ];

  return (
    <div className={shared.dashboard}>
      <ClearTrail />
      <header className={shared.dashHead}>
        <div>
          <p className={shared.eyebrow}>{q.number ? `Cotización · ${q.number}` : "Cotización · sin número"}</p>
          <h1 className={shared.dashTitle}>{q.concept}</h1>
          <p className={styles.total} data-void={q.state === "anulada" || undefined}>
            {money(q.total)} <QuotePill status={quoteStatusOf({ state: q.state, total: q.total, billed, dueDay: q.dueDate ? dbToDay(q.dueDate) : null }, today())} />
          </p>
        </div>
        <div className={shared.headLinks}>
          <Link className={shared.siteLink} href="/admin/collections/cotizaciones">
            Todas las cotizaciones
          </Link>
        </div>
      </header>

      {q.replacedBy ? <p className={styles.notice}>Se cambió por otra versión. {version(q.replacedBy, "Ver la vigente")}</p> : null}
      {q.replaces ? <p className={styles.notice}>Es una nueva versión. {version(q.replaces, "Ver la anterior")}</p> : null}

      <QuoteActions id={q.id} state={q.state} left={left} billed={billed} currency={q.currency} newProject={q.project ? null : `${q.concept} · ${q.clientName ?? ""}`.slice(0, 120)} />

      {q.state === "aprobada" ? (
        <dl className={styles.figures}>
          <div>
            <dt>Aprobado</dt>
            <dd>{money(q.total)}</dd>
          </div>
          <div>
            <dt>Facturado</dt>
            <dd>{money(billed)}</dd>
          </div>
          <div>
            <dt>Por facturar</dt>
            <dd>{money(left)}</dd>
          </div>
        </dl>
      ) : null}

      <div className={shared.columns}>
        <BillPanel doc={q} rows={rows} />

        <div className={styles.stack}>
          {pdf?.url ? (
            <section className={shared.panel} aria-labelledby="pdf">
              <h2 id="pdf" className={shared.panelTitle}>
                PDF
              </h2>
              <DocumentActions url={pdf.url} name={`${QUOTE_TITLE} ${q.number}.pdf`} email={client?.email ?? ""} send={{ bill: "cotizaciones", id: q.id }} />
            </section>
          ) : null}
          {invoices.length > 0 ? (
            <section className={shared.panel} aria-labelledby="facturas">
              <h2 id="facturas" className={shared.panelTitle}>
                Facturas de esta cotización
              </h2>
              <ul className={styles.movements}>
                {invoices.map((f) => (
                  <li key={f.id}>
                    <Link href={`/admin/collections/facturas/${f.id}`}>
                      <span>
                        <strong>{f.number ?? "Sin número"}</strong>
                        <small>{f.date ? formatDay(f.date) : "Todavía no cuenta como facturado"}</small>
                      </span>
                      <span className={styles.amount}>
                        {money(f.total)}
                        <InvoiceStatePill state={f.state} />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          <HistoryPanel
            steps={[
              ["Creó", q.createdByName, q.createdAt, null],
              ["Emitió", q.issuedByName, q.issuedAt, null],
              ["Último envío", q.lastSentTo, q.lastSentAt, null],
              ["Anotó la respuesta", q.answeredByName, q.answeredAt, q.answerNote],
              ["Anuló", q.voidedByName, q.voidedAt, q.voidReason && `Motivo: ${q.voidReason}`],
            ]}
          />
        </div>
      </div>
    </div>
  );
}
