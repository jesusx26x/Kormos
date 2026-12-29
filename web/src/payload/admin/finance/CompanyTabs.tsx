import Link from "next/link";
import styles from "./finance.module.css";

type Props = { companies: { id: number; name: string; brand?: string | null; active?: boolean | null }[]; current: number | null; href: (company: number | null) => string; all?: boolean };

/**
 * Cambiar de empresa dentro de una pantalla. En una computadora ya lo hace el
 * menú de la izquierda, así que se esconde; salvo que haya una empresa sin
 * marca, que en el menú no sale.
 */
export function CompanyTabs({ companies, current, href, all = true }: Props) {
  const shown = companies.filter((c) => c.active || c.id === current);
  return (
    <nav className={styles.tabs} aria-label="Cambiar de empresa" data-in-menu={shown.every((c) => c.brand) || undefined}>
      {[...(all ? [{ id: null, name: "Todas" }] : []), ...shown].map((c) => (
        <Link key={c.id ?? "todas"} href={href(c.id)} aria-current={current === c.id ? "true" : undefined}>
          {c.name}
        </Link>
      ))}
    </nav>
  );
}

/** «Finanzas · Kormós»: en qué empresa se está, encima del título de cada pantalla. */
export const financeEyebrow = (company: { name: string } | null) => `Finanzas · ${company?.name ?? "Todas las empresas"}`;
