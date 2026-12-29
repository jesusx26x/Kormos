import Link from "next/link";
import type { AdminViewServerProps } from "payload";
import type { ReactNode } from "react";
import { daysBetween } from "../../finance/billing";
import { dayToDb, formatDay, today } from "../../finance/days";
import { formatMoney } from "../../finance/money";
import { payables, pendingByCurrency, receivables, type Payable, type Receivable } from "../../finance/queries";
import shared from "../admin.module.css";
import { InvoiceLinks } from "./InvoicesToolbar";
import { PayableLinks } from "./PayablesToolbar";
import { Screen } from "./Screen";
import { InvoicePill } from "./StatePill";
import styles from "./finance.module.css";

type Pending = Receivable | Payable;
type Named = { id: number; name: string };
type View = "pendientes" | "vencidas" | "pagadas";
const VIEWS: Record<View, { label: string; keep: (r: Pending) => boolean }> = {
  pendientes: { label: "Pendientes", keep: (r) => r.left > 0 },
  vencidas: { label: "Vencidas", keep: (r) => r.status === "vencida" },
  pagadas: { label: "Pagadas", keep: (r) => r.status === "pagada" },
};
const MAX_PAID = 100;

/** Por cobrar y por pagar son la misma pantalla, con el dinero en sentido contrario. */
const SIDES = {
  cobrar: { path: "por-cobrar", title: "Por cobrar", pending: "Pendiente de cobro", empty: "Nadie debe nada.", whole: "Facturas internas", links: <InvoiceLinks /> },
  pagar: { path: "por-pagar", title: "Por pagar", pending: "Pendiente de pago", empty: "No se debe nada.", whole: "Cuentas por pagar", links: <PayableLinks /> },
} satisfies Record<string, Record<"path" | "title" | "pending" | "empty" | "whole", string> & { links: ReactNode }>;

export const dueText = ({ due, status }: Pick<Receivable, "due" | "status">) => {
  if (!due) return "Sin vencimiento";
  const days = daysBetween(due, today());
  if (status !== "vencida") return days === 0 ? "Vence hoy" : `Vence el ${formatDay(dayToDb(due))}`;
  return days === 1 ? "Venció ayer" : `Venció hace ${days} días`;
};

/** /admin/finanzas/por-cobrar?empresa=1&ver=vencidas */
export function ReceivablesView(props: AdminViewServerProps) {
  return <Screen props={props} need="manage" render={() => PendingPage(props, "cobrar")} />;
}
/** /admin/finanzas/por-pagar?empresa=1&ver=vencidas */
export function PayablesView(props: AdminViewServerProps) {
  return <Screen props={props} need="manage" render={() => PendingPage(props, "pagar")} />;
}

async function PendingPage({ initPageResult, searchParams }: AdminViewServerProps, which: keyof typeof SIDES) {
  const { payload } = initPageResult.req;
  const side = SIDES[which];
  const companies = (await payload.find({ collection: "empresas", sort: "name", pagination: false, depth: 0, overrideAccess: true })).docs;
  const company = companies.find((c) => String(c.id) === searchParams?.empresa) ?? null;
  const view: View = typeof searchParams?.ver === "string" && Object.hasOwn(VIEWS, searchParams.ver) ? (searchParams.ver as View) : "pendientes";
  const all: Pending[] = which === "cobrar" ? await receivables(payload, { company: company?.id }) : await payables(payload, { company: company?.id });
  const overdue = all.filter(VIEWS.vencidas.keep);
  const pending = pendingByCurrency(all);
  const late = pendingByCurrency(overdue);
  const matching = all.filter(VIEWS[view].keep);
  const list = view === "pagadas" ? matching.reverse().slice(0, MAX_PAID) : matching;
  const link = (change: { empresa?: number | null; ver?: View }) => {
    const query = new URLSearchParams();
    const id = change.empresa === undefined ? company?.id : change.empresa;
    if (id) query.set("empresa", String(id));
    const v = change.ver ?? view;
    if (v !== "pendientes") query.set("ver", v);
    const text = query.toString();
    return `/admin/finanzas/${side.path}${text ? `?${text}` : ""}`;
  };
  const amounts = (values: { currency: "DOP" | "USD"; amount: number }[]) => (values.length === 0 ? formatMoney(0) : values.map((v) => formatMoney(v.amount, v.currency)).join(" + "));

  return (
    <>
      <header className={shared.dashHead}>
        <div>
          <p className={shared.eyebrow}>Finanzas</p>
          <h1 className={shared.dashTitle}>{side.title}</h1>
        </div>
        {side.links}
      </header>
      <nav className={styles.tabs} aria-label="Empresa">
        {[{ id: null, name: "Todas" }, ...companies.filter((c) => c.active || c.id === company?.id)].map((c) => (
          <Link key={c.id ?? "todas"} href={link({ empresa: c.id })} aria-current={(company?.id ?? null) === c.id ? "true" : undefined}>
            {c.name}
          </Link>
        ))}
      </nav>
      <dl className={styles.figures}>
        <div>
          <dt>{side.pending}</dt>
          <dd>{amounts(pending)}</dd>
        </div>
        <div>
          <dt>De eso, ya vencido</dt>
          <dd data-negative={overdue.length > 0 || undefined}>{amounts(late)}</dd>
        </div>
      </dl>
      <section className={styles.month} aria-label={side.title}>
        <nav className={styles.monthNav} aria-label="Ver">
          {(Object.keys(VIEWS) as View[]).map((v) => (
            <Link key={v} href={link({ ver: v })} aria-current={v === view ? "true" : undefined}>
              {VIEWS[v].label} ({all.filter(VIEWS[v].keep).length})
            </Link>
          ))}
        </nav>
        {list.length === 0 ? <p className={shared.empty}>{view === "pendientes" ? side.empty : "No hay ninguna."}</p> : which === "cobrar" ? <ReceivableList list={list as Receivable[]} companies={company ? [] : companies} /> : <PayableList list={list as Payable[]} companies={company ? [] : companies} />}
        {matching.length > list.length ? (
          <p className={styles.muted}>
            Se muestran las últimas {MAX_PAID}. Las demás están en «{side.whole}».
          </p>
        ) : null}
      </section>
    </>
  );
}

export const ReceivableList = ({ list, companies }: { list: Receivable[]; companies: Named[] }) => <PendingList list={list.map((r) => ({ ...r, who: r.client }))} companies={companies} slug="facturas" />;
export const PayableList = ({ list, companies }: { list: Payable[]; companies: Named[] }) => <PendingList list={list.map((p) => ({ ...p, who: p.supplier }))} companies={companies} slug="cuentas-por-pagar" />;

function PendingList({ list, companies, slug }: { list: (Pending & { who: string })[]; companies: Named[]; slug: string }) {
  return (
    <ul className={styles.movements}>
      {list.map((r) => (
        <li key={r.id}>
          <Link href={`/admin/collections/${slug}/${r.id}`}>
            <span>
              <strong>
                {r.who} · {r.concept}
              </strong>
              <small>{[r.number, companies.find((c) => c.id === r.company)?.name, r.status === "pagada" ? null : dueText(r)].filter(Boolean).join(" · ")}</small>
            </span>
            <span className={styles.amount}>
              <span className={styles.owed}>
                {formatMoney(r.status === "pagada" ? r.total : r.left, r.currency)}
                {r.paid > 0 && r.left > 0 ? <small>de {formatMoney(r.total, r.currency)}</small> : null}
              </span>
              <InvoicePill status={r.status} />
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
