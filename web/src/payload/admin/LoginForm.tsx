"use client";

import Link from "next/link";
import { useEffect, useEffectEvent, useRef, useState, type FormEvent } from "react";
import { ApproveCard } from "./ApproveCard";
import styles from "./admin.module.css";
import { postUsers } from "./post";

type Waiting = { wait: string; number: string };
type Failure = { errors?: { message?: string; data?: { step?: string; phone?: Waiting } | null }[] };
const POLL_MS = 2000;

export function LoginForm({ next }: { next: string }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [askCode, setAskCode] = useState(false);
  const [phone, setPhone] = useState<Waiting | null>(null);
  const [usesPhone, setUsesPhone] = useState(false);
  const [answering, setAnswering] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const codeInput = useRef<HTMLInputElement>(null);
  const phoneTitle = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (phone) phoneTitle.current?.focus();
    else if (askCode) codeInput.current?.focus();
  }, [askCode, phone]);

  // El aviso se tocó en este mismo celular: se responde aquí, sin perder esta pantalla
  useEffect(() => {
    const worker = navigator.serviceWorker;
    if (!worker) return;
    const onMessage = (e: MessageEvent<{ approval?: string }>) => e.data?.approval && setAnswering(e.data.approval);
    worker.addEventListener("message", onMessage);
    worker.startMessages();
    return () => worker.removeEventListener("message", onMessage);
  }, []);

  async function enter(extra: { code?: string; wait?: string }) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/usuarios/login", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password, ...extra }),
      });
      if (res.ok) {
        // Carga completa: el panel arranca ya con la sesión
        window.location.assign(next);
        return;
      }
      const failure = ((await res.json().catch(() => ({}))) as Failure).errors?.[0];
      const needsCode = failure?.data?.step === "code";
      // Al pedir el código por primera vez no hay ningún error que mostrar
      if (!needsCode || extra.code || extra.wait) setError(failure?.message ?? "No se pudo entrar. Inténtalo de nuevo.");
      else if (askCode && !failure?.data?.phone) setError("No se pudo enviar otro aviso. Escribe el código de tu aplicación.");
      setAskCode(needsCode);
      setPhone(failure?.data?.phone ?? null);
      if (failure?.data?.phone) setUsesPhone(true);
      setCode("");
    } catch {
      setError("No se pudo entrar. Revisa la conexión e inténtalo de nuevo.");
    }
    setBusy(false);
  }

  const onAnswer = useEffectEvent((status: string, wait: string) => {
    if (status === "aprobada") return void enter({ wait });
    setPhone(null);
    setError(status === "rechazada" ? "La entrada se rechazó desde el celular." : "El aviso venció sin respuesta.");
  });
  useEffect(() => {
    if (!phone) return;
    let timer: ReturnType<typeof setTimeout>;
    let current = true;
    const ask = async () => {
      // Un fallo de la conexión no es una respuesta: se vuelve a preguntar
      const status = await postUsers<{ status: string }>("entrada/estado", { wait: phone.wait }).then(
        (r) => r.status,
        () => "pendiente",
      );
      if (!current) return;
      if (status === "pendiente") timer = setTimeout(ask, POLL_MS);
      else onAnswer(status, phone.wait);
    };
    timer = setTimeout(ask, POLL_MS);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [phone]);

  if (answering) return <ApproveCard key={answering} approval={answering} shown={phone?.number} onDone={phone ? () => setAnswering(null) : undefined} onBack={() => setAnswering(null)} />;

  return (
    <form
      className={styles.loginForm}
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        void enter(askCode ? { code } : {});
      }}
    >
      {phone ? null : (
        <p className={styles.loginHelp}>
          {askCode ? "Abre tu aplicación de códigos y escribe el que aparece para Grupo Arpad." : "Entra con el correo y la contraseña que te dieron."}
        </p>
      )}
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
      {phone ? (
        <div className={styles.phoneWait}>
          <p ref={phoneTitle} tabIndex={-1} className={styles.approveTitle}>
            Te enviamos un aviso al celular
          </p>
          <p className={styles.loginHelp}>Tócalo y escribe ahí este número:</p>
          <strong className={styles.phoneNumber}>{phone.number}</strong>
          <p className={styles.phoneStatus} role="status">
            {busy ? "Entrando…" : "Esperando tu respuesta…"}
          </p>
        </div>
      ) : null}
      {askCode && !phone ? (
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
      {phone ? (
        <button type="button" className={styles.linkButton} onClick={() => setPhone(null)}>
          Prefiero escribir el código
        </button>
      ) : (
        <button type="submit" className={styles.primaryButton} disabled={busy}>
          {busy ? "Entrando…" : "Iniciar sesión"}
        </button>
      )}
      {askCode ? (
        <>
          {phone || !usesPhone ? null : (
            <button type="button" className={styles.linkButton} disabled={busy} onClick={() => void enter({})}>
              Enviar otro aviso al celular
            </button>
          )}
          <button
            type="button"
            className={styles.linkButton}
            onClick={() => {
              setAskCode(false);
              setPhone(null);
              setUsesPhone(false);
              setError(null);
              setPassword("");
            }}
          >
            Volver
          </button>
        </>
      ) : (
        <Link href="/admin/forgot" prefetch={false} className={styles.linkButton}>
          ¿Olvidaste tu contraseña?
        </Link>
      )}
    </form>
  );
}
