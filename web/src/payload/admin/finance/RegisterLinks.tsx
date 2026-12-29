import Link from "next/link";
import { KINDS, type Kind } from "../../finance/ledger";
import styles from "./finance.module.css";

const REST: Kind[] = ["transferencia", "entre-empresas", "aporte", "retiro"];
const url = (kind: Kind) => `/admin/finanzas/registrar?tipo=${kind}`;

export function RegisterLinks() {
  return (
    <nav className={styles.register} aria-label="Registrar">
      <Link className={styles.primary} href={url("gasto")}>
        {KINDS.gasto.action}
      </Link>
      <Link className={styles.secondary} href={url("ingreso")}>
        {KINDS.ingreso.action}
      </Link>
      <details className={styles.menu}>
        <summary className={styles.secondary}>Otro movimiento</summary>
        <ul>
          {REST.map((k) => (
            <li key={k}>
              <Link href={url(k)}>{KINDS[k].action}</Link>
            </li>
          ))}
        </ul>
      </details>
    </nav>
  );
}
