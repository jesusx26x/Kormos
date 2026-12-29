import type { ServerProps } from "payload";
import { canManageFinance, canRecordExpenses } from "../../roles";
import { NavLink } from "./NavLink";
import styles from "./finance.module.css";

/** Las pantallas de cada día, arriba del menú. */
export function NavLinks({ user }: ServerProps) {
  if (!canRecordExpenses(user)) return null;
  return (
    <ul className={styles.nav}>
      {canManageFinance(user) ? (
        <>
          <li>
            <NavLink href="/admin/finanzas">Caja</NavLink>
          </li>
          <li>
            <NavLink href="/admin/finanzas/por-cobrar">Por cobrar</NavLink>
          </li>
          <li>
            <NavLink href="/admin/finanzas/por-pagar">Por pagar</NavLink>
          </li>
          <li>
            <NavLink href="/admin/finanzas/proyectos">Proyectos</NavLink>
          </li>
          <li>
            <NavLink href="/admin/finanzas/reportes">Reportes</NavLink>
          </li>
          <li>
            <NavLink href="/admin/finanzas/conciliar">Conciliar</NavLink>
          </li>
          <li>
            <NavLink href="/admin/finanzas/cierre">Cierre de mes</NavLink>
          </li>
        </>
      ) : null}
      <li>
        <NavLink href="/admin/finanzas/registrar?tipo=gasto">Registrar gasto</NavLink>
      </li>
    </ul>
  );
}
