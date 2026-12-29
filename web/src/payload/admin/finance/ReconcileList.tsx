"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { formatMoney, type Currency } from "../../finance/money";
import { messageOf, postReconcile } from "./client";
import styles from "./finance.module.css";

export type ReconcileLine = { key: string; movement: number; title: string; detail: string; native: number; checkedBy: string | null };

export function ReconcileList({ account, currency, lines }: { account: number; currency: Currency; lines: ReconcileLine[] }) {
  const router = useRouter();
  // Se marca al tocar; si no se pudo guardar, vuelve a como estaba
  const [changed, setChanged] = useState<Record<number, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [refreshing, refresh] = useTransition();
  const isChecked = (l: ReconcileLine) => changed[l.movement] ?? Boolean(l.checkedBy);
  const left = lines.filter((l) => !isChecked(l));

  async function mark(movements: number[], checked: boolean) {
    const set = (value: boolean) => setChanged((c) => ({ ...c, ...Object.fromEntries(movements.map((m) => [m, value])) }));
    set(checked);
    setError(null);
    try {
      await postReconcile({ account, movements, checked });
      refresh(() => router.refresh());
    } catch (e) {
      set(!checked);
      setError(messageOf(e));
    }
  }

  return (
    <>
      <div className={styles.monthHead}>
        <p className={styles.reportTotal} role="status">
          {left.length === 0 ? "Todo encontrado en el banco" : left.length === 1 ? "Falta 1 por encontrar" : `Faltan ${left.length} por encontrar`}
        </p>
        {left.length > 1 ? (
          <button type="button" className={styles.secondary} disabled={refreshing} onClick={() => void mark([...new Set(left.map((l) => l.movement))], true)}>
            Marcar los {left.length}
          </button>
        ) : null}
      </div>
      {error ? (
        <p className={styles.error} role="alert">
          {error}
        </p>
      ) : null}
      <ul className={styles.movements}>
        {lines.map((l) => (
          <li key={l.key}>
            <label className={styles.found}>
              <input type="checkbox" checked={isChecked(l)} onChange={(e) => void mark([l.movement], e.currentTarget.checked)} aria-label={`Encontrado en el banco: ${l.title}, ${formatMoney(Math.abs(l.native), currency)}`} />
            </label>
            <Link href={`/admin/collections/movimientos/${l.movement}`}>
              <span>
                <strong>{l.title}</strong>
                <small>{l.detail}</small>
              </span>
              <span className={styles.amount}>
                {l.native > 0 ? "+ " : "− "}
                {formatMoney(Math.abs(l.native), currency)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
