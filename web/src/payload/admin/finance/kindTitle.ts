import { KINDS, type Kind } from "../../finance/ledger";

export const kindTitle = (kind: Kind, correcting: boolean) => (correcting ? `Corregir ${KINDS[kind].label.toLowerCase()}` : KINDS[kind].action);
