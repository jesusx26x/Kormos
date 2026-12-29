"use client";

import { toast } from "@payloadcms/ui";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { messageOf, postBill, postMovement } from "./client";
import styles from "./finance.module.css";

const noSubscribe = () => () => {};
const canShareFiles = () => typeof navigator !== "undefined" && Boolean(navigator.canShare?.({ files: [new File([""], "a.pdf", { type: "application/pdf" })] }));

type Props = { url: string; name: string; email: string; send: { bill: "cotizaciones" | "facturas"; id: number } | { movement: number } };

/** Abrir, descargar, compartir o enviar un PDF ya guardado: siempre el mismo archivo. */
export function DocumentActions({ url, name, email, send }: Props) {
  const router = useRouter();
  // Compartir (WhatsApp, correo del teléfono…) solo existe en algunos navegadores
  const shareable = useSyncExternalStore(noSubscribe, canShareFiles, () => false);
  const [mailing, setMailing] = useState(false);
  const [to, setTo] = useState(email);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      // Cerrar la ventana de compartir no es un error
      if (!(e instanceof DOMException && e.name === "AbortError")) setError(messageOf(e));
    }
    setBusy(false);
  }
  const share = () =>
    run(async () => {
      const res = await fetch(url, { credentials: "include" });
      if (!res.ok) throw new Error("No se pudo abrir el PDF. Inténtalo de nuevo.");
      await navigator.share({ files: [new File([await res.blob()], name, { type: "application/pdf" })], title: name });
    });
  const mail = () =>
    run(async () => {
      const { message } = "bill" in send ? await postBill<{ message: string }>(send.bill, `${send.id}/enviar`, { to }) : await postMovement<{ message: string }>(`${send.movement}/enviar-recibo`, { to });
      toast.success(message);
      setMailing(false);
      router.refresh();
    });

  return (
    <div className={styles.actionsBox}>
      <div className={styles.actions}>
        <a className={styles.secondary} href={url} target="_blank" rel="noopener noreferrer">
          Abrir o imprimir
        </a>
        <a className={styles.secondary} href={url} download={name}>
          Descargar PDF
        </a>
        {shareable ? (
          <button type="button" className={styles.secondary} disabled={busy} onClick={() => void share()}>
            Compartir
          </button>
        ) : null}
        <button type="button" className={styles.secondary} aria-expanded={mailing} onClick={() => setMailing(!mailing)}>
          Enviar por correo
        </button>
      </div>
      {mailing ? (
        <form
          className={styles.actionPanel}
          onSubmit={(e) => {
            e.preventDefault();
            void mail();
          }}
        >
          <label className={styles.field}>
            <span>Correo del cliente</span>
            <input type="email" required autoComplete="off" maxLength={200} value={to} onChange={(e) => setTo(e.currentTarget.value)} />
            <small>Recibe el PDF adjunto. Si responde, le llega a la empresa.</small>
          </label>
          <button type="submit" className={styles.primary} disabled={busy}>
            {busy ? "Enviando…" : "Enviar"}
          </button>
        </form>
      ) : null}
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
