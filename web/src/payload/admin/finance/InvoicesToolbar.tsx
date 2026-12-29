import Link from "next/link";
import { QuickFilters } from "../QuickFilters";
import styles from "./finance.module.css";

export function InvoiceLinks({ receivables = false }: { receivables?: boolean }) {
  return (
    <nav className={styles.register} aria-label="Facturas">
      <Link className={styles.primary} href="/admin/finanzas/factura">
        Nueva factura interna
      </Link>
      {receivables ? (
        <Link className={styles.secondary} href="/admin/finanzas/por-cobrar">
          Por cobrar
        </Link>
      ) : null}
    </nav>
  );
}

/** Encima de la lista de facturas. Lo cobrado y lo vencido se ve en «Por cobrar». */
export function InvoicesToolbar() {
  return (
    <>
      <InvoiceLinks receivables />
      <QuickFilters
        filters={[{ label: "Todas" }, { label: "Borradores", where: { state: "borrador" } }, { label: "Emitidas", where: { state: "emitida" } }, { label: "Anuladas", where: { state: "anulada" } }]}
      />
    </>
  );
}
