import Link from "next/link";
import type { AdminViewServerProps } from "payload";
import { formatDay } from "../../finance/days";
import { KINDS } from "../../finance/ledger";
import { formatMoney } from "../../finance/money";
import { projectFinances } from "../../finance/projects";
import { byCategory, pendingByCurrency } from "../../finance/queries";
import shared from "../admin.module.css";
import { BudgetBar, percent } from "./ProjectsView";
import { PayableList, ReceivableList } from "./ReceivablesView";
import { Screen } from "./Screen";
import styles from "./finance.module.css";

const LIMIT = 20;
const STATUS = { "en-curso": "En curso", "en-pausa": "En pausa", terminado: "Terminado", cancelado: "Cancelado" };

/** /admin/finanzas/proyecto?id=3: cuánto entró, cuánto cuesta y qué queda. */
export function ProjectView(props: AdminViewServerProps) {
  return <Screen props={props} need="manage" render={() => ProjectPage(props)} />;
}

async function ProjectPage({ initPageResult, searchParams }: AdminViewServerProps) {
  const { payload } = initPageResult.req;
  const id = Number(searchParams?.id) || 0;
  const [p] = id > 0 ? await projectFinances(payload, { id }) : [];
  if (!p)
    return (
      <header className={shared.dashHead}>
        <div>
          <p className={shared.eyebrow}>Finanzas</p>
          <h1 className={shared.dashTitle}>No se encontró el proyecto</h1>
        </div>
        <div className={shared.headLinks}>
          <Link className={shared.siteLink} href="/admin/finanzas/proyectos">
            Ver los proyectos
          </Link>
        </div>
      </header>
    );
  const find = { depth: 0, overrideAccess: true } as const;
  const [company, categories, costs, movements] = await Promise.all([
    payload.findByID({ collection: "empresas", id: p.company, ...find }),
    payload.find({ collection: "categorias-finanzas", pagination: false, ...find }).then((r) => r.docs),
    byCategory(payload, "gasto", { project: p.id }),
    payload.find({ collection: "movimientos", where: { and: [{ "splits.project": { equals: p.id } }, { state: { not_equals: "anulado" } }] }, sort: ["-date", "-id"], limit: LIMIT, ...find }),
  ]);
  const top = costs[0]?.total ?? 0;
  const unpaid = p.payables.filter((x) => x.left > 0);
  const toCollect = p.receivables.filter((x) => x.left > 0);
  const amounts = (list: { currency: "DOP" | "USD"; left: number }[]) => pendingByCurrency(list).map((x) => formatMoney(x.amount, x.currency)).join(" + ");
  const rest = p.budget === null ? null : p.budget - p.cost;

  return (
    <>
      <header className={shared.dashHead}>
        <div>
          <p className={shared.eyebrow}>
            {company.name} · {STATUS[p.status]}
          </p>
          <h1 className={shared.dashTitle}>{p.name}</h1>
        </div>
        <nav className={styles.register} aria-label="Registrar">
          <Link className={styles.primary} href={`/admin/finanzas/cuenta-por-pagar?proyecto=${p.id}`}>
            Nueva cuenta por pagar
          </Link>
          <Link className={styles.secondary} href={`/admin/collections/proyectos-clientes/${p.id}`}>
            Precio y presupuesto
          </Link>
        </nav>
      </header>

      <section className={styles.month} aria-label="Hasta hoy">
        <dl className={styles.figures}>
          <div>
            <dt>Cobrado</dt>
            <dd>{formatMoney(p.income)}</dd>
          </div>
          <div>
            <dt>Costo</dt>
            <dd>{formatMoney(p.cost)}</dd>
          </div>
          <div>
            <dt>Resultado hasta hoy</dt>
            <dd data-negative={p.result < 0 || undefined}>{formatMoney(p.result)}</dd>
          </div>
          <div>
            <dt>Margen hasta hoy</dt>
            <dd>{percent(p.margin)}</dd>
          </div>
        </dl>
        <p className={styles.muted}>
          El costo suma {formatMoney(p.paid)} ya pagados y {formatMoney(p.owed)} que se deben a proveedores. Los dólares van en pesos, a la tasa de cada registro.
        </p>
      </section>

      <div className={shared.columns}>
        <section className={shared.panel} aria-labelledby="presupuesto">
          <h2 id="presupuesto" className={shared.panelTitle}>
            Presupuesto de gastos
          </h2>
          {p.used === null || rest === null ? (
            <p className={shared.empty}>No tiene. Agrégalo en «Precio y presupuesto» para recibir avisos antes de pasarse.</p>
          ) : (
            <>
              <p className={styles.reportTotal}>{rest >= 0 ? `Quedan ${formatMoney(rest)}` : `Se pasó por ${formatMoney(-rest)}`}</p>
              <BudgetBar used={p.used} />
              <p className={styles.muted}>
                Se ha usado el {percent(p.used)} de {formatMoney(p.budget!)}.
              </p>
            </>
          )}
        </section>
        <section className={shared.panel} aria-labelledby="ganancia">
          <h2 id="ganancia" className={shared.panelTitle}>
            Ganancia esperada
          </h2>
          {p.expected === null ? (
            <p className={shared.empty}>Agrega el precio acordado en «Precio y presupuesto» para calcularla.</p>
          ) : (
            <>
              <p className={styles.reportTotal}>
                {formatMoney(p.expected)} · {percent(p.expectedMargin)}
              </p>
              <p className={styles.muted}>
                Es el precio, {formatMoney(p.price!)}, menos {p.budget !== null && p.budget >= p.cost ? "el presupuesto de gastos" : "el costo hasta hoy"}. {p.budget === null ? "Sin presupuesto, no cuenta los gastos que faltan." : ""}
              </p>
            </>
          )}
        </section>
      </div>

      <div className={shared.columns}>
        <div className={styles.stack}>
          <section className={shared.panel} aria-labelledby="pagar">
            <header className={shared.panelHead}>
              <h2 id="pagar" className={shared.panelTitle}>
                Por pagar
              </h2>
              {unpaid.length > 0 ? <strong>{amounts(unpaid)}</strong> : null}
            </header>
            {unpaid.length === 0 ? <p className={shared.empty}>No se debe nada.</p> : <PayableList list={unpaid} companies={[]} />}
          </section>
          <section className={shared.panel} aria-labelledby="cobrar">
            <header className={shared.panelHead}>
              <h2 id="cobrar" className={shared.panelTitle}>
                Por cobrar
              </h2>
              {toCollect.length > 0 ? <strong>{amounts(toCollect)}</strong> : null}
            </header>
            {toCollect.length === 0 ? <p className={shared.empty}>No hay facturas pendientes.</p> : <ReceivableList list={toCollect} companies={[]} />}
          </section>
          <section className={shared.panel} aria-labelledby="gastos">
            <h2 id="gastos" className={shared.panelTitle}>
              Gastos pagados por categoría
            </h2>
            {costs.length === 0 ? (
              <p className={shared.empty}>Todavía no hay.</p>
            ) : (
              <ul className={styles.bars}>
                {costs.map((c) => (
                  <li key={c.category}>
                    <span>{categories.find((x) => x.id === c.category)?.name}</span>
                    <strong>{formatMoney(c.total)}</strong>
                    <span className={styles.bar} aria-hidden="true">
                      <span style={{ width: `${Math.max(1, (c.total / top) * 100)}%` }} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
        <section className={shared.panel} aria-labelledby="movimientos">
          <h2 id="movimientos" className={shared.panelTitle}>
            Movimientos
          </h2>
          {movements.docs.length === 0 ? (
            <p className={shared.empty}>Todavía no hay ninguno.</p>
          ) : (
            <ul className={styles.movements}>
              {movements.docs.map((m) => {
                // Un gasto repartido: solo la parte de este proyecto
                const mine = (m.splits ?? []).filter((s) => s.project === p.id).reduce((sum, s) => sum + s.amount, 0);
                return (
                  <li key={m.id}>
                    <Link href={`/admin/collections/movimientos/${m.id}`}>
                      <span>
                        <strong>{m.concept}</strong>
                        <small>
                          {KINDS[m.kind].label} · {formatDay(m.date)}
                          {mine < m.amount ? ` · parte de ${formatMoney(m.amount, m.currency)}` : ""}
                        </small>
                      </span>
                      <span className={styles.amount}>
                        {m.kind === "gasto" ? "− " : "+ "}
                        {formatMoney(mine, m.currency)}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
          {movements.totalDocs > LIMIT ? <p className={styles.muted}>Se muestran los {LIMIT} más recientes de {movements.totalDocs}.</p> : null}
        </section>
      </div>
    </>
  );
}
