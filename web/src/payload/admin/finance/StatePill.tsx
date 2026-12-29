import { QUOTE_STATUSES, STATUSES, type Status } from "../../finance/billing";
import shared from "../admin.module.css";

const EMITIDA = { label: "Emitida", tone: "ok" };
const STATES: Record<string, { label: string; tone: string }> = {
  "por-aprobar": { label: "Por aprobar", tone: "order" },
  aprobado: { label: "Aprobado", tone: "ok" },
  confirmado: { label: "Confirmado", tone: "ok" },
  anulado: { label: "Anulado", tone: "out" },
};

const pill = (s: { label: string; tone: string } | undefined) =>
  s ? (
    <span className={shared.pill} data-tone={s.tone}>
      {s.label}
    </span>
  ) : null;

export const StatePill = ({ state }: { state: string }) => pill(STATES[state]);
export const InvoicePill = ({ status }: { status: Status }) => pill(STATUSES[status]);
/** En la lista general solo se sabe si se emitió; lo cobrado se ve en «Por cobrar» y en su ficha. */
export const InvoiceStatePill = ({ state }: { state: string }) => pill(state === "emitida" ? EMITIDA : STATUSES[state as "borrador" | "anulada"]);
export const QuotePill = ({ status }: { status: keyof typeof QUOTE_STATUSES }) => pill(QUOTE_STATUSES[status]);
