import Link from "next/link";
import { QuickFilters } from "../QuickFilters";
import styles from "./finance.module.css";

/** Encima de la lista de cotizaciones. */
export function QuotesToolbar() {
  return (
    <>
      <nav className={styles.register} aria-label="Cotizaciones">
        <Link className={styles.primary} href="/admin/finanzas/cotizacion">
          Nueva cotización
        </Link>
      </nav>
      <QuickFilters
        filters={[
          { label: "Todas" },
          { label: "Borradores", where: { state: "borrador" } },
          { label: "Esperando respuesta", where: { state: "emitida" } },
          { label: "Aprobadas", where: { state: "aprobada" } },
          { label: "Rechazadas", where: { state: "rechazada" } },
        ]}
      />
    </>
  );
}
