import Link from "next/link";
import type { AdminViewServerProps } from "payload";
import { hasEnded, lastClosed, nextToClose } from "../../finance/closing";
import { formatMonth } from "../../finance/days";
import { idOf } from "../../finance/input";
import { formatAmount, formatMoney } from "../../finance/money";
import { monthDays } from "../../finance/period";
import { accountLines } from "../../finance/reconcile";
import { buildReport } from "../../finance/report";
import { isDirection } from "../../roles";
import shared from "../admin.module.css";
import { formatDateTime } from "../dates";
import { CloseButton, ReopenButton } from "./CloseActions";
import { Screen } from "./Screen";
import styles from "./finance.module.css";

/** /admin/finanzas/cierre?empresa=1 */
export function CloseView(props: AdminViewServerProps) {
  return <Screen props={props} need="manage" render={() => ClosePage(props)} />;
}

async function ClosePage({ initPageResult, searchParams }: AdminViewServerProps) {
  const { payload, user } = initPageResult.req;
  const all = { pagination: false, overrideAccess: true } as const;
  const companies = (await payload.find({ collection: "empresas", sort: "name", depth: 0, ...all })).docs;
  const company = companies.find((c) => String(c.id) === searchParams?.empresa) ?? companies.find((c) => c.active) ?? companies[0];
  const [last, history] = await Promise.all([lastClosed(payload, company.id), payload.find({ collection: "cierres", where: { company: { equals: company.id } }, sort: ["-month", "-id"], depth: 1, ...all }).then((r) => r.docs)]);
  const month = nextToClose(last);
  const title = formatMonth(month);
  const ended = hasEnded(month);
  const days = monthDays(month);
  const report = ended ? await buildReport(payload, { kind: "mes", ...days }, company.id) : null;
  // Los movimientos de esta empresa que nadie ha encontrado todavía en el banco
  const accounts = report ? await Promise.all(report.accounts.map(async (a) => ({ ...a, lines: await accountLines(payload, a.id, days) }))) : [];
  const own = new Set(report?.lines.cash.map((e) => e.movement));
  const unchecked = accounts.map((a) => ({ id: a.id, name: a.name, count: a.lines.filter((l) => own.has(l.movement) && !l.checkedBy).length })).filter((a) => a.count > 0);
  const files = (m: string) => `/api/finanzas/contador?empresa=${company.id}&mes=${m}`;
  const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

  return (
    <>
      <header className={shared.dashHead}>
        <div>
          <p className={shared.eyebrow}>Finanzas</p>
          <h1 className={shared.dashTitle}>Cierre de mes</h1>
          <p className={shared.dashLead}>Al cerrar un mes, sus movimientos ya no cambian y su reporte queda guardado en PDF.</p>
        </div>
      </header>
      <nav className={styles.tabs} aria-label="Empresa">
        {companies
          .filter((c) => c.active || c.id === company.id)
          .map((c) => (
            <Link key={c.id} href={`/admin/finanzas/cierre?empresa=${c.id}`} aria-current={c.id === company.id ? "true" : undefined}>
              {c.name}
            </Link>
          ))}
      </nav>

      <section className={shared.panel} aria-labelledby="siguiente">
        <h2 id="siguiente" className={shared.panelTitle}>
          Por cerrar: {title}
        </h2>
        {!report ? (
          <p className={shared.empty}>Se podrá cerrar cuando termine el mes.</p>
        ) : (
          <>
            <dl className={styles.figures}>
              {(
                [
                  ["Ingresos cobrados", report.totals.income],
                  ["Gastos", report.totals.expense],
                  ["Resultado", report.totals.result],
                ] as const
              ).map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd data-negative={value < 0 || undefined}>{formatMoney(value)}</dd>
                </div>
              ))}
            </dl>
            <ul className={styles.checks}>
              <li data-ok={report.unapproved.count === 0 || undefined}>
                {report.unapproved.count === 0 ? "Todos los gastos están aprobados." : <Link href="/admin/finanzas">{count(report.unapproved.count, "gasto por aprobar", "gastos por aprobar")}</Link>}
              </li>
              <li data-ok={report.withoutReceipt === 0 || undefined}>
                {report.withoutReceipt === 0 ? "Todos los gastos tienen recibo." : `${count(report.withoutReceipt, "gasto sin recibo", "gastos sin recibo")}. Se puede cerrar y agregarlos después.`}
              </li>
              {unchecked.length === 0 ? <li data-ok>Todo está conciliado con el banco.</li> : null}
              {unchecked.map((a) => (
                <li key={a.id}>
                  <Link href={`/admin/finanzas/conciliar?cuenta=${a.id}&mes=${month}`}>
                    {a.name}: {count(a.count, "movimiento sin conciliar", "movimientos sin conciliar")}
                  </Link>
                </li>
              ))}
            </ul>
            <p className={styles.links}>
              <Link href={`/admin/finanzas/reportes?empresa=${company.id}&ver=mes&fecha=${days.from}`}>Revisar el reporte →</Link>
            </p>
            {isDirection(user) ? <CloseButton key={month} company={company.id} month={month} title={title} /> : <p className={styles.muted}>Lo cierra un propietario.</p>}
          </>
        )}
      </section>

      <section className={shared.panel} aria-labelledby="cerrados">
        <h2 id="cerrados" className={shared.panelTitle}>
          Meses cerrados
        </h2>
        {history.length === 0 ? (
          <p className={shared.empty}>Todavía no hay ninguno.</p>
        ) : (
          <table className={styles.ledger}>
            <thead>
              <tr>
                {["Mes", "Ingresos", "Gastos", "Resultado", "Archivos"].map((c) => (
                  <th key={c} scope="col">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {history.map((c) => (
                <tr key={c.id}>
                  <th scope="row">
                    <span className={styles.capital}>{formatMonth(c.month)}</span>
                    <small>{c.state === "cerrado" ? `Cerró ${c.closedByName}, ${formatDateTime(c.closedAt)}` : `Lo reabrió ${c.reopenedByName}: ${c.reopenReason}`}</small>
                  </th>
                  <td data-label="Ingresos">{formatAmount(c.income)}</td>
                  <td data-label="Gastos">{formatAmount(c.expense)}</td>
                  <td data-label="Resultado" data-negative={c.result < 0 || undefined}>
                    {formatAmount(c.result)}
                  </td>
                  <td data-label="Archivos">
                    <span className={styles.files}>
                      <a href={(typeof c.pdf === "object" && c.pdf.url) || "#"} target="_blank" rel="noopener noreferrer">
                        PDF
                      </a>
                      {c.state === "cerrado" ? (
                        <a href={files(c.month)} download>
                          Para el contador
                        </a>
                      ) : null}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {isDirection(user) && last
          ? history.filter((c) => c.state === "cerrado" && c.month === last && idOf(c.company) === company.id).map((c) => <ReopenButton key={c.id} id={c.id} title={formatMonth(c.month)} />)
          : null}
      </section>
    </>
  );
}
