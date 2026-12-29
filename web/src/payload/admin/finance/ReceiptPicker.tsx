"use client";

import { useRef, useState } from "react";
import { uploadReceipt, type Receipt } from "./client";
import styles from "./finance.module.css";

const ACCEPT = "image/jpeg,image/png,image/webp,application/pdf";

/** Recibos: cámara o archivo. Se suben al escogerlos, así guardar es inmediato. */
export function ReceiptPicker({ receipts, onChange, onBusy }: { receipts: Receipt[]; onChange: (update: (list: Receipt[]) => Receipt[]) => void; onBusy?: (busy: boolean) => void }) {
  const camera = useRef<HTMLInputElement>(null);
  const files = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState<string | null>(null);

  async function add(list: FileList | null) {
    const chosen = [...(list ?? [])];
    if (chosen.length === 0) return;
    setError(null);
    setUploading(chosen.length);
    onBusy?.(true);
    // De una en una: varias fotos a la vez se cortan con mala señal
    for (const file of chosen) {
      try {
        const receipt = await uploadReceipt(file);
        onChange((l) => (l.some((r) => r.id === receipt.id) ? l : [...l, receipt]));
      } catch (e) {
        setError(e instanceof Error ? e.message : "No se pudo subir el archivo.");
      }
      setUploading((n) => n - 1);
    }
    onBusy?.(false);
  }

  const input = (ref: typeof camera, extra: object, label: string) => (
    <input
      ref={ref}
      type="file"
      accept={ACCEPT}
      aria-label={label}
      hidden
      onChange={(e) => {
        void add(e.currentTarget.files);
        e.currentTarget.value = "";
      }}
      {...extra}
    />
  );

  return (
    <div className={styles.receipts}>
      <div className={styles.receiptButtons}>
        <button type="button" className={`${styles.secondary} ${styles.touchOnly}`} onClick={() => camera.current?.click()}>
          Tomar foto
        </button>
        <button type="button" className={styles.secondary} onClick={() => files.current?.click()}>
          Escoger archivo
        </button>
        {input(camera, { capture: "environment", accept: "image/*" }, "Tomar foto del recibo")}
        {input(files, { multiple: true }, "Escoger foto o PDF del recibo")}
        <span role="status" className={styles.muted}>
          {uploading > 0 ? "Subiendo…" : receipts.length === 0 ? "Foto o PDF. Puedes agregarlo después." : null}
        </span>
      </div>
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
      {receipts.length > 0 ? (
        <ul className={styles.receiptList}>
          {receipts.map((r) => (
            <li key={r.id}>
              <a href={r.url} target="_blank" rel="noopener noreferrer" className={styles.receipt}>
                {r.image ? (
                  // eslint-disable-next-line @next/next/no-img-element -- archivo privado: se pide con la sesión, sin pasar por el optimizador
                  <img src={r.url} alt={`Recibo ${r.name}`} />
                ) : (
                  <span>PDF</span>
                )}
              </a>
              <button type="button" className={styles.remove} aria-label={`Quitar ${r.name}`} onClick={() => onChange((l) => l.filter((x) => x.id !== r.id))}>
                ×
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
