"use client";

import { useState, type KeyboardEvent } from "react";
import styles from "./admin.module.css";

// Piezas que comparten la verificación en dos pasos y los avisos al celular

type AskProps = {
  /** Qué se escribe: el código del celular o la contraseña de quien está usando el panel */
  kind: "code" | "password";
  submit: string;
  busy: boolean;
  /** Pide además el código de los dos pasos */
  withCode?: boolean;
  onSubmit: (value: string, code: string) => void;
  onCancel: () => void;
};

export function Ask({ kind, submit, busy, withCode, onSubmit, onCancel }: AskProps) {
  const [value, setValue] = useState("");
  const [code, setCode] = useState("");
  const ready = Boolean(value.trim() && (!withCode || code.trim()));
  const send = () => {
    if (!busy && ready) onSubmit(value, code);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    send();
  };
  return (
    // No es un <form>: la tarjeta ya está dentro del formulario de la cuenta
    <div className={styles.codeRow}>
      <label className={styles.field}>
        <span>{kind === "code" ? "Código" : "Tu contraseña"}</span>
        <input
          type={kind === "code" ? "text" : "password"}
          autoComplete={kind === "code" ? "one-time-code" : "current-password"}
          spellCheck={false}
          maxLength={kind === "code" ? 16 : 200}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={onKeyDown}
        />
      </label>
      {withCode ? (
        <label className={styles.field}>
          <span>Código de tu aplicación</span>
          <input type="text" autoComplete="one-time-code" spellCheck={false} maxLength={16} value={code} onChange={(e) => setCode(e.target.value)} onKeyDown={onKeyDown} />
        </label>
      ) : null}
      <button type="button" className={styles.notifyButton} disabled={busy || !ready} onClick={send}>
        {busy ? "Un momento…" : submit}
      </button>
      <button type="button" className={styles.linkButton} onClick={onCancel}>
        Cancelar
      </button>
    </div>
  );
}

export const ErrorLine = ({ error }: { error: string | null }) =>
  error ? (
    <p className={styles.formError} role="alert">
      {error}
    </p>
  ) : null;

/** Ejecuta una acción a la vez y guarda su mensaje de error. */
export function useAction() {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo completar. Inténtalo de nuevo.");
    }
    setBusy(false);
  }
  return { error, busy, run, clear: () => setError(null) };
}
