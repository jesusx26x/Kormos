"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type FormEvent } from "react";
import styles from "./admin.module.css";

type Failure = { errors?: { message?: string; data?: { step?: string } | null }[] };

export function LoginForm({ next }: { next: string }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [askCode, setAskCode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const codeInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (askCode) codeInput.current?.focus();
  }, [askCode]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/usuarios/login", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, code: askCode ? code : undefined }),
      });
      if (res.ok) {
        // Carga completa: el panel arranca ya con la sesión
        window.location.assign(next);
        return;
      }
      const failure = ((await res.json().catch(() => ({}))) as Failure).errors?.[0];
      const needsCode = failure?.data?.step === "code";
      // Al pedir el código por primera vez no hay ningún error que mostrar
      if (!needsCode || askCode) setError(failure?.message ?? "No se pudo entrar. Inténtalo de nuevo.");
      setAskCode(needsCode);
      setCode("");
    } catch {
      setError("No se pudo entrar. Revisa la conexión e inténtalo de nuevo.");
    }
    setBusy(false);
  }

  return (
    <form className={styles.loginForm} onSubmit={submit}>
      <p className={styles.loginHelp}>
        {askCode ? "Abre tu aplicación de códigos y escribe el que aparece para Grupo Arpad." : "Entra con el correo y la contraseña que te dieron."}
      </p>
      {/* Siguen en la página al pedir el código para que el navegador pueda guardar la contraseña */}
      <div className={styles.loginFields} hidden={askCode}>
        <label className={styles.field}>
          <span>Correo</span>
          <input type="email" name="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className={styles.field}>
          <span>Contraseña</span>
          <input type="password" name="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
      </div>
      {askCode ? (
        <label className={styles.field}>
          <span>Código</span>
          <input
            ref={codeInput}
            type="text"
            name="code"
            autoComplete="one-time-code"
            autoCapitalize="characters"
            spellCheck={false}
            maxLength={16}
            required
            aria-describedby="ayuda-codigo"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
          <small id="ayuda-codigo">¿Sin el celular? Escribe uno de tus códigos de recuperación.</small>
        </label>
      ) : null}
      {error ? (
        <p className={styles.formError} role="alert">
          {error}
        </p>
      ) : null}
      <button type="submit" className={styles.primaryButton} disabled={busy}>
        {busy ? "Entrando…" : "Iniciar sesión"}
      </button>
      {askCode ? (
        <button
          type="button"
          className={styles.linkButton}
          onClick={() => {
            setAskCode(false);
            setError(null);
            setPassword("");
          }}
        >
          Volver
        </button>
      ) : (
        <Link href="/admin/forgot" prefetch={false} className={styles.linkButton}>
          ¿Olvidaste tu contraseña?
        </Link>
      )}
    </form>
  );
}
