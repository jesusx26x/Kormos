"use client";

import { useDocumentInfo } from "@payloadcms/ui";
import Link from "next/link";
import styles from "./finance.module.css";

const to = (screen: string, text: string) =>
  function FichaLink() {
    const { id } = useDocumentInfo();
    return id ? (
      <p className={`${styles.links} ${styles.ficha}`}>
        <Link className={styles.secondary} href={`/admin/finanzas/${screen}?id=${id}`}>
          {text}
        </Link>
      </p>
    ) : null;
  };

/** Desde la ficha, a sus cuentas. */
export const ProjectLink = to("proyecto", "Ver costo y resultado");
export const SupplierLink = to("proveedor", "Ver compras y pagos");
