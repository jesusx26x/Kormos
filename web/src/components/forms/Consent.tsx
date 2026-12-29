import { LEGAL } from "@/lib/legal";
import styles from "./Forms.module.css";
import type { FormCheck } from "./useFormCheck";

export const CONSENT_MESSAGES = {
  privacidad: "Para continuar, acepta la política de privacidad.",
  condiciones: "Para continuar, acepta las condiciones.",
};

export function FieldError({ form, name }: { form: FormCheck; name: string }) {
  return form.errors[name] ? (
    <p id={`${form.id}-${name}-error`} className={styles.error} role="alert">
      {form.errors[name]}
    </p>
  ) : null;
}

/**
 * Casillas de aceptación, siempre separadas y sin marcar. La de privacidad va en
 * todos los formularios; la de condiciones, solo donde hay algo que comprar o un
 * cupón que usar.
 */
export function Consent({ form, terms }: { form: FormCheck; terms?: { label: string; href: string } }) {
  return (
    <div className={styles.consent}>
      <Box form={form} name="privacidad" label="política de privacidad" href={LEGAL.privacidad.path} />
      {terms ? <Box form={form} name="condiciones" {...terms} /> : null}
    </div>
  );
}

function Box({ form, name, label, href }: { form: FormCheck; name: string; label: string; href: string }) {
  const field = form.field(name);
  return (
    <div>
      <div className={styles.check}>
        <input type="checkbox" value="si" required {...field} />
        <label htmlFor={field.id}>
          Acepto {name === "privacidad" ? "la" : "las"}{" "}
          <a href={href} target="_blank" rel="noopener">
            {label}
            <span className="visually-hidden"> (se abre en otra pestaña)</span>
          </a>
        </label>
      </div>
      <FieldError form={form} name={name} />
    </div>
  );
}
