"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import styles from "./admin.module.css";
import { postUsers } from "./post";

const onHash = (notify: () => void) => {
  window.addEventListener("hashchange", notify);
  return () => window.removeEventListener("hashchange", notify);
};

export function ApproveFromLink() {
  const approval = useSyncExternalStore(onHash, () => window.location.hash.slice(1), () => null);
  if (approval === null) return null;
  return <ApproveCard key={approval} approval={approval} />;
}

type State = { step: "loading" } | { step: "ask"; from: string } | { step: "done"; message: string; ok: boolean };

type Props = {
  approval: string;
  /** El número de la entrada que espera en esta misma pantalla, que la tarjeta tapa */
  shown?: string;
  onDone?: () => void;
  onBack?: () => void;
};

/** «¿Eres tú?»: quién está entrando, el número que hay que copiar y el botón para rechazar. */
export function ApproveCard({ approval, shown, onDone, onBack }: Props) {
  const [state, setState] = useState<State>({ step: "loading" });
  const [number, setNumber] = useState("");
  const [busy, setBusy] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    let current = true;
    postUsers<{ from: string }>("entrada/ver", { approval })
      .then(({ from }) => current && setState({ step: "ask", from }))
      .catch((err: Error) => current && setState({ step: "done", message: err.message, ok: false }));
    return () => {
      current = false;
    };
  }, [approval]);
  // Al cambiar de paso desaparece lo que tenía el foco
  useEffect(() => title.current?.focus(), [state.step]);

  async function respond(body: { number?: string; deny?: true }) {
    if (busy) return;
    setBusy(true);
    try {
      const { message } = await postUsers<{ message: string }>("entrada/responder", { approval, ...body });
      setState({ step: "done", message, ok: !body.deny });
      if (!body.deny) onDone?.();
    } catch (err) {
      setState({ step: "done", message: (err as Error).message, ok: false });
    }
    setBusy(false);
  }

  if (state.step === "loading") return <p className={styles.loginHelp}>Un momento…</p>;
  if (state.step === "done") {
    return (
      <div className={styles.loginForm}>
        <h1 ref={title} tabIndex={-1} className={styles.approveTitle}>
          {state.ok ? "Aprobado" : "No se dejó entrar"}
        </h1>
        <p className={styles.loginHelp}>{state.message}</p>
        {onBack ? (
          <button type="button" className={styles.linkButton} onClick={onBack}>
            Volver a la entrada
          </button>
        ) : null}
      </div>
    );
  }
  return (
    <form
      className={styles.loginForm}
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        void respond({ number });
      }}
    >
      <h1 ref={title} tabIndex={-1} className={styles.approveTitle}>
        ¿Eres tú quien está entrando?
      </h1>
      <p className={styles.loginHelp}>{state.from}</p>
      <label className={styles.field}>
        <span>{shown ? `Escribe el número de tu entrada: ${shown}` : "Número que ves en la otra pantalla"}</span>
        <input className={styles.approveNumber} type="text" inputMode="numeric" pattern="[0-9]{2}" maxLength={2} autoComplete="off" required value={number} onChange={(e) => setNumber(e.target.value.replace(/\D/g, ""))} />
      </label>
      <button type="submit" className={styles.primaryButton} disabled={busy}>
        {busy ? "Un momento…" : "Sí, soy yo"}
      </button>
      <button type="button" className={styles.denyButton} disabled={busy} onClick={() => void respond({ deny: true })}>
        No fui yo
      </button>
    </form>
  );
}
