"use client";

import { useAuth, useDocumentInfo, useField, useFormFields } from "@payloadcms/ui";
import { useId } from "react";
import styles from "./admin.module.css";

/**
 * Pide la contraseña de quien guarda, y solo cuando hace falta: al crear un
 * usuario o al cambiar un correo, una contraseña o un rol.
 */
export function CurrentPasswordField() {
  const id = useId();
  const { user } = useAuth();
  const { id: docId } = useDocumentInfo();
  const { value, setValue } = useField<string>({ path: "currentPassword" });
  const needed = useFormFields(([fields]) => {
    const changed = (name: string) => fields[name] && fields[name].value !== fields[name].initialValue;
    return !docId || Boolean(fields.password?.value) || Boolean(changed("email")) || Boolean(changed("role"));
  });
  // Sin sesión es el primer usuario del panel: todavía no hay contraseña que pedir
  if (!user || !needed) return null;
  return (
    <label className={`${styles.field} ${styles.currentPassword}`} htmlFor={id}>
      <span>Tu contraseña actual</span>
      <input id={id} type="password" autoComplete="current-password" value={value ?? ""} onChange={(e) => setValue(e.target.value)} aria-describedby={`${id}-ayuda`} />
      <small id={`${id}-ayuda`}>La tuya, con la que entraste al panel. Se pide para confirmar que eres tú quien hace este cambio.</small>
    </label>
  );
}
