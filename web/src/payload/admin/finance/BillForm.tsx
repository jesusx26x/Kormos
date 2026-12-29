"use client";

import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { computeBill, schedule, validPercent, type DiscountType } from "../../finance/billing";
import { CURRENCIES, formatAmount, formatMoney, parseAmount, type Currency } from "../../finance/money";
import { messageOf, postBill } from "./client";
import styles from "./finance.module.css";

export type BillKind = "cotizaciones" | "facturas";
export type BillInitial = {
  id: number;
  company: number | null;
  project: number | null;
  client: string;
  concept: string;
  currency: Currency;
  lines: { description: string; quantity: number; unitPrice: number }[];
  discountType: DiscountType;
  discountValue: number;
  depositPercent: number | null;
  date: string;
  dueDate: string;
  terms: string;
  notes: string;
  deliveryTime: string;
};
type Props = {
  kind: BillKind;
  /** La cotización aprobada que se factura */
  quote?: { id: number; number: string; left: string };
  mode: "nueva" | "editar" | "copiar" | "corregir";
  initial?: BillInitial;
  today: string;
  /** La empresa en la que se estaba trabajando */
  company: number | null;
  companies: { id: number; name: string; depositPercent: number | null }[];
  /** Hasta cuándo vale una cotización si nadie escribe otra fecha */
  validUntil: string;
  clients: { id: number; name: string; phone: string; address: string }[];
  projects: { id: number; name: string; company: number; client: number | null; depositPercent: number | null }[];
};
type Row = { key: number; description: string; quantity: string; price: string };

const str = (n: number | null | undefined) => (n ? String(n) : "");
const emptyRow = (key: number): Row => ({ key, description: "", quantity: "1", price: "" });
/** "2.5" → 2.5. Se escribe con punto, igual que los montos. */
const parseNumber = (text: string) => (/^\d+(\.\d+)?$/.test(text.trim().replaceAll(",", "")) ? Number(text.trim().replaceAll(",", "")) : NaN);

