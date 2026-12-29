import Link from "next/link";
import type { AdminViewServerProps, Where } from "payload";
import type { Movimiento } from "@/payload-types";
import { dayToDb, financeStart, formatDay, formatMonth, isMonth, shiftMonth, today } from "../../finance/days";
import { KINDS } from "../../finance/ledger";
import { formatMoney } from "../../finance/money";
import { monthDays } from "../../finance/period";
import { accountBalances, byCategory as categoryTotals, companyDebts, payables, pendingByCurrency, receivables, totals } from "../../finance/queries";
import { notices } from "../../finance/projects";
import { isDirection } from "../../roles";
import shared from "../admin.module.css";
import { scopeQuery } from "../nav/menu";
import { ApproveButton } from "./ApproveButton";
import { CompanyTabs, financeEyebrow } from "./CompanyTabs";
import { RegisterLinks } from "./RegisterLinks";
import { Screen } from "./Screen";
import { StatePill } from "./StatePill";
import styles from "./finance.module.css";

const LIST = "/admin/collections/movimientos";
const nameOf = (value: unknown) => (value && typeof value === "object" && "name" in value ? String(value.name) : "");

/** La cuenta del movimiento, con la empresa dueña del gasto o ingreso. */
const about = (m: Movimiento) => {
  const owners = [...new Set((m.splits ?? []).map((s) => nameOf(s.company)))];
  return `${formatDay(m.date)} · ${owners.length > 1 ? `${owners.length} empresas` : (owners[0] ?? nameOf(m.company))}`;
};
/** Con su signo cuando el dinero entra o sale; sin signo cuando solo cambia de sitio. */
const signed = (m: Movimiento) => {
  const out = m.kind === "gasto" || m.kind === "retiro";
  const inside = m.kind === "ingreso" || m.kind === "aporte";
  return `${inside ? "+ " : out ? "− " : ""}${formatMoney(m.amount, m.currency)}`;
};

export function FinanceHome(props: AdminViewServerProps) {
  return <Screen props={props} need="manage" render={() => Home(props)} />;
}

