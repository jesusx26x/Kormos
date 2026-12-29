import shared from "../admin.module.css";

const STATES: Record<string, { label: string; tone: string }> = {
  "por-aprobar": { label: "Por aprobar", tone: "order" },
  aprobado: { label: "Aprobado", tone: "ok" },
  confirmado: { label: "Confirmado", tone: "ok" },
  anulado: { label: "Anulado", tone: "out" },
};

export function StatePill({ state }: { state: string }) {
  const s = STATES[state];
  return s ? (
    <span className={shared.pill} data-tone={s.tone}>
      {s.label}
    </span>
  ) : null;
}
