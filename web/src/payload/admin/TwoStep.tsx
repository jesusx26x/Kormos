"use client";

import { toast, useAuth, useDocumentInfo, useField } from "@payloadcms/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { canManageFinance, isDirection, needsTwoStep } from "../roles";
import styles from "./admin.module.css";

async function post<T>(path: string, body: { code?: string; password?: string } = {}): Promise<T> {
  const res = await fetch(`/api/usuarios/${path}`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.errors?.[0]?.message ?? "No se pudo completar. Inténtalo de nuevo.");
  return data as T;
}

/** Tarjeta de la verificación en dos pasos en "Tu cuenta" y en la ficha de cada usuario. */
export function TwoStepField() {
  const { id } = useDocumentInfo();
  const { user } = useAuth();
  const { value } = useField<boolean>({ path: "twoStepEnabled" });
  if (!id || !user) return null;
  return (
    <section className={styles.notify} aria-labelledby="dos-pasos">
      <h3 id="dos-pasos" className={styles.readyTitle}>
        Verificación en dos pasos
      </h3>
      {String(user.id) === String(id) ? <OwnTwoStep active={Boolean(value)} /> : <OtherTwoStep id={id} active={Boolean(value)} />}
    </section>
  );
}

type AskProps = {
  /** Qué se escribe: el código del celular o la contraseña de quien está usando el panel */
  kind: "code" | "password";
  submit: string;
  busy: boolean;
  onSubmit: (value: string) => void;
  onCancel: () => void;
};

function Ask({ kind, submit, busy, onSubmit, onCancel }: AskProps) {
  const [value, setValue] = useState("");
  const send = () => {
    if (!busy && value.trim()) onSubmit(value);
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
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            send();
          }}
        />
      </label>
      <button type="button" className={styles.notifyButton} disabled={busy || !value.trim()} onClick={send}>
        {busy ? "Un momento…" : submit}
      </button>
      <button type="button" className={styles.linkButton} onClick={onCancel}>
        Cancelar
      </button>
    </div>
  );
}

const ErrorLine = ({ error }: { error: string | null }) =>
  error ? (
    <p className={styles.formError} role="alert">
      {error}
    </p>
  ) : null;