export function BillForm({ kind, quote, mode, initial, today, validUntil, company: inUse, companies, clients, projects }: Props) {
  const router = useRouter();
  const isQuote = kind === "cotizaciones";
  const [key] = useState(() => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : ""));
  const nextKey = useRef((initial?.lines.length ?? 1) + 1);
  const [company, setCompany] = useState(initial ? str(initial.company) : companies.length === 1 ? str(companies[0].id) : str(inUse));
  const [project, setProject] = useState(str(initial?.project));
  const [client, setClient] = useState(initial?.client ?? "");
  const [concept, setConcept] = useState(initial?.concept ?? "");
  const [currency, setCurrency] = useState<Currency>(initial?.currency ?? "DOP");
  const [rows, setRows] = useState<Row[]>(() => initial?.lines.map((l, i) => ({ key: i + 1, description: l.description, quantity: String(l.quantity), price: formatAmount(l.unitPrice) })) ?? [emptyRow(1)]);
  const [discountType, setDiscountType] = useState<DiscountType>(initial?.discountType ?? "monto");
  const [discount, setDiscount] = useState(!initial?.discountValue ? "" : initial.discountType === "monto" ? formatAmount(initial.discountValue) : String(initial.discountValue));
  // Vacío hasta que alguien lo escriba: mientras tanto vale el del proyecto o la empresa
  const [ownDeposit, setOwnDeposit] = useState<string | null>(initial ? str(initial.depositPercent) : null);
  const [date, setDate] = useState(initial?.date ?? "");
  const [dueDate, setDueDate] = useState(initial?.dueDate || (isQuote && mode !== "editar" ? validUntil : ""));
  const [terms, setTerms] = useState(initial?.terms ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [deliveryTime, setDeliveryTime] = useState(initial?.deliveryTime ?? "");
  // Vacíos hasta que alguien los escriba: mientras tanto se ven los de la ficha del cliente
  const [phone, setPhone] = useState<string | null>(null);
  const [address, setAddress] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const known = clients.find((c) => c.name.trim().toLocaleLowerCase("es") === client.trim().toLocaleLowerCase("es"));
  const ofCompany = projects.filter((p) => String(p.company) === company);
  const chosen = ofCompany.find((p) => String(p.id) === project);
  const deposit = ownDeposit ?? str(chosen?.depositPercent ?? companies.find((c) => String(c.id) === company)?.depositPercent);
  const percent = deposit ? parseNumber(deposit) : null;
  const discountValue = !discount ? 0 : discountType === "monto" ? (parseAmount(discount) ?? NaN) : parseNumber(discount);

  const lines = useMemo(() => rows.map((r) => ({ description: r.description, quantity: parseNumber(r.quantity), unitPrice: parseAmount(r.price) ?? NaN })), [rows]);
  const bill = useMemo(() => computeBill(lines, discountType, discountValue), [lines, discountType, discountValue]);
  /** Mientras se escribe se suma lo que ya está completo, sin avisos. */
  const partial = useMemo(() => {
    const ready = lines.filter((l) => l.quantity > 0 && l.unitPrice > 0).map((l) => ({ ...l, description: "x" }));
    const result = computeBill(ready, discountType, Number.isNaN(discountValue) ? 0 : discountValue);
    return typeof result === "string" ? null : result;
  }, [lines, discountType, discountValue]);
  const amountOf = (i: number) => {
    const one = computeBill([{ ...lines[i], description: "x" }], "monto", 0);
    return typeof one === "string" ? null : one.total;
  };

  const editRow = (k: number, change: Partial<Row>) => setRows((list) => list.map((r) => (r.key === k ? { ...r, ...change } : r)));
  function chooseProject(id: string) {
    setProject(id);
    const owner = projects.find((p) => String(p.id) === id)?.client;
    if (owner && !client.trim()) setClient(clients.find((c) => c.id === owner)?.name ?? "");
  }

  function missing(): string | null {
    if (!company) return "Escoge la empresa.";
    if (!client.trim()) return "Escribe el nombre del cliente.";
    if (!concept.trim()) return "Escribe el concepto.";
    if (typeof bill === "string") return bill;
    if (percent !== null && percent !== 0 && !validPercent(percent)) return "El anticipo va de 0 a 100 %, con hasta 2 decimales.";
    if (dueDate && dueDate < (date || today)) return isQuote ? "La validez no puede terminar antes de la fecha." : "El vencimiento no puede ser antes de la fecha.";
    if (mode === "corregir" && reason.trim().length < 4) return "Escribe el motivo de la corrección: queda en el historial.";
    return null;
  }
  async function save() {
    if (busy) return;
    const problem = missing();
    setError(problem);
    if (problem) return;
    setBusy(true);
    try {
      const path = mode === "editar" ? `${initial!.id}/guardar` : mode === "corregir" ? `${initial!.id}/corregir` : "guardar";
      const { id } = await postBill<{ id: number }>(kind, path, {
        company: Number(company),
        project: project ? Number(project) : null,
        client,
        concept,
        currency,
        lines,
        discountType,
        discountValue,
        depositPercent: percent || null,
        date,
        dueDate,
        terms,
        notes,
        deliveryTime,
        clientPhone: phone,
        clientAddress: address,
        quote: quote?.id ?? null,
        reason,
        clientKey: key,
      });
      router.push(`/admin/collections/${kind}/${id}`);
      router.refresh();
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  }

  const symbol = CURRENCIES[currency].symbol;
  return (
    <form
      className={styles.form}
      noValidate
      onChange={() => setError(null)}
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        void save();
      }}
    >
      {quote ? (
        <p className={styles.notice}>
          De la cotización {quote.number}. Quedan {quote.left} por facturar.
        </p>
      ) : null}
      <fieldset className={styles.pills}>
        <legend>{isQuote ? "Empresa que cotiza" : "Empresa que cobra"}</legend>
        <div>
          {companies.map((c) => (
            <label key={c.id}>
              <input
                type="radio"
                name={`empresa-${key}`}
                checked={company === String(c.id)}
                disabled={Boolean(quote) && company !== String(c.id)}
                onChange={() => {
                  setCompany(String(c.id));
                  if (!projects.some((p) => String(p.id) === project && p.company === c.id)) setProject("");
                }}
              />
              <span>{c.name}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className={styles.pair}>
        <label className={styles.field}>
          <span>Proyecto</span>
          <select value={project} onChange={(e) => chooseProject(e.currentTarget.value)}>
            <option value="">Sin proyecto</option>
            {ofCompany.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.field}>
          <span>Cliente</span>
          <input type="text" list={`clientes-${key}`} maxLength={120} autoComplete="off" value={client} onChange={(e) => setClient(e.currentTarget.value)} />
          <small>Si es nuevo, se crea su ficha.</small>
        </label>
        <datalist id={`clientes-${key}`}>
          {clients.map((c) => (
            <option key={c.id} value={c.name} />
          ))}
        </datalist>
      </div>
      {isQuote ? (
        <div className={styles.pair}>
          <label className={styles.field}>
            <span>Teléfono del cliente (opcional)</span>
            <input type="tel" maxLength={60} autoComplete="off" value={phone ?? known?.phone ?? ""} onChange={(e) => setPhone(e.currentTarget.value)} />
          </label>
          <label className={styles.field}>
            <span>Dirección del cliente (opcional)</span>
            <input type="text" maxLength={300} autoComplete="off" value={address ?? known?.address ?? ""} onChange={(e) => setAddress(e.currentTarget.value)} />
          </label>
        </div>
      ) : null}
      <label className={styles.field}>
        <span>Concepto</span>
        <input type="text" maxLength={120} placeholder="Cocina residencial" value={concept} onChange={(e) => setConcept(e.currentTarget.value)} />
      </label>

      <fieldset className={styles.division}>
        <legend>Detalle</legend>
        {rows.map((r, i) => {
          const amount = amountOf(i);
          return (
            <div key={r.key} className={styles.line} role="group" aria-label={`Línea ${i + 1}`}>
              <label className={styles.field}>
                <span>Descripción</span>
                <textarea rows={2} maxLength={1000} value={r.description} onChange={(e) => editRow(r.key, { description: e.currentTarget.value })} />
              </label>
              <label className={styles.field}>
                <span>Cantidad</span>
                <input type="text" inputMode="decimal" autoComplete="off" value={r.quantity} onChange={(e) => editRow(r.key, { quantity: e.currentTarget.value })} />
              </label>
              <label className={styles.field}>
                <span>Precio</span>
                <span className={styles.money}>
                  <span aria-hidden="true">{symbol}</span>
                  <input
                    type="text"
                    inputMode="decimal"
                    autoComplete="off"
                    placeholder="0.00"
                    value={r.price}
                    onChange={(e) => editRow(r.key, { price: e.currentTarget.value })}
                    onBlur={() => {
                      const parsed = parseAmount(r.price);
                      if (parsed) editRow(r.key, { price: formatAmount(parsed) });
                    }}
                  />
                </span>
              </label>
              <p className={styles.lineEnd}>
                <span>{amount === null ? "" : formatMoney(amount, currency)}</span>
                {rows.length > 1 ? (
                  <button type="button" className={styles.link} aria-label={`Quitar la línea ${i + 1}`} onClick={() => setRows((l) => l.filter((x) => x.key !== r.key))}>
                    Quitar
                  </button>
                ) : null}
              </p>
            </div>
          );
        })}
        <button type="button" className={styles.link} onClick={() => setRows((l) => [...l, emptyRow(nextKey.current++)])}>
          Agregar otra línea
        </button>
      </fieldset>

      <div className={styles.pair}>
        <label className={styles.field}>
          <span>Descuento (opcional)</span>
          <span className={styles.withUnit}>
            <input type="text" inputMode="decimal" autoComplete="off" value={discount} onChange={(e) => setDiscount(e.currentTarget.value)} />
            <select
              aria-label="Tipo de descuento"
              value={discountType}
              onChange={(e) => {
                setDiscountType(e.currentTarget.value as DiscountType);
                setDiscount("");
              }}
            >
              <option value="monto">{symbol}</option>
              <option value="porcentaje">%</option>
            </select>
          </span>
        </label>
        <label className={styles.field}>
          <span>Anticipo (%)</span>
          <input type="text" inputMode="decimal" autoComplete="off" value={deposit} onChange={(e) => setOwnDeposit(e.currentTarget.value)} />
          <small>Lo que se paga al iniciar. Vacío, un solo pago.</small>
        </label>
        <label className={styles.field}>
          <span>Fecha</span>
          <input type="date" max={today} value={date} onChange={(e) => setDate(e.currentTarget.value)} />
          <small>Vacía, la del día en que se emita.</small>
        </label>
        <label className={styles.field}>
          <span>{isQuote ? "Válida hasta (opcional)" : "Vence (opcional)"}</span>
          <input type="date" min={date || today} value={dueDate} onChange={(e) => setDueDate(e.currentTarget.value)} />
        </label>
        <label className={styles.field}>
          <span>Moneda</span>
          <select value={currency} disabled={Boolean(quote)} onChange={(e) => setCurrency(e.currentTarget.value as Currency)}>
            {Object.entries(CURRENCIES).map(([value, { label }]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      {isQuote ? (
        <label className={styles.field}>
          <span>Tiempo de entrega (opcional)</span>
          <input type="text" maxLength={120} placeholder="6 semanas después del anticipo" value={deliveryTime} onChange={(e) => setDeliveryTime(e.currentTarget.value)} />
        </label>
      ) : null}
      <label className={styles.field}>
        <span>Condiciones de pago (opcional)</span>
        <textarea rows={2} maxLength={2000} value={terms} onChange={(e) => setTerms(e.currentTarget.value)} />
      </label>
      <label className={styles.field}>
        <span>{isQuote ? "Nota (opcional)" : "Observaciones (opcional)"}</span>
        <textarea rows={isQuote ? 4 : 2} maxLength={2000} value={notes} onChange={(e) => setNotes(e.currentTarget.value)} />
        {isQuote ? <small>La vigencia, el anticipo y el tiempo de entrega se escriben solos en la nota.</small> : null}
      </label>
      {mode === "corregir" ? (
        <label className={styles.field}>
          <span>Motivo de la corrección</span>
          <input type="text" maxLength={300} value={reason} onChange={(e) => setReason(e.currentTarget.value)} />
        </label>
      ) : null}

      {partial ? (
        <dl className={styles.sums} aria-live="polite">
          {partial.discount > 0 ? (
            <>
              <div>
                <dt>Subtotal</dt>
                <dd>{formatMoney(partial.subtotal, currency)}</dd>
              </div>
              <div>
                <dt>Descuento</dt>
                <dd>{formatMoney(-partial.discount, currency)}</dd>
              </div>
            </>
          ) : null}
          <div data-total>
            <dt>Total</dt>
            <dd>{formatMoney(partial.total, currency)}</dd>
          </div>
          {(validPercent(percent) ? schedule(partial.total, percent) : []).map((s) => (
            <div key={s.label}>
              <dt>{s.label}</dt>
              <dd>{formatMoney(s.amount, currency)}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      <div className={styles.saveBar}>
        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
        <div className={styles.actions}>
          <button type="submit" className={styles.primary} disabled={busy}>
            {busy ? "Guardando…" : mode === "corregir" ? "Emitir la corregida" : "Guardar y revisar"}
          </button>
        </div>
      </div>
    </form>
  );
}
