import Link from "next/link";
import type { AdminViewServerProps } from "payload";
import { dayToDb, financeStart, formatDay, formatMonth, isMonth, shiftMonth } from "../../finance/days";
import { KINDS } from "../../finance/ledger";
import { formatMoney } from "../../finance/money";
import { lastDay, monthDays } from "../../finance/period";
import { accountLines } from "../../finance/reconcile";
import shared from "../admin.module.css";
import { ReconcileList } from "./ReconcileList";
import { Screen } from "./Screen";
import styles from "./finance.module.css";

/** /admin/finanzas/conciliar?cuenta=1&mes=2027-01 */
export function ReconcileView(props: AdminViewServerProps) {
  return <Screen props={props} need="manage" render={() => ReconcilePage(props)} />;
}

async function ReconcilePage({ initPageResult, searchParams }: AdminViewServerProps) {
  const { payload } = initPageResult.req;
  const accounts = (await payload.find({ collection: "cuentas", sort: "name", pagination: false, depth: 0, overrideAccess: true })).docs;
  const account = accounts.find((a) => String(a.id) === searchParams?.cuenta) ?? accounts.find((a) => a.active) ?? accounts[0];
  const [first, current] = [financeStart().slice(0, 7), lastDay().slice(0, 7)];
  const asked = searchParams?.mes;
  const month = isMonth(asked) && asked >= first && asked <= current ? asked : current;
  const link = (id: number, m: string) => `/admin/finanzas/conciliar?cuenta=${id}&mes=${m}`;
  const lines = account ? await accountLines(payload, account.id, monthDays(month)) : [];
  const sum = (sign: 1 | -1) => lines.filter((l) => l.native * sign > 0).reduce((t, l) => t + Math.abs(l.native), 0);

  return (
    <>
      <header className={shared.dashHead}>
        <div>
          <p className={shared.eyebrow}>Finanzas</p>
          <h1 className={shared.dashTitle}>Conciliar con el banco</h1>
          <p className={shared.dashLead}>Abre el estado de cuenta y marca aquí cada movimiento que encuentres. Lo que quede sin marcar hay que revisarlo.</p>
        </div>
      </header>
      {!account ? (
        <p className={shared.empty}>
          Primero <Link href="/admin/collections/cuentas/create">agrega una cuenta</Link>.
        </p>
      ) : (
        <>
          <nav className={styles.tabs} aria-label="Cuenta">
            {accounts
              .filter((a) => a.active || a.id === account.id)
              .map((a) => (
                <Link key={a.id} href={link(a.id, month)} aria-current={a.id === account.id ? "true" : undefined}>
                  {a.name}
                </Link>
              ))}
          </nav>
          <section className={styles.month} aria-labelledby="mes">
            <header className={styles.monthHead}>
              <h2 id="mes" className={shared.panelTitle}>
                {formatMonth(month)}
              </h2>
              <span className={styles.monthNav}>
                {month > first ? <Link href={link(account.id, shiftMonth(month, -1))}>← {formatMonth(shiftMonth(month, -1))}</Link> : null}
                {month < current ? <Link href={link(account.id, shiftMonth(month, 1))}>{formatMonth(shiftMonth(month, 1))} →</Link> : null}
              </span>
            </header>
            {lines.length === 0 ? (
              <p className={shared.empty}>No hay movimientos de esta cuenta en ese mes.</p>
            ) : (
              <>
                <dl className={styles.figures}>
                  <div>
                    <dt>Entró</dt>
                    <dd>{formatMoney(sum(1), account.currency)}</dd>
                  </div>
                  <div>
                    <dt>Salió</dt>
                    <dd>{formatMoney(sum(-1), account.currency)}</dd>
                  </div>
                </dl>
                <ReconcileList
                  key={`${account.id}-${month}`}
                  account={account.id}
                  currency={account.currency}
                  lines={lines.map((l) => ({
                    key: `${l.movement}${l.reversal ? "R" : ""}`,
                    movement: l.movement,
                    title: l.concept,
                    detail: [formatDay(dayToDb(l.day)), KINDS[l.kind].label, l.who, l.reference && `Ref. ${l.reference}`, l.checkedBy && `Lo marcó ${l.checkedBy}`].filter(Boolean).join(" · "),
                    native: l.native,
                    checkedBy: l.checkedBy,
                  }))}
                />
              </>
            )}
            <p className={styles.muted}>¿Está en el banco y aquí no? Regístralo como gasto, ingreso u otro movimiento. Los movimientos personales no se registran.</p>
          </section>
        </>
      )}
    </>
  );
}
