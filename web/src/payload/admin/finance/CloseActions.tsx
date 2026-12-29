"use client";

import { toast } from "@payloadcms/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { messageOf, postClosing } from "./client";
import styles from "./finance.module.css";

function useAction() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(path: string, body: object) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      toast.success((await postClosing(path, body)).message);
      router.refresh();
    } catch (e) {
      setError(messageOf(e));
    }
    setBusy(false);
  }
  return { busy, error, run };
}
const Problem = ({ text }: { text: string | null }) =>
  text ? (
    <p className={styles.error} role="alert">
      {text}
    </p>
  ) : null;

export function CloseButton({ company, month, title }: { company: number; month: string; title: string }) {
  const { busy, error, run } = useAction();
  return (
    <div className={styles.actionsBox}>
      <div className={styles.actions}>
        <button type="button" className={styles.primary} disabled={busy} onClick={() => void run("cerrar", { company, month })}>
          {busy ? "Cerrando…" : `Cerrar ${title}`}
        </button>
      </div>
      <Problem text={error} />
    </div>
  );
}

export function ReopenButton({ id, title }: { id: number; title: string }) {
  const { busy, error, run } = useAction();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  return (
    <div className={styles.actionsBox}>
      <div className={styles.actions}>
        <button type="button" className={styles.secondary} aria-expanded={open} onClick={() => setOpen(!open)}>
          Reabrir {title}
        </button>
      </div>
      {open ? (
        <div className={styles.actionPanel}>
          <label className={styles.field}>
            <span>¿Por qué se reabre?</span>
            <input type="text" maxLength={300} value={reason} onChange={(e) => setReason(e.currentTarget.value)} />
            <small>Queda en el historial con tu nombre. El PDF anterior se conserva.</small>
          </label>
          <button type="button" className={styles.primary} disabled={busy} onClick={() => void run(`${id}/reabrir`, { reason })}>
            {busy ? "Un momento…" : "Reabrir el mes"}
          </button>
        </div>
      ) : null}
      <Problem text={error} />
    </div>
  );
}