/** Ejecuta una acción a la vez y guarda su mensaje de error. */
function useAction() {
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

function OwnTwoStep({ active: initial }: { active: boolean }) {
  const { user, refreshCookieAsync } = useAuth();
  const router = useRouter();
  const [active, setActive] = useState(initial);
  const [setup, setSetup] = useState<{ secret: string; qr: string } | null>(null);
  const [recovery, setRecovery] = useState<string[] | null>(null);
  const [asking, setAsking] = useState(false);
  const { error, busy, run, clear } = useAction();
  const cancel = () => {
    setAsking(false);
    setSetup(null);
    clear();
  };

  const refresh = async () => {
    await refreshCookieAsync();
    router.refresh();
  };

  if (recovery) {
    return (
      <>
        <p>
          <strong>Quedó activa.</strong> Guarda estos códigos en un lugar seguro, fuera del celular. Cada uno sirve una vez, para entrar si pierdes el celular.{" "}
          <strong>No se vuelven a mostrar.</strong>
        </p>
        <ul className={styles.recovery}>
          {recovery.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        <div className={styles.codeRow}>
          <button
            type="button"
            className={styles.notifyButton}
            onClick={() =>
              navigator.clipboard
                .writeText(recovery.join("\n"))
                .then(() => toast.success("Códigos copiados."))
                .catch(() => toast.error("No se pudieron copiar. Anótalos a mano."))
            }
          >
            Copiar
          </button>
          <button
            type="button"
            className={styles.linkButton}
            onClick={() => {
              setRecovery(null);
              void refresh();
            }}
          >
            Ya los guardé
          </button>
        </div>
      </>
    );
  }

  if (setup) {
    return (
      <>
        <ol className={styles.steps}>
          <li>Instala una aplicación de códigos en tu celular, como Google Authenticator o Microsoft Authenticator.</li>
          <li>Escanea este código con la aplicación.</li>
          <li>Escribe aquí el número de 6 dígitos que aparece.</li>
        </ol>
        {/* eslint-disable-next-line @next/next/no-img-element -- imagen en línea, no hay nada que optimizar */}
        <img src={setup.qr} alt="Código QR para la aplicación de códigos" width={220} height={220} className={styles.qr} />
        <p className={styles.readyHint}>
          ¿Estás en el mismo celular? Copia esta clave en la aplicación: <code className={styles.secret}>{setup.secret}</code>
        </p>
        <Ask
          kind="code"
          submit="Activar"
          busy={busy}
          onCancel={cancel}
          onSubmit={(code) =>
            void run(async () => {
              const { codes } = await post<{ codes: string[] }>("dos-pasos/activar", { code });
              setSetup(null);
              setActive(true);
              setRecovery(codes);
            })
          }
        />
        <ErrorLine error={error} />
      </>
    );
  }

  if (active) {
    return (
      <>
        <p className={styles.readyHint}>Activa. Al entrar se pide tu contraseña y un código de tu celular.</p>
        {asking ? (
          <Ask
            kind="code"
            submit="Desactivar"
            busy={busy}
            onCancel={cancel}
            onSubmit={(code) =>
              void run(async () => {
                await post("dos-pasos/desactivar", { code });
                setAsking(false);
                setActive(false);
                toast.success("Verificación desactivada.");
                await refresh();
              })
            }
          />
        ) : (
          <button type="button" className={styles.linkButton} onClick={() => setAsking(true)}>
            Desactivar
          </button>
        )}
        <ErrorLine error={error} />
      </>
    );
  }

  return (
    <>
      <p className={styles.readyHint}>
        Protege tu cuenta aunque alguien descubra tu contraseña: al entrar se pide también un código de tu celular.
        {needsTwoStep(user) ? " Con tu rol, hace falta para ver las finanzas." : ""}
      </p>
      {asking ? (
        <Ask
          kind="password"
          submit="Continuar"
          busy={busy}
          onCancel={cancel}
          onSubmit={(password) =>
            void run(async () => {
              setSetup(await post("dos-pasos/iniciar", { password }));
              setAsking(false);
            })
          }
        />
      ) : (
        <button type="button" className={styles.notifyButton} onClick={() => setAsking(true)}>
          Activar
        </button>
      )}
      <ErrorLine error={error} />
    </>
  );
}

function OtherTwoStep({ id, active }: { id: number | string; active: boolean }) {
  const { user } = useAuth();
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const { error, busy, run, clear } = useAction();
  if (!active) return <p className={styles.readyHint}>Sin activar. Cada persona la activa desde su cuenta.</p>;
  if (!isDirection(user) || !canManageFinance(user)) return <p className={styles.readyHint}>Activa.</p>;
  if (!asking) {
    return (
      <>
        <p className={styles.readyHint}>Activa.</p>
        <button type="button" className={styles.notifyButton} onClick={() => setAsking(true)}>
          Perdió el celular: quitarla
        </button>
      </>
    );
  }
  return (
    <>
      <p>
        <strong>¿Quitar la verificación en dos pasos?</strong> Hazlo solo si confirmaste en persona o por llamada que es quien dice ser. Se cierran sus sesiones y tendrá que activarla de nuevo para ver las
        finanzas.
      </p>
      <Ask
        kind="password"
        submit="Sí, quitarla"
        busy={busy}
        onCancel={() => {
          setAsking(false);
          clear();
        }}
        onSubmit={(password) =>
          void run(async () => {
            const { message } = await post<{ message: string }>(`${id}/dos-pasos/restablecer`, { password });
            setAsking(false);
            toast.success(message);
            router.refresh();
          })
        }
      />
      <ErrorLine error={error} />
    </>
  );
}
