"use client";

import styles from "./Forms.module.css";

/**
 * Lo que se lee al volver a la página: abrir WhatsApp no es enviar el mensaje, y
 * en algunos navegadores ni siquiera se abre. Es un botón y no un enlace porque
 * Google Analytics anota la dirección de los enlaces, y esta lleva los datos de la persona.
 */
export function SentNotice({ url }: { url: string | null }) {
  return (
    <div role="status" aria-live="polite">
      {url ? (
        <p className={styles.sent}>
          Tu mensaje está listo en WhatsApp: <strong>pulsa enviar en el chat</strong> para que nos llegue. ¿No se abrió?{" "}
          <button type="button" onClick={() => window.open(url, "_blank", "noopener,noreferrer")}>
            Abrir WhatsApp
          </button>
        </p>
      ) : null}
    </div>
  );
}
