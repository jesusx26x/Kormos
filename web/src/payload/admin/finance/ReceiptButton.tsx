"use client";

import { toast } from "@payloadcms/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { messageOf, postMovement } from "./client";
import styles from "./finance.module.css";

export function ReceiptButton({ id }: { id: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className={styles.actionPanel}>
      <p className={styles.muted}>Para darle al cliente: lleva número y, si es de una factura, lo que queda pendiente.</p>
      <button
        type="button"
        className={styles.primary}
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            toast.success((await postMovement<{ message: string }>(`${id}/recibo`, {})).message);
            router.refresh();
          } catch (e) {
            setError(messageOf(e));
          }
          setBusy(false);
        }}
      >
        {busy ? "Un momento…" : "Hacer recibo de pago"}
      </button>
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
