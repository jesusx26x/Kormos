import Link from "next/link";
import type { AdminViewServerProps } from "payload";
import { formatAmount, formatMoney } from "../../finance/money";
import { projectFinances } from "../../finance/projects";
import shared from "../admin.module.css";
import { Screen } from "./Screen";
import styles from "./finance.module.css";

const VIEWS = { abiertos: "En curso", todos: "Todos" };
export const percent = (value: number | null) => (value === null ? "—" : `${value.toFixed(1)} %`);

/** Cuánto del presupuesto se ha usado. Al pasarse, la barra se queda llena y el texto lo dice. */
export function BudgetBar({ used }: { used: number }) {
  return (
    <span className={styles.bar} data-over={used > 100 || undefined} aria-hidden="true">
      <span style={{ width: `${Math.min(100, Math.max(1, used))}%` }} />
    </span>
  );
}

/** /admin/finanzas/proyectos?empresa=1&ver=todos */
export function ProjectsView(props: AdminViewServerProps) {
  return <Screen props={props} need="manage" render={() => Projects(props)} />;
}

async function Projects({ initPageResult, searchParams }: AdminViewServerProps) {
  const { payload } = initPageResult.req;
  const companies = (await payload.find({ collection: "empresas", sort: "name", pagination: false, depth: 0, overrideAccess: true })).docs;
  const company = companies.find((c) => String(c.id) === searchParams?.empresa) ?? null;
  const all = searchParams?.ver === "todos";
  const projects = (await projectFinances(payload, { company: company?.id })).filter((p) => all || p.status === "en-curso" || p.status === "en-pausa");
  const link = (id: number | null, view = all ? "todos" : "abiertos") => {
    const text = new URLSearchParams({ ...(id ? { empresa: String(id) } : {}), ...(view === "todos" ? { ver: view } : {}) }).toString();
    return `/admin/finanzas/proyectos${text ? `?${text}` : ""}`;
  };

  return (
    <>
      <header className={shared.dashHead}>
        <div>
          <p className={shared.eyebrow}>Finanzas</p>
          <h1 className={shared.dashTitle}>Proyectos</h1>
        </div>
        <nav className={styles.register} aria-label="Proyectos">
          <Link className={styles.primary} href="/admin/collections/proyectos-clientes/create">
            Nuevo proyecto
          </Link>
        </nav>
      </header>
      <nav className={styles.tabs} aria-label="Empresa">
        {[{ id: null, name: "Todas" }, ...companies.filter((c) => c.active || c.id === company?.id)].map((c) => (
          <Link key={c.id ?? "todas"} href={link(c.id)} aria-current={(company?.id ?? null) === c.id ? "true" : undefined}>
            {c.name}
          </Link>
        ))}
      </nav>
      <section className={styles.month} aria-label="Proyectos">
        <nav className={styles.monthNav} aria-label="Ver">
          {Object.entries(VIEWS).map(([v, label]) => (
            <Link key={v} href={link(company?.id ?? null, v)} aria-current={(v === "todos") === all ? "true" : undefined}>
              {label}
            </Link>
          ))}
        </nav>
        {projects.length === 0 ? (
          <p className={shared.empty}>No hay ninguno.</p>
        ) : (
          <table className={styles.ledger}>
            <thead>
              <tr>
                {["Proyecto", "Cobrado", "Costo", "Resultado", "Presupuesto usado"].map((c) => (
                  <th key={c} scope="col">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {projects.map((p) => (
                <tr key={p.id}>
                  <th scope="row">
                    <Link href={`/admin/finanzas/proyecto?id=${p.id}`}>{p.name}</Link>
                    {company ? null : <small>{companies.find((c) => c.id === p.company)?.name}</small>}
                  </th>
                  <td data-label="Cobrado">{formatAmount(p.income)}</td>
                  <td data-label="Costo">{formatAmount(p.cost)}</td>
                  <td data-label="Resultado" data-negative={p.result < 0 || undefined}>
                    {formatAmount(p.result)}
                  </td>
                  <td data-label="Presupuesto usado" data-negative={(p.used !== null && p.used > 100) || undefined}>
                    {p.used === null ? "Sin presupuesto" : `${percent(p.used)} de ${formatMoney(p.budget!)}`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <p className={styles.muted}>Montos en pesos, desde el inicio de cada proyecto. El costo suma lo ya pagado y lo que se debe a proveedores.</p>
      </section>
    </>
  );
}
