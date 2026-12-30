"use client";

import { toast } from "@payloadcms/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { QuoteState } from "../../finance/billing";
import { CURRENCIES, formatMoney, parseAmount, type Currency } from "../../finance/money";
import { messageOf, postBill } from "./client";
import styles from "./finance.module.css";

const STEPS = {
  emitir: { button: "Emitir ahora", explain: "Recibe su número y se guarda el PDF para enviarlo. Si después hay que cambiar algo, se hace otra versión." },
  aprobar: { button: "Marcar como aprobada", explain: "Cuando el cliente acepte. Después podrás facturarla completa o por partes." },
  rechazar: { button: "Marcar como rechazada", explain: "Se conserva en el historial. Si el cliente cambia de idea, puedes aprobarla." },
  anular: { button: "Anular cotización", explain: "No se borra: conserva su número y su PDF en el historial." },
  descartar: { button: "Borrar", explain: "El borrador se borra. No tenía número ni se le había enviado a nadie." },
  parte: { button: "Continuar", explain: "" },
} as const;
type Step = keyof typeof STEPS;
type Props = { id: number; state: QuoteState; left: number; billed: number; currency: Currency; /** Nombre que se propone para su proyecto, si todavía no tiene */ newProject: string | null };

export function QuoteActions({ id, state, left, billed, currency, newProject }: Props) {
  const router = useRouter();
  const [panel, setPanel] = useState<Step | null>(null);
  const [text, setText] = useState("");
  const [opens, setOpens] = useState(true);
  const [projectName, setProjectName] = useState(newProject ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const open = (next: Step) => {
    setPanel(panel === next ? null : next);
    setText("");
    setError(null);
  };
  async function run(step: Step) {
    if (busy) return;
    setError(null);
    if (step === "parte") {
      const amount = parseAmount(text);
      if (!amount) return setError("Escribe el monto que vas a facturar.");
      if (amount > left) return setError(`Quedan ${formatMoney(left, currency)} por facturar.`);
      return router.push(`/admin/finanzas/factura?cotizacion=${id}&monto=${amount}`);
    }
    const creates = step === "aprobar" && newProject !== null && opens;
    if (creates && !projectName.trim()) return setError("Escribe el nombre del proyecto, o desmarca la casilla.");
    setBusy(true);
    try {
      const { message } = await postBill<{ message: string }>("cotizaciones", `${id}/${step}`, { reason: text, ...(creates ? { projectName } : {}) });
      toast.success(message);
      if (step === "descartar") return router.push("/admin/collections/cotizaciones");
      setPanel(null);
      router.refresh();
    } catch (e) {
      setError(messageOf(e));
    }
    setBusy(false);
  }
  const toggle = (step: Step, label: string, primary = false) => (
    <button type="button" className={primary ? styles.primary : styles.secondary} aria-expanded={panel === step} onClick={() => open(step)}>
      {label}
    </button>
  );
  const free = billed === 0;

  return (
    <section className={styles.actionsBox} aria-label="Acciones">
      <div className={styles.actions}>
        {state === "borrador" ? (
          <>
            {toggle("emitir", "Emitir", true)}
            <a className={styles.secondary} href={`/api/cotizaciones/${id}/vista-previa`} target="_blank" rel="noopener noreferrer">
              Ver cómo queda
            </a>
            <Link className={styles.secondary} href={`/admin/finanzas/cotizacion?editar=${id}`}>
              Editar
            </Link>
            {toggle("descartar", "Borrar borrador")}
          </>
        ) : (
          <>
            {state === "aprobada" && left > 0 ? (
              <>
                <Link className={styles.primary} href={`/admin/finanzas/factura?cotizacion=${id}`}>
                  {free ? "Facturar completa" : "Facturar lo que falta"}
                </Link>
                {toggle("parte", "Facturar una parte")}
              </>
            ) : null}
            {state === "emitida" || state === "rechazada" ? toggle("aprobar", "Aprobada por el cliente", state === "emitida") : null}
            {state === "emitida" || (state === "aprobada" && free) ? toggle("rechazar", "Rechazada") : null}
            {state !== "anulada" && free ? (
              <Link className={styles.secondary} href={`/admin/finanzas/cotizacion?corregir=${id}`}>
                Cambiar
              </Link>
            ) : null}
            <Link className={styles.secondary} href={`/admin/finanzas/cotizacion?copiar=${id}`}>
              Hacer una copia
            </Link>
            {state !== "anulada" && free ? toggle("anular", "Anular") : null}
          </>
        )}
      </div>
      {panel ? (
        <div className={styles.actionPanel}>
          {STEPS[panel].explain ? <p className={styles.muted}>{STEPS[panel].explain}</p> : null}
          {panel === "parte" ? (
            <label className={styles.field}>
              <span>¿Cuánto vas a facturar?</span>
              <span className={styles.money}>
                <span aria-hidden="true">{CURRENCIES[currency].symbol}</span>
                <input type="text" inputMode="decimal" autoComplete="off" placeholder="0.00" value={text} onChange={(e) => setText(e.currentTarget.value)} />
              </span>
              <small>Quedan {formatMoney(left, currency)} por facturar.</small>
            </label>
          ) : panel === "anular" || panel === "aprobar" || panel === "rechazar" ? (
            <label className={styles.field}>
              <span>{panel === "anular" ? "¿Por qué se anula?" : "Nota (opcional)"}</span>
              <input type="text" maxLength={300} value={text} onChange={(e) => setText(e.currentTarget.value)} />
            </label>
          ) : null}
          {panel === "aprobar" && newProject !== null ? (
            <>
              <label className={styles.check}>
                <input type="checkbox" checked={opens} onChange={(e) => setOpens(e.currentTarget.checked)} />
                <span>{currency === "DOP" ? "Crear su proyecto, con este cliente y este precio" : "Crear su proyecto, con este cliente"}</span>
              </label>
              {opens ? (
                <label className={styles.field}>
                  <span>Nombre del proyecto</span>
                  <input type="text" maxLength={120} autoComplete="off" value={projectName} onChange={(e) => setProjectName(e.currentTarget.value)} />
                  <small>Ahí se anotan sus gastos y sus cobros.</small>
                </label>
              ) : null}
            </>
          ) : null}
          <button type="button" className={styles.primary} disabled={busy} onClick={() => void run(panel)}>
            {busy ? "Un momento…" : STEPS[panel].button}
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
