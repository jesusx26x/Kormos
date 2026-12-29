"use client";

import { toast } from "@payloadcms/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { messageOf, postBill } from "./client";
import styles from "./finance.module.css";

type Panel = "emitir" | "anular" | "descartar" | "enlazar" | null;
type Props = { id: number; state: "borrador" | "emitida" | "anulada"; left: number; paid: number; loose: { id: number; label: string }[] };

const EXPLAIN = {
  emitir: "Recibe su número y se guarda el PDF. Después no se puede cambiar: solo corregir o anular.",
  descartar: "El borrador se borra. No tenía número ni se le había enviado a nadie.",
};

export function InvoiceActions({ id, state, left, paid, loose }: Props) {
  const router = useRouter();
  const [panel, setPanel] = useState<Panel>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const open = (next: Panel) => {
    setPanel(panel === next ? null : next);
    setText("");
    setError(null);
  };
  async function run(action: Exclude<Panel, null>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const { message } = await postBill<{ message: string }>("facturas", `${id}/${action}`, action === "enlazar" ? { movement: Number(text) } : { reason: text });
      toast.success(message);
      if (action === "descartar") return router.push("/admin/collections/facturas");
      setPanel(null);
      router.refresh();
    } catch (e) {
      setError(messageOf(e));
    }
    setBusy(false);
  }
  const toggle = (name: Exclude<Panel, null>, label: string, primary = false) => (
    <button type="button" className={primary ? styles.primary : styles.secondary} aria-expanded={panel === name} onClick={() => open(name)}>
      {label}
    </button>
  );

  return (
    <section className={styles.actionsBox} aria-label="Acciones">
      <div className={styles.actions}>
        {state === "borrador" ? (
          <>
            {toggle("emitir", "Emitir", true)}
            <a className={styles.secondary} href={`/api/facturas/${id}/vista-previa`} target="_blank" rel="noopener noreferrer">
              Ver cómo queda
            </a>
            <Link className={styles.secondary} href={`/admin/finanzas/factura?editar=${id}`}>
              Editar
            </Link>
            {toggle("descartar", "Borrar borrador")}
          </>
        ) : (
          <>
            {state === "emitida" && left > 0 ? (
              <Link className={styles.primary} href={`/admin/finanzas/registrar?tipo=ingreso&factura=${id}`}>
                Registrar cobro
              </Link>
            ) : null}
            {state === "emitida" && loose.length > 0 ? toggle("enlazar", "Aplicar un ingreso ya registrado") : null}
            {state === "emitida" ? (
              <Link className={styles.secondary} href={`/admin/finanzas/factura?corregir=${id}`}>
                Corregir
              </Link>
            ) : null}
            <Link className={styles.secondary} href={`/admin/finanzas/factura?copiar=${id}`}>
              Hacer una copia
            </Link>
            {state === "emitida" && paid === 0 ? toggle("anular", "Anular") : null}
          </>
        )}
      </div>
      {panel ? (
        <div className={styles.actionPanel}>
          {panel === "anular" ? (
            <label className={styles.field}>
              <span>¿Por qué se anula?</span>
              <input type="text" maxLength={300} value={text} onChange={(e) => setText(e.currentTarget.value)} />
              <small>No se borra: conserva su número y su PDF en el historial.</small>
            </label>
          ) : panel === "enlazar" ? (
            <label className={styles.field}>
              <span>¿Cuál ingreso?</span>
              <select value={text} onChange={(e) => setText(e.currentTarget.value)}>
                <option value="">Escoge…</option>
                {loose.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
              <small>Baja lo pendiente de esta factura sin contar el dinero dos veces.</small>
            </label>
          ) : (
            <p className={styles.muted}>{EXPLAIN[panel]}</p>
          )}
          <button type="button" className={styles.primary} disabled={busy} onClick={() => void run(panel)}>
            {busy ? "Un momento…" : { emitir: "Emitir ahora", anular: "Anular factura", descartar: "Borrar", enlazar: "Aplicar a la factura" }[panel]}
          </button>
        </div>
      ) : null}
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
    </section>
  );
}
