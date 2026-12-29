import Link from "next/link";
import { QuickFilters } from "../QuickFilters";
import styles from "./finance.module.css";

export function PayableLinks({ list = false }: { list?: boolean }) {
  return (
    <nav className={styles.register} aria-label="Cuentas por pagar">
      <Link className={styles.primary} href="/admin/finanzas/cuenta-por-pagar">
        Nueva cuenta por pagar
      </Link>
      {list ? (
        <Link className={styles.secondary} href="/admin/finanzas/por-pagar">
          Por pagar
        </Link>
      ) : null}
    </nav>
  );
}

/** Encima de la lista completa. Lo pendiente y lo vencido se ve en «Por pagar». */
export function PayablesToolbar() {
  return (
    <>
      <PayableLinks list />
      <QuickFilters filters={[{ label: "Todas" }, { label: "Vigentes", where: { state: "vigente" } }, { label: "Anuladas", where: { state: "anulada" } }]} />
    </>
  );
}