async function Home({ initPageResult, searchParams }: AdminViewServerProps) {
  const { payload, user } = initPageResult.req;
  const thisMonth = today().slice(0, 7);
  const firstMonth = financeStart().slice(0, 7);
  const lastMonth = thisMonth < firstMonth ? firstMonth : thisMonth;
  const month = isMonth(searchParams?.mes) && searchParams.mes >= firstMonth && searchParams.mes <= lastMonth ? searchParams.mes : lastMonth;

  const companies = (await payload.find({ collection: "empresas", sort: "name", pagination: false, depth: 0, overrideAccess: true })).docs;
  const company = companies.find((c) => String(c.id) === searchParams?.empresa) ?? null;
  const companyName = (id: number) => companies.find((c) => c.id === id)?.name ?? "";
  const range = monthDays(month);
  const ofCompany: Where[] = company ? [{ or: [{ company: { equals: company.id } }, { toCompany: { equals: company.id } }, { "splits.company": { equals: company.id } }] }] : [];

  const [accounts, categories, balances, period, byCategory, debts, pending, recent, withoutReceipt, owed, owing, alerts] = await Promise.all([
    payload.find({ collection: "cuentas", sort: "name", pagination: false, depth: 0, overrideAccess: true }).then((r) => r.docs),
    payload.find({ collection: "categorias-finanzas", pagination: false, depth: 0, overrideAccess: true }).then((r) => r.docs),
    accountBalances(payload, company?.id),
    totals(payload, { company: company?.id, ...range }),
    categoryTotals(payload, "gasto", { company: company?.id, ...range }),
    companyDebts(payload, company?.id),
    payload.find({ collection: "movimientos", where: { and: [{ state: { equals: "por-aprobar" } }, ...ofCompany] }, sort: "date", limit: 5, depth: 1, overrideAccess: true }),
    payload.find({
      collection: "movimientos",
      where: { and: [{ state: { not_equals: "anulado" } }, { date: { greater_than_equal: dayToDb(range.from) } }, { date: { less_than_equal: dayToDb(range.to) } }, ...ofCompany] },
      sort: ["-date", "-id"],
      limit: 8,
      depth: 1,
      overrideAccess: true,
    }),
    payload.count({ collection: "movimientos", where: { and: [{ kind: { equals: "gasto" } }, { hasDocument: { equals: false } }, { state: { not_equals: "anulado" } }, ...ofCompany] }, overrideAccess: true }),
    receivables(payload, { company: company?.id }).then((list) => list.filter((r) => r.left > 0)),
    payables(payload, { company: company?.id }).then((list) => list.filter((p) => p.left > 0)),
    notices(payload, company?.id ?? null),
  ]);

  const shown = accounts.filter((a) => a.active || balances.some((b) => b.account === a.id && b.native !== 0));
  const available = balances.reduce((sum, b) => sum + b.base, 0);
  const inDollars = accounts.some((a) => a.currency === "USD");
  const link = (change: { empresa?: number | null; mes?: string }) => {
    const query = new URLSearchParams();
    const id = change.empresa === undefined ? company?.id : change.empresa;
    if (id) query.set("empresa", String(id));
    const m = change.mes ?? month;
    if (m !== lastMonth) query.set("mes", m);
    const text = query.toString();
    return `/admin/finanzas${text ? `?${text}` : ""}`;
  };
  // Las listas y pantallas a las que se va desde aquí siguen en la misma empresa
  const listOf = (filter?: string) => `${LIST}?${[company ? scopeQuery("movimientos", company.id) : "", filter].filter(Boolean).join("&")}`;
  const screen = (path: string) => `/admin/finanzas/${path}${company ? `?empresa=${company.id}` : ""}`;
  const amounts = (list: { currency: "DOP" | "USD"; left: number }[]) => (list.length === 0 ? formatMoney(0) : pendingByCurrency(list).map((x) => formatMoney(x.amount, x.currency)).join(" + "));
  const previous = shiftMonth(month, -1);
  const next = shiftMonth(month, 1);
  const top = byCategory[0]?.total ?? 0;

  return (
    <>
      <header className={shared.dashHead}>
        <div>
          <p className={shared.eyebrow}>{financeEyebrow(company)}</p>
          <h1 className={shared.dashTitle}>Resumen</h1>
        </div>
        <RegisterLinks />
      </header>

      <CompanyTabs companies={companies} current={company?.id ?? null} href={(id) => link({ empresa: id })} />

      {shown.length === 0 ? (
        <p className={styles.notice}>
          Para empezar a registrar hace falta al menos una cuenta. <Link href="/admin/collections/cuentas/create">Agregar la primera cuenta</Link>
        </p>
      ) : null}

      <section className={styles.balance} aria-labelledby="balance">
        <div>
          <h2 id="balance" className={styles.label}>
            Balance desde el {formatDay(`${financeStart()}T12:00:00.000Z`)}
          </h2>
          <p className={styles.hero}>{formatMoney(available)}</p>
          <p className={styles.muted}>
            Sale de los movimientos registrados aquí: no es el saldo del banco.
            {inDollars ? " Los dólares van a la tasa del día de cada movimiento." : ""}
          </p>
        </div>
        <ul className={styles.accounts}>
          {shown.map((a) => {
            const value = balances.find((b) => b.account === a.id)?.native ?? 0;
            return (
              <li key={a.id}>
                <Link href={`${LIST}?where[account][equals]=${a.id}`}>
                  <span>{a.name}</span>
                  <strong data-negative={value < 0 || undefined}>{formatMoney(value, a.currency)}</strong>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      <section className={styles.month} aria-labelledby="mes">
        <header className={styles.monthHead}>
          <h2 id="mes" className={shared.panelTitle}>
            {formatMonth(month)}
          </h2>
          <span className={styles.monthNav}>
            {previous >= firstMonth ? <Link href={link({ mes: previous })}>← {formatMonth(previous)}</Link> : null}
            {next <= lastMonth ? <Link href={link({ mes: next })}>{formatMonth(next)} →</Link> : null}
          </span>
        </header>
        <dl className={styles.figures}>
          <div>
            <dt>Ingresos cobrados</dt>
            <dd>{formatMoney(period.income)}</dd>
          </div>
          <div>
            <dt>Gastos</dt>
            <dd>{formatMoney(period.expense)}</dd>
          </div>
          <div>
            <dt>Resultado</dt>
            <dd data-negative={period.result < 0 || undefined}>{formatMoney(period.result)}</dd>
          </div>
        </dl>
        <p className={styles.muted}>
          El resultado es lo cobrado menos lo gastado. Los aportes y retiros de los propietarios van aparte: {formatMoney(period.contributed)} aportados y {formatMoney(period.withdrawn)} retirados este mes.
        </p>
        <p className={styles.links}>
          <Link className={shared.gapAll} href={`/admin/finanzas/reportes?${new URLSearchParams({ ...(company ? { empresa: String(company.id) } : {}), ver: "mes", fecha: `${month}-01` })}`}>
            Ver el reporte completo del mes →
          </Link>
        </p>
      </section>

      {alerts.length + pending.totalDocs + withoutReceipt.totalDocs > 0 ? (
        <section aria-labelledby="atender">
          <h2 id="atender" className={shared.panelTitle}>
            Por atender
          </h2>
          <ul className={styles.movements}>
            {alerts.map((a) => (
              <li key={a.key}>
                <Link href={a.href}>
                  <span>
                    <strong>{a.text}</strong>
                  </span>
                  <span className={shared.pill} data-tone={a.tone}>
                    {a.tone === "out" ? "Atender" : "Pronto"}
                  </span>
                </Link>
              </li>
            ))}
            {pending.docs.map((m) => (
              <li key={m.id}>
                <Link href={`${LIST}/${m.id}`}>
                  <span>
                    <strong>{m.concept}</strong>
                    <small>
                      Gasto por aprobar · {about(m)} · {m.registeredByName}
                    </small>
                  </span>
                  <span className={styles.amount}>{formatMoney(m.amount, m.currency)}</span>
                </Link>
                {isDirection(user) ? <ApproveButton id={m.id} concept={m.concept} /> : null}
              </li>
            ))}
          </ul>
          <p className={styles.links}>
            {pending.totalDocs > pending.docs.length ? (
              <Link className={shared.gapAll} href={listOf("where[state][equals]=por-aprobar")}>
                Ver los {pending.totalDocs} por aprobar →
              </Link>
            ) : null}
            {withoutReceipt.totalDocs > 0 ? (
              <Link className={shared.gapAll} href={listOf("where[kind][equals]=gasto&where[hasDocument][equals]=false")}>
                {withoutReceipt.totalDocs === 1 ? "1 gasto sin recibo →" : `${withoutReceipt.totalDocs} gastos sin recibo →`}
              </Link>
            ) : null}
          </p>
        </section>
      ) : null}

      <nav className={styles.duo} aria-label="Pendiente">
        <Link href={screen("por-cobrar")}>
          <span>Por cobrar</span>
          <strong>{amounts(owed)}</strong>
          <small>{owed.length === 0 ? "Nadie debe nada" : owed.length === 1 ? "1 factura" : `${owed.length} facturas`}</small>
        </Link>
        <Link href={screen("por-pagar")}>
          <span>Por pagar</span>
          <strong>{amounts(owing)}</strong>
          <small>{owing.length === 0 ? "No se debe nada" : owing.length === 1 ? "1 cuenta" : `${owing.length} cuentas`}</small>
        </Link>
      </nav>

      <section aria-labelledby="ultimos">
        <h2 id="ultimos" className={shared.panelTitle}>
          Movimientos del mes
        </h2>
        {recent.docs.length === 0 ? (
          <p className={shared.empty}>Todavía no hay ninguno.</p>
        ) : (
          <ul className={styles.movements}>
            {recent.docs.map((m) => (
              <li key={m.id}>
                <Link href={`${LIST}/${m.id}`}>
                  <span>
                    <strong>{m.concept}</strong>
                    <small>
                      {KINDS[m.kind].label} · {about(m)}
                    </small>
                  </span>
                  <span className={styles.amount}>
                    {signed(m)}
                    {m.state === "por-aprobar" ? <StatePill state={m.state} /> : null}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <p className={styles.links}>
          <Link className={shared.gapAll} href={listOf()}>
            Ver todos los movimientos →
          </Link>
          <Link className={shared.gapAll} href="/admin/finanzas/buscar">
            Buscar →
          </Link>
        </p>
      </section>

      {byCategory.length > 0 ? (
        <details className={shared.fold}>
          <summary>En qué se gastó este mes</summary>
          <ul className={styles.bars}>
            {byCategory.map((c) => (
              <li key={c.category}>
                <span>{categories.find((x) => x.id === c.category)?.name}</span>
                <strong>{formatMoney(c.total)}</strong>
                <span className={styles.bar} aria-hidden="true">
                  <span style={{ width: `${Math.max(1, (c.total / top) * 100)}%` }} />
                </span>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {debts.length > 0 ? (
        <details className={shared.fold}>
          <summary>Lo que una empresa le debe a otra</summary>
          <ul className={styles.debts}>
            {debts.map((d) => (
              <li key={`${d.debtor}-${d.creditor}`}>
                <span>
                  {companyName(d.debtor)} le debe a {companyName(d.creditor)}
                </span>
                <strong>{formatMoney(d.amount)}</strong>
              </li>
            ))}
          </ul>
          <Link className={shared.gapAll} href="/admin/finanzas/registrar?tipo=entre-empresas">
            Registrar un pago entre empresas →
          </Link>
        </details>
      ) : null}
    </>
  );
}
