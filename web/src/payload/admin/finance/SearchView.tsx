import Link from "next/link";
import type { AdminViewServerProps, Where } from "payload";
import { dbToDay, formatDay } from "../../finance/days";
import { KINDS } from "../../finance/ledger";
import { formatMoney, parseAmount } from "../../finance/money";
import shared from "../admin.module.css";
import { Screen } from "./Screen";
import { StatePill } from "./StatePill";
import styles from "./finance.module.css";

const LIMIT = 30;
const BILLS = [
  ["facturas", "Facturas internas"],
  ["cotizaciones", "Cotizaciones"],
] as const;
const nameOf = (value: unknown) => (value && typeof value === "object" && "name" in value ? String(value.name) : "");

export function SearchForm({ value = "" }: { value?: string }) {
  return (
    <form className={styles.search} action="/admin/finanzas/buscar" role="search">
      <label className={styles.field}>
        <span className={shared.srOnly}>Buscar movimientos, cotizaciones, facturas y cuentas por pagar</span>
        <input type="search" name="q" required maxLength={100} defaultValue={value} placeholder="Cliente, proveedor, concepto, número o monto" />
      </label>
      <button type="submit" className={styles.secondary}>
        Buscar
      </button>
    </form>
  );
}

/** /admin/finanzas/buscar?q=madera */
export function SearchView(props: AdminViewServerProps) {
  return <Screen props={props} need="manage" render={() => Results(props)} />;
}

async function Results({ initPageResult, searchParams }: AdminViewServerProps) {
  const { payload } = initPageResult.req;
  const text = typeof searchParams?.q === "string" ? searchParams.q.trim().slice(0, 100) : "";
  // "12,500" busca también por monto
  const cents = parseAmount(text);
  const matches = (fields: string[], amount: string): Where => ({ or: [...fields.map((f) => ({ [f]: { like: text } })), ...(cents ? [{ [amount]: { equals: cents } }] : [])] });
  const find = { limit: LIMIT, depth: 1, overrideAccess: true } as const;
  const [movements, payables, ...bills] = text
    ? await Promise.all([
        payload.find({ collection: "movimientos", where: matches(["concept", "receiptNumber", "reference", "supplierDocument", "notes", "partnerName", "supplier.name", "client.name", "splits.project.name"], "amount"), sort: ["-date", "-id"], ...find }),
        payload.find({ collection: "cuentas-por-pagar", where: matches(["concept", "supplierDocument", "supplier.name", "project.name", "notes"], "total"), sort: "-date", ...find }),
        ...(["facturas", "cotizaciones"] as const).map((collection) => payload.find({ collection, where: matches(["concept", "number", "clientName", "client.name", "project.name", "notes"], "total"), sort: "-createdAt", ...find })),
      ])
    : [null];

  return (
    <>
      <header className={shared.dashHead}>
        <div>
          <p className={shared.eyebrow}>Finanzas</p>
          <h1 className={shared.dashTitle}>Buscar</h1>
        </div>
      </header>
      <SearchForm key={text} value={text} />
      {movements ? (
        [movements, payables, ...bills].every((r) => r.totalDocs === 0) ? (
          <p className={shared.empty}>No hay nada con «{text}». Prueba con menos palabras o con el monto exacto.</p>
        ) : (
          <div className={shared.columns}>
            <section className={shared.panel} aria-labelledby="movimientos">
              <h2 id="movimientos" className={shared.panelTitle}>
                Movimientos ({movements.totalDocs})
              </h2>
              <ul className={styles.movements}>
                {movements.docs.map((m) => (
                  <li key={m.id}>
                    <Link href={`/admin/collections/movimientos/${m.id}`}>
                      <span>
                        <strong>{m.concept}</strong>
                        <small>{[KINDS[m.kind].label, formatDay(m.date), nameOf(m.company), nameOf(m.supplier) || nameOf(m.client)].filter(Boolean).join(" · ")}</small>
                      </span>
                      <span className={styles.amount}>
                        {formatMoney(m.amount, m.currency)}
                        {m.state === "anulado" || m.state === "por-aprobar" ? <StatePill state={m.state} /> : null}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              {movements.totalDocs > LIMIT ? <p className={styles.muted}>Se muestran los {LIMIT} más recientes.</p> : null}
            </section>
            <div className={styles.stack}>
              {BILLS.map(([slug, title], i) => {
                const found = bills[i];
                return (
                  <section className={shared.panel} key={slug} aria-labelledby={slug}>
                    <h2 id={slug} className={shared.panelTitle}>
                      {title} ({found.totalDocs})
                    </h2>
                    <ul className={styles.movements}>
                      {found.docs.map((f) => (
                        <li key={f.id}>
                          <Link href={`/admin/collections/${slug}/${f.id}`}>
                            <span>
                              <strong>{f.concept}</strong>
                              <small>{[f.number ?? "Borrador", nameOf(f.client) || f.clientName, f.date ? formatDay(dbToDay(f.date)) : null, f.state === "anulada" ? "Anulada" : null].filter(Boolean).join(" · ")}</small>
                            </span>
                            <span className={styles.amount}>{formatMoney(f.total ?? 0, f.currency)}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                    {found.totalDocs > LIMIT ? <p className={styles.muted}>Se muestran las {LIMIT} más recientes.</p> : null}
                  </section>
                );
              })}
              <section className={shared.panel} aria-labelledby="cuentas-por-pagar">
                <h2 id="cuentas-por-pagar" className={shared.panelTitle}>
                  Cuentas por pagar ({payables.totalDocs})
                </h2>
                <ul className={styles.movements}>
                  {payables.docs.map((p) => (
                    <li key={p.id}>
                      <Link href={`/admin/collections/cuentas-por-pagar/${p.id}`}>
                        <span>
                          <strong>{p.concept}</strong>
                          <small>{[nameOf(p.supplier), formatDay(p.date), p.state === "anulada" ? "Anulada" : null].filter(Boolean).join(" · ")}</small>
                        </span>
                        <span className={styles.amount}>{formatMoney(p.total, p.currency)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
                {payables.totalDocs > LIMIT ? <p className={styles.muted}>Se muestran las {LIMIT} más recientes.</p> : null}
              </section>
            </div>
          </div>
        )
      ) : null}
    </>
  );
}
