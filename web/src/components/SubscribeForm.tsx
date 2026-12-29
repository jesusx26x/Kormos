"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { subscribe, type SubscribeState } from "@/data/subscriptions";
import type { BrandSlug } from "@/lib/brands";
import { track } from "@/lib/analytics";
import { PROMO_TERMS_PATH } from "@/lib/legal";
import { Consent, CONSENT_MESSAGES, FieldError } from "./forms/Consent";
import { useFormCheck } from "./forms/useFormCheck";
import styles from "./SubscribeForm.module.css";

const INITIAL: SubscribeState = { status: "idle", message: "" };
const MESSAGES = { ...CONSENT_MESSAGES, email: "Escribe un correo válido, por ejemplo nombre@correo.com." };

const LABEL = "Recibe las novedades del grupo";
const HINT = "Solo para avisarte de piezas y proyectos nuevos. Te das de baja cuando quieras.";

type Props = {
  brand: BrandSlug;
  label?: string;
  hint?: string;
  /** El formulario ofrece un cupón: pide aceptar también sus condiciones. */
  coupon?: boolean;
};

/** Suscripción a novedades: guarda el correo en el panel (Suscriptores). */
export function SubscribeForm({ brand, label = LABEL, hint = HINT, coupon = false }: Props) {
  const form = useFormCheck(MESSAGES);
  const [state, action, pending] = useActionState(subscribe, INITIAL);
  const formRef = useRef<HTMLFormElement>(null);
  const input = useRef<HTMLInputElement>(null);
  // La respuesta anterior deja de valer en cuanto se corrige algo
  const [edited, setEdited] = useState(false);
  // Cuánto tardó en enviarlo: un robot lo hace al instante (ver data/subscriptions.ts)
  const shownAt = useRef(0);
  useEffect(() => {
    shownAt.current = Date.now();
  }, []);
  useEffect(() => {
    if (state.status === "error") input.current?.focus();
    if (state.status !== "ok") return;
    track("sign_up", { method: "correo" });
    formRef.current?.reset();
  }, [state]);

  const email = form.field("email");
  return (
    <form
      ref={formRef}
      className={styles.subscribe}
      noValidate
      onChange={(e) => {
        form.clear(e);
        setEdited(true);
      }}
      onSubmit={(e) => {
        e.preventDefault();
        // Con el botón desactivado se perdería el foco: se queda activo y se ignora el segundo envío
        if (pending || !form.check(e.currentTarget)) return;
        const data = new FormData(e.currentTarget);
        data.set("tiempo", String(Date.now() - shownAt.current));
        setEdited(false);
        // Con `action` en el formulario, React lo vacía al terminar aunque falle
        startTransition(() => action(data));
      }}
    >
      <label htmlFor={email.id} className={styles.label}>
        {label}
      </label>
      <input type="hidden" name="brand" value={brand} />
      {coupon ? <input type="hidden" name="cupon" value="si" /> : null}
      {/* Campo trampa para robots: oculto a personas y a lectores de pantalla */}
      <input type="text" name="sitio_web" tabIndex={-1} autoComplete="off" aria-hidden="true" className={styles.trap} />
      <div className={styles.row}>
        <input
          {...email}
          ref={input}
          type="email"
          autoComplete="email"
          inputMode="email"
          placeholder="tu@correo.com"
          required
          maxLength={254}
          aria-describedby={email["aria-describedby"] ?? `${form.id}-status`}
          className={styles.input}
        />
        <button type="submit" className={styles.button} aria-disabled={pending || undefined}>
          {pending ? "Enviando…" : "Suscribirme"}
        </button>
      </div>
      <FieldError form={form} name="email" />
      <Consent form={form} terms={coupon ? { label: "condiciones del cupón", href: PROMO_TERMS_PATH } : undefined} />
      <p id={`${form.id}-status`} className={styles.status} role="status" aria-live="polite" data-status={edited ? "idle" : state.status}>
        {edited || state.status === "idle" ? hint : state.message}
      </p>
    </form>
  );
}
