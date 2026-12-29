import Link from "next/link";
import type { AdminViewServerProps } from "payload";
import { daysBetween } from "../../finance/billing";
import { dayToDb, formatDay, today } from "../../finance/days";
import { formatMoney } from "../../finance/money";
import { pendingByCurrency, receivables, type Receivable } from "../../finance/queries";
import shared from "../admin.module.css";
import { InvoiceLinks } from "./InvoicesToolbar";
import { Screen } from "./Screen";
import { InvoicePill } from "./StatePill";
import styles from "./finance.module.css";

const VIEWS = {
  pendientes: { label: "Pendientes", empty: "Nadie debe nada.", keep: (r: Receivable) => r.left > 0 },
  vencidas: { label: "Vencidas", empty: "No hay ninguna vencida.", keep: (r: Receivable) => r.status === "vencida" },
  pagadas: { label: "Pagadas", empty: "Todavía no hay ninguna pagada.", keep: (r: Receivable) => r.status === "pagada" },
};
type View = keyof typeof VIEWS;
const MAX_PAID = 100;

export const dueText = ({ due, status }: Pick<Receivable, "due" | "status">) => {
  if (!due) return "Sin vencimiento";
  const days = daysBetween(due, today());
  if (status !== "vencida") return days === 0 ? "Vence hoy" : `Vence el ${formatDay(dayToDb(due))}`;
  return days === 1 ? "Venció ayer" : `Venció hace ${days} días`;
};

/** /admin/finanzas/por-cobrar?empresa=1&ver=vencidas */
export function ReceivablesView(props: AdminViewServerProps) {
  return <Screen props={props} need="manage" render={() => Receivables(props)} />;
}

async function Receivables({ initPageResult, searchParams }: AdminViewServerProps) {
  const { payload } = initPageResult.req;
  const companies = (await payload.find({ collection: "empresas", sort: "name", pagination: false, depth: 0, overrideAccess: true })).docs;
  const company = companies.find((c) => String(c.id) === searchParams?.empresa) ?? null;
  const view: View = typeof searchParams?.ver === "string" && searchParams.ver in VIEWS ? (searchParams.ver as View) : "pendientes";
  const all = await receivables(payload, { company: company?.id });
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
    return `/admin/finanzas/por-cobrar${text ? `?${text}` : ""}`;
  };
  const amounts = (values: { currency: "DOP" | "USD"; amount: number }[]) => (values.length === 0 ? formatMoney(0) : values.map((v) => formatMoney(v.amount, v.currency)).join(" + "));

  return (
    <>
      <header className={shared.dashHead}>
        <div>
          <p className={shared.eyebrow}>Finanzas</p>
          <h1 className={shared.dashTitle}>Por cobrar</h1>
        </div>
        <InvoiceLinks />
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
          <dt>Pendiente de cobro</dt>
          <dd>{amounts(pending)}</dd>
        </div>
        <div>
          <dt>De eso, ya vencido</dt>
          <dd data-negative={overdue.length > 0 || undefined}>{amounts(late)}</dd>
        </div>
      </dl>
      <section className={styles.month} aria-label="Facturas">
        <nav className={styles.monthNav} aria-label="Ver">
          {(Object.keys(VIEWS) as View[]).map((v) => (
            <Link key={v} href={link({ ver: v })} aria-current={v === view ? "true" : undefined}>
              {VIEWS[v].label} ({all.filter(VIEWS[v].keep).length})
            </Link>
          ))}
        </nav>
        {list.length === 0 ? <p className={shared.empty}>{VIEWS[view].empty}</p> : <ReceivableList list={list} companies={company ? [] : companies} />}
        {matching.length > list.length ? <p className={styles.muted}>Se muestran las últimas {MAX_PAID}. Las demás están en «Facturas internas».</p> : null}
      </section>
    </>
  );
}

export function ReceivableList({ list, companies }: { list: Receivable[]; companies: { id: number; name: string }[] }) {
  return (
    <ul className={styles.movements}>
      {list.map((r) => (
        <li key={r.id}>
          <Link href={`/admin/collections/facturas/${r.id}`}>
            <span>
              <strong>
                {r.client} · {r.concept}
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
