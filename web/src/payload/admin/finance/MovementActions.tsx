"use client";

import { toast } from "@payloadcms/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { postMovement, RequestError, type Receipt } from "./client";
import { ReceiptPicker } from "./ReceiptPicker";
import styles from "./finance.module.css";

type Panel = "aprobar" | "anular" | "adjuntar" | null;

export function MovementActions({ id, state, expense, canApprove }: { id: number; state: string; expense: boolean; canApprove: boolean }) {
  const router = useRouter();
  const [panel, setPanel] = useState<Panel>(null);
  const [text, setText] = useState("");
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [repeated, setRepeated] = useState(false);
  if (state === "anulado") return null;

  const open = (next: Panel) => {
    setPanel(panel === next ? null : next);
    setText("");
    setError(null);
    setRepeated(false);
  };
  async function run(action: string, body: object) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const { message } = await postMovement<{ message: string }>(`${id}/${action}`, body);
      toast.success(message);
      setPanel(null);
      setReceipts([]);
      router.refresh();
    } catch (e) {
      setRepeated(e instanceof RequestError && e.code === "recibo-repetido");
      setError(e instanceof Error ? e.message : "No se pudo completar. Inténtalo de nuevo.");
    }
    setBusy(false);
  }

  return (
    <section className={styles.actionsBox} aria-label="Acciones">
      <div className={styles.actions}>
        {state === "por-aprobar" && canApprove ? (
          <button type="button" className={styles.primary} aria-expanded={panel === "aprobar"} onClick={() => open("aprobar")}>
            Aprobar
          </button>
        ) : null}
        <button type="button" className={styles.secondary} aria-expanded={panel === "adjuntar"} onClick={() => open("adjuntar")}>
          {expense ? "Agregar recibo" : "Agregar comprobante"}
        </button>
        <Link className={styles.secondary} href={`/admin/finanzas/registrar?corregir=${id}`}>
          Corregir
        </Link>
        <button type="button" className={styles.secondary} aria-expanded={panel === "anular"} onClick={() => open("anular")}>
          Anular
        </button>
      </div>

      {panel === "aprobar" || panel === "anular" ? (
        <div className={styles.actionPanel}>
          <label className={styles.field}>
            <span>{panel === "aprobar" ? "Motivo (opcional)" : "¿Por qué se anula?"}</span>
            <input type="text" maxLength={300} value={text} onChange={(e) => setText(e.currentTarget.value)} />
            {panel === "anular" ? <small>No se borra: deja de contar en los saldos y queda en el historial con tu nombre.</small> : null}
          </label>
          <button type="button" className={styles.primary} disabled={busy} onClick={() => void run(panel, panel === "aprobar" ? { note: text } : { reason: text })}>
            {busy ? "Un momento…" : panel === "aprobar" ? "Confirmar aprobación" : "Anular movimiento"}
          </button>
        </div>
      ) : null}
      {panel === "adjuntar" ? (
        <div className={styles.actionPanel}>
          <ReceiptPicker receipts={receipts} onChange={setReceipts} onBusy={setBusy} />
          {receipts.length > 0 ? (
            <button type="button" className={styles.primary} disabled={busy} onClick={() => void run("adjuntar", { documents: receipts.map((r) => r.id), allowRepeated: repeated })}>
              {busy ? "Un momento…" : repeated ? "Agregarlo de todos modos" : "Agregar al movimiento"}
            </button>
          ) : null}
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
