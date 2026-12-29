import Link from "next/link";
import type { AdminViewServerProps } from "payload";
import { financeStart } from "../../finance/days";
import { formatAmount, formatMoney } from "../../finance/money";
import { lastDay, neighbor, PERIODS, periodFrom, periodQuery, periodTitle, type Period, type PeriodKind } from "../../finance/period";
import { pendingByCurrency } from "../../finance/queries";
import { buildReport, reportFileName } from "../../finance/report";
import shared from "../admin.module.css";
import { ColumnChart } from "./ColumnChart";
import { Screen } from "./Screen";
import styles from "./finance.module.css";

const percent = (value: number | null) => (value === null ? "—" : `${value.toFixed(1)} %`);

/** /admin/finanzas/reportes?empresa=1&ver=semana&fecha=2027-01-15 */
export function ReportView(props: AdminViewServerProps) {
  return <Screen props={props} need="manage" render={() => ReportPage(props)} />;
}

async function ReportPage({ initPageResult, searchParams }: AdminViewServerProps) {
  const { payload } = initPageResult.req;
  const query = searchParams ?? {};
  const period = periodFrom(query);
  const companies = (await payload.find({ collection: "empresas", sort: "name", pagination: false, depth: 0, overrideAccess: true })).docs;
  const company = companies.find((c) => String(c.id) === query.empresa) ?? null;
  const r = await buildReport(payload, period, company?.id ?? null);

  const params = (p: Period, id: number | null = company?.id ?? null) => new URLSearchParams({ ...(id ? { empresa: String(id) } : {}), ...periodQuery(p) });
  const link = (p: Period, id?: number | null) => `/admin/finanzas/reportes?${params(p, id)}`;
  /** Al cambiar de día a mes, por ejemplo, se queda en la misma fecha. */
  const as = (kind: PeriodKind) => {
    const day = period.from < financeStart() ? financeStart() : period.from;
    return `/admin/finanzas/reportes?${new URLSearchParams({ ...(company ? { empresa: String(company.id) } : {}), ver: kind, ...(kind === "rango" ? { desde: day, hasta: period.to > lastDay() ? lastDay() : period.to } : { fecha: day }) })}`;
  };
  const file = (format: "pdf" | "excel") => `/api/finanzas/reporte?${params(period)}&formato=${format}`;
  const [previous, next] = [neighbor(period, -1), neighbor(period, 1)];
  const owed = pendingByCurrency(r.owed);
  const moved = r.totals.income !== 0 || r.totals.expense !== 0;

  return (
    <>
      <header className={shared.dashHead}>
        <div>
          <p className={shared.eyebrow}>Finanzas</p>
          <h1 className={shared.dashTitle}>Reportes</h1>
        </div>
        <nav className={styles.register} aria-label="Descargar">
          <a className={styles.primary} href={file("pdf")} target="_blank" rel="noopener noreferrer">
            Abrir en PDF
          </a>
          <a className={styles.secondary} href={file("excel")} download={reportFileName(r, "xlsx")}>
            Descargar en Excel
          </a>
          {company && period.kind === "mes" ? (
            <a className={styles.secondary} href={`/api/finanzas/contador?empresa=${company.id}&mes=${period.from.slice(0, 7)}`} download>
              Para el contador
            </a>
          ) : null}
        </nav>
      </header>

      <div className={styles.filters}>
        <nav className={styles.tabs} aria-label="Empresa">
          {[{ id: null, name: "Todas" }, ...companies.filter((c) => c.active || c.id === company?.id)].map((c) => (
            <Link key={c.id ?? "todas"} href={link(period, c.id)} aria-current={(company?.id ?? null) === c.id ? "true" : undefined}>
              {c.name}
            </Link>
          ))}
        </nav>
        <nav className={styles.monthNav} aria-label="Periodo">
          {(Object.keys(PERIODS) as PeriodKind[]).map((k) => (
            <Link key={k} href={as(k)} aria-current={k === period.kind ? "true" : undefined}>
              {PERIODS[k]}
            </Link>
          ))}
        </nav>
        {period.kind === "rango" ? (
          <form className={styles.range} action="/admin/finanzas/reportes">
            {company ? <input type="hidden" name="empresa" value={company.id} /> : null}
            <input type="hidden" name="ver" value="rango" />
            <label className={styles.field}>
              <span>Desde</span>
              <input key={period.from} type="date" name="desde" required defaultValue={period.from} min={financeStart()} max={lastDay()} />
            </label>
            <label className={styles.field}>
              <span>Hasta</span>
              <input key={period.to} type="date" name="hasta" required defaultValue={period.to} min={financeStart()} max={lastDay()} />
            </label>
            <button type="submit" className={styles.secondary}>
              Ver
            </button>
          </form>
        ) : null}
      </div>

      <section className={styles.month} aria-labelledby="periodo">
        <header className={styles.monthHead}>
          <h2 id="periodo" className={shared.panelTitle}>
            {r.title}
          </h2>
          <span className={styles.monthNav}>
            {previous ? <Link href={link(previous)}>← {periodTitle(previous)}</Link> : null}
            {next ? <Link href={link(next)}>{periodTitle(next)} →</Link> : null}
          </span>
        </header>
        <dl className={styles.figures}>
          <div>
            <dt>Ingresos cobrados</dt>
            <dd>{formatMoney(r.totals.income)}</dd>
          </div>
          <div>
            <dt>Gastos</dt>
            <dd>{formatMoney(r.totals.expense)}</dd>
          </div>
          <div>
            <dt>Resultado</dt>
            <dd data-negative={r.totals.result < 0 || undefined}>{formatMoney(r.totals.result)}</dd>
          </div>
          <div>
            <dt>Margen</dt>
            <dd>{percent(r.totals.margin)}</dd>
          </div>
        </dl>
        <p className={styles.muted}>
          El margen es la parte de lo cobrado que queda después de los gastos. Aparte, los propietarios aportaron {formatMoney(r.totals.contributed)} y retiraron {formatMoney(r.totals.withdrawn)}.
          {r.inDollars ? " Los dólares se suman en pesos, a la tasa del día de cada movimiento." : ""}
        </p>
        {r.unapproved.count > 0 || r.withoutReceipt > 0 ? (
          <p className={styles.notice}>
            {[
              r.unapproved.count > 0 ? `${r.unapproved.count === 1 ? "1 gasto espera" : `${r.unapproved.count} gastos esperan`} aprobación (${formatMoney(r.unapproved.amount)}). Ya cuentan en estos totales.` : null,
              r.withoutReceipt > 0 ? (r.withoutReceipt === 1 ? "A 1 gasto le falta el recibo." : `A ${r.withoutReceipt} gastos les falta el recibo.`) : null,
            ]
              .filter(Boolean)
              .join(" ")}
          </p>
        ) : null}
      </section>

      {moved && r.series.length > 1 ? <ColumnChart data={r.series} /> : null}
      {!moved ? <p className={shared.empty}>No hay ingresos ni gastos en este periodo.</p> : null}

      {!company ? (
        <Table title="Por empresa" columns={["Empresa", "Ingresos", "Gastos", "Resultado", "Margen"]} rows={r.companies.map((c) => ({ key: c.id, name: c.name, values: [formatAmount(c.income), formatAmount(c.expense), formatAmount(c.result), percent(c.margin)] }))} />
      ) : null}

      <div className={shared.columns}>
        <Bars title="Gastos por categoría" list={r.expenses} />
        <Bars title="Ingresos por categoría" list={r.incomes} />
      </div>

      {r.projects.length > 0 ? (
        <Table
          title="Proyectos, en este periodo"
          columns={["Proyecto", "Ingresos", "Gastos", "Resultado", "Margen"]}
          rows={r.projects.map((p) => ({ key: p.id, name: p.name, note: company ? undefined : p.company, href: `/admin/finanzas/proyecto?id=${p.id}`, values: [formatAmount(p.income), formatAmount(p.expense), formatAmount(p.result), percent(p.margin)] }))}
        />
      ) : null}
      {r.accounts.length > 0 ? (
        <Table
          title={company ? `La parte de ${company.name} en cada cuenta` : "Cuentas"}
          columns={["Cuenta", "Al empezar", "Entró", "Salió", "Al terminar"]}
          rows={r.accounts.map((a) => ({ key: a.id, name: a.name, note: a.currency === "USD" ? "En dólares" : undefined, href: `/admin/collections/movimientos?where[account][equals]=${a.id}`, values: [formatAmount(a.opening), formatAmount(a.entered), formatAmount(a.left), formatAmount(a.closing)] }))}
        />
      ) : null}

      <div className={shared.columns}>
        <section className={shared.panel} aria-labelledby="cobrar">
          <h2 id="cobrar" className={shared.panelTitle}>
            Por cobrar{r.open ? "" : " al terminar"}
          </h2>
          <p className={r.owed.length > 0 ? styles.reportTotal : shared.empty}>{r.owed.length > 0 ? owed.map((x) => formatMoney(x.amount, x.currency)).join(" + ") : "Nada pendiente."}</p>
          {r.owed.length > 0 ? (
            <p className={styles.muted}>
              {r.owed.length === 1 ? "1 factura pendiente" : `${r.owed.length} facturas pendientes`}
              {r.owed.some((f) => f.status === "vencida") ? `, ${r.owed.filter((f) => f.status === "vencida").length} con la fecha vencida` : ""}.
            </p>
          ) : null}
          <Link className={shared.gapAll} href={`/admin/finanzas/por-cobrar${company ? `?empresa=${company.id}` : ""}`}>
            Ver por cobrar →
          </Link>
        </section>
        <section className={shared.panel} aria-labelledby="pagar">
          <h2 id="pagar" className={shared.panelTitle}>
            Por pagar{r.open ? "" : " al terminar"}
          </h2>
          <p className={r.owing.length > 0 ? styles.reportTotal : shared.empty}>{r.owing.length > 0 ? pendingByCurrency(r.owing).map((x) => formatMoney(x.amount, x.currency)).join(" + ") : "Nada pendiente."}</p>
          {r.owing.length > 0 ? (
            <p className={styles.muted}>
              {r.owing.length === 1 ? "1 cuenta pendiente" : `${r.owing.length} cuentas pendientes`}
              {r.owing.some((p) => p.status === "vencida") ? `, ${r.owing.filter((p) => p.status === "vencida").length} con la fecha vencida` : ""}. No están en los gastos de este periodo hasta que se paguen.
            </p>
          ) : null}
          <Link className={shared.gapAll} href={`/admin/finanzas/por-pagar${company ? `?empresa=${company.id}` : ""}`}>
            Ver por pagar →
          </Link>
        </section>
        <section className={shared.panel} aria-labelledby="deudas">
          <h2 id="deudas" className={shared.panelTitle}>
            Entre empresas{r.open ? "" : " al terminar"}
          </h2>
          {r.debts.length === 0 ? (
            <p className={shared.empty}>Ninguna le debe a otra.</p>
          ) : (
            <ul className={styles.debts}>
              {r.debts.map((d) => (
                <li key={`${d.debtor}-${d.creditor}`}>
                  <span>
                    {d.debtor} le debe a {d.creditor}
                  </span>
                  <strong>{formatMoney(d.amount)}</strong>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}

type Row = { key: number; name: string; note?: string; href?: string; values: string[] };
function Table({ title, columns, rows }: { title: string; columns: string[]; rows: Row[] }) {
  return (
    <section className={shared.panel}>
      <h2 className={shared.panelTitle}>{title}</h2>
      <table className={styles.ledger}>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c} scope="col">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <th scope="row">
                {r.href ? <Link href={r.href}>{r.name}</Link> : r.name}
                {r.note ? <small>{r.note}</small> : null}
              </th>
              {r.values.map((v, i) => (
                <td key={columns[i + 1]} data-label={columns[i + 1]} data-negative={v.startsWith("-") || undefined}>
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

function Bars({ title, list }: { title: string; list: { id: number; name: string; total: number }[] }) {
  const top = list[0]?.total ?? 0;
  return (
    <section className={shared.panel}>
      <h2 className={shared.panelTitle}>{title}</h2>
      {list.length === 0 ? (
        <p className={shared.empty}>Nada en este periodo.</p>
      ) : (
        <ul className={styles.bars}>
          {list.map((c) => (
            <li key={c.id}>
              <span>{c.name}</span>
              <strong>{formatMoney(c.total)}</strong>
              <span className={styles.bar} aria-hidden="true">
                <span style={{ width: `${Math.max(1, (c.total / top) * 100)}%` }} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
