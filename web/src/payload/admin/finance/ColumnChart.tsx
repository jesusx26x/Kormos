import { labelStep, shortMoney, ticksFor } from "../../finance/chart";
import { formatMoney } from "../../finance/money";
import shared from "../admin.module.css";
import styles from "./finance.module.css";

type Point = { label: string; title: string; income: number; expense: number };

/** Ingresos y gastos lado a lado. El detalle sale al pasar o tocar cada columna, y todo está también en la tabla. */
export function ColumnChart({ data }: { data: Point[] }) {
  const ticks = ticksFor(Math.max(...data.flatMap((d) => [d.income, d.expense])));
  const max = ticks.at(-1) || 1;
  const height = (value: number) => ({ height: `${(value / max) * 100}%` });
  const [wide, narrow] = [labelStep(data.length, 16), labelStep(data.length, 6)];
  return (
    <section className={shared.panel} aria-labelledby="grafico">
      <header className={styles.monthHead}>
        <h2 id="grafico" className={shared.panelTitle}>
          Ingresos y gastos
        </h2>
        <ul className={styles.legend}>
          <li data-series="income">Ingresos</li>
          <li data-series="expense">Gastos</li>
        </ul>
      </header>
      <div className={styles.chart} aria-hidden="true">
        <div className={styles.grid}>
          {[...ticks].reverse().map((t) => (
            <span key={t} style={{ bottom: `${(t / max) * 100}%` }}>
              {shortMoney(t)}
            </span>
          ))}
        </div>
        <ol className={styles.plot}>
          {data.map((d, i) => (
            <li key={d.title} tabIndex={-1} data-side={i < data.length / 3 ? "start" : i >= (data.length * 2) / 3 ? "end" : undefined}>
              <span className={styles.columnPair}>
                <span data-series="income" style={height(d.income)} />
                <span data-series="expense" style={height(d.expense)} />
              </span>
              <span className={styles.tick} data-wide={i % wide === 0 || undefined} data-narrow={i % narrow === 0 || undefined}>
                {d.label}
              </span>
              <span className={styles.tip}>
                <strong>{d.title}</strong>
                <span data-series="income">Ingresos: {formatMoney(d.income)}</span>
                <span data-series="expense">Gastos: {formatMoney(d.expense)}</span>
              </span>
            </li>
          ))}
        </ol>
      </div>
      <details className={styles.more}>
        <summary>Ver en tabla</summary>
        <table className={styles.ledger}>
          <thead>
            <tr>
              <th scope="col">Fecha</th>
              <th scope="col">Ingresos</th>
              <th scope="col">Gastos</th>
            </tr>
          </thead>
          <tbody>
            {data
              .filter((d) => d.income !== 0 || d.expense !== 0)
              .map((d) => (
                <tr key={d.title}>
                  <th scope="row">{d.title}</th>
                  <td data-label="Ingresos">{formatMoney(d.income)}</td>
                  <td data-label="Gastos">{formatMoney(d.expense)}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </details>
    </section>
  );
}
