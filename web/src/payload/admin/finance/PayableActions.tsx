"use client";

import { toast } from "@payloadcms/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { messageOf, postPayable, RequestError, type Receipt } from "./client";
import { ReceiptPicker } from "./ReceiptPicker";
import styles from "./finance.module.css";

export function PayableActions({ id, left, paid }: { id: number; left: number; paid: number }) {
  const router = useRouter();
  const [panel, setPanel] = useState<"anular" | "adjuntar" | null>(null);
  const [reason, setReason] = useState("");
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [repeated, setRepeated] = useState(false);

  const open = (next: typeof panel) => {
    setPanel(panel === next ? null : next);
    setError(null);
    setRepeated(false);
  };
  async function run(action: string, body: object) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const { message } = await postPayable<{ message: string }>(`${id}/${action}`, body);
      toast.success(message);
      setPanel(null);
      setReceipts([]);
      router.refresh();
    } catch (e) {
      setRepeated(e instanceof RequestError && e.code === "recibo-repetido");
      setError(messageOf(e));
    }
    setBusy(false);
  }

  return (
    <section className={styles.actionsBox} aria-label="Acciones">
      <div className={styles.actions}>
        {left > 0 ? (
          <Link className={styles.primary} href={`/admin/finanzas/registrar?tipo=gasto&por-pagar=${id}`}>
            Registrar pago
          </Link>
        ) : null}
        <button type="button" className={styles.secondary} aria-expanded={panel === "adjuntar"} onClick={() => open("adjuntar")}>
          Agregar archivo
        </button>
        <Link className={styles.secondary} href={`/admin/finanzas/cuenta-por-pagar?id=${id}`}>
          Cambiar
        </Link>
        {paid > 0 ? null : (
          <button type="button" className={styles.secondary} aria-expanded={panel === "anular"} onClick={() => open("anular")}>
            Anular
          </button>
        )}
      </div>
      {panel === "anular" ? (
        <div className={styles.actionPanel}>
          <label className={styles.field}>
            <span>¿Por qué se anula?</span>
            <input type="text" maxLength={300} value={reason} onChange={(e) => setReason(e.currentTarget.value)} />
            <small>No se borra: deja de contar y queda en el historial con tu nombre.</small>
          </label>
          <button type="button" className={styles.primary} disabled={busy} onClick={() => void run("anular", { reason })}>
            {busy ? "Un momento…" : "Anular cuenta"}
          </button>
        </div>
      ) : null}
      {panel === "adjuntar" ? (
        <div className={styles.actionPanel}>
          <ReceiptPicker receipts={receipts} onChange={setReceipts} onBusy={setBusy} />
          {receipts.length > 0 ? (
            <button type="button" className={styles.primary} disabled={busy} onClick={() => void run("adjuntar", { documents: receipts.map((r) => r.id), allowRepeated: repeated })}>
              {busy ? "Un momento…" : repeated ? "Agregarlo de todos modos" : "Agregar a la cuenta"}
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
