"use client";

import { ConfirmationModal, toast, useAuth, useDocumentInfo, useField, useModal } from "@payloadcms/ui";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { canManageFinance, isDirection, needsTwoStep } from "../roles";
import styles from "./admin.module.css";

const MODAL = "quitar-dos-pasos";

async function post<T>(path: string, code?: string): Promise<T> {
  const res = await fetch(`/api/usuarios/${path}`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code }),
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

function OwnTwoStep({ active: initial }: { active: boolean }) {
  const { user, refreshCookieAsync } = useAuth();
  const router = useRouter();
  const [active, setActive] = useState(initial);
  const [setup, setSetup] = useState<{ secret: string; qr: string } | null>(null);
  const [recovery, setRecovery] = useState<string[] | null>(null);
  const [turningOff, setTurningOff] = useState(false);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await action();
      setCode("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "No se pudo completar. Inténtalo de nuevo.");
    }
    setBusy(false);
  }

  const refresh = async () => {
    await refreshCookieAsync();
    router.refresh();
  };

  const codeForm = (label: string, onSubmit: () => Promise<void>, onCancel: () => void) => (
    // No es un <form>: la tarjeta ya está dentro del formulario de la cuenta
    <div className={styles.codeRow}>
      <label className={styles.field}>
        <span>Código</span>
        <input
          type="text"
          autoComplete="one-time-code"
          spellCheck={false}
          maxLength={16}
          value={code}
          onChange={(e: FormEvent<HTMLInputElement>) => setCode(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            void run(onSubmit);
          }}
        />
      </label>
      <button type="button" className={styles.notifyButton} disabled={busy || !code.trim()} onClick={() => void run(onSubmit)}>
        {busy ? "Un momento…" : label}
      </button>
      <button type="button" className={styles.linkButton} onClick={onCancel}>
        Cancelar
      </button>
    </div>
  );

  const errorLine = error ? (
    <p className={styles.formError} role="alert">
      {error}
    </p>
  ) : null;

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
        {codeForm(
          "Activar",
          async () => {
            const { codes } = await post<{ codes: string[] }>("dos-pasos/activar", code);
            setSetup(null);
            setActive(true);
            setRecovery(codes);
          },
          () => setSetup(null),
        )}
        {errorLine}
      </>
    );
  }

  if (active) {
    return (
      <>
        <p className={styles.readyHint}>Activa. Al entrar se pide tu contraseña y un código de tu celular.</p>
        {turningOff ? (
          codeForm(
            "Desactivar",
            async () => {
              await post("dos-pasos/desactivar", code);
              setTurningOff(false);
              setActive(false);
              toast.success("Verificación desactivada.");
              await refresh();
            },
            () => setTurningOff(false),
          )
        ) : (
          <button type="button" className={styles.linkButton} onClick={() => setTurningOff(true)}>
            Desactivar
          </button>
        )}
        {errorLine}
      </>
    );
  }

  return (
    <>
      <p className={styles.readyHint}>
        Protege tu cuenta aunque alguien descubra tu contraseña: al entrar se pide también un código de tu celular.
        {needsTwoStep(user) ? " Con tu rol, hace falta para ver las finanzas." : ""}
      </p>
      <button type="button" className={styles.notifyButton} disabled={busy} onClick={() => void run(async () => setSetup(await post("dos-pasos/iniciar")))}>
        {busy ? "Un momento…" : "Activar"}
      </button>
      {errorLine}
    </>
  );
}

function OtherTwoStep({ id, active }: { id: number | string; active: boolean }) {
  const { user } = useAuth();
  const { openModal } = useModal();
  const router = useRouter();
  if (!active) return <p className={styles.readyHint}>Sin activar. Cada persona la activa desde su cuenta.</p>;
  return (
    <>
      <p className={styles.readyHint}>Activa.</p>
      {isDirection(user) && canManageFinance(user) ? (
        <>
          <button type="button" className={styles.notifyButton} onClick={() => openModal(MODAL)}>
            Perdió el celular: quitarla
          </button>
          <ConfirmationModal
            modalSlug={MODAL}
            heading="¿Quitar la verificación en dos pasos?"
            body="Hazlo solo si confirmaste en persona o por llamada que es quien dice ser. Se cierran sus sesiones y tendrá que activarla de nuevo para ver las finanzas."
            cancelLabel="Cancelar"
            confirmLabel="Sí, quitarla"
            confirmingLabel="Un momento…"
            onConfirm={async () => {
              try {
                const { message } = await post<{ message: string }>(`${id}/dos-pasos/restablecer`);
                toast.success(message);
                router.refresh();
              } catch (err) {
                toast.error(err instanceof Error ? err.message : "No se pudo completar.");
              }
            }}
          />
        </>
      ) : null}
    </>
  );
}
