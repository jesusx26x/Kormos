"use client";

import { toast } from "@payloadcms/ui";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState, type FormEvent } from "react";
import { computeBill, conceptOf, discountLabel, joinLine, lineParts, schedule, validPercent, writtenPercent, type DiscountType } from "../../finance/billing";
import type { CatalogItem } from "../../finance/catalogItems";
import { CURRENCIES, exchange, formatAmount, formatMoney, parseAmount, validRate, type Currency } from "../../finance/money";
import { messageOf, postBill, readLast, saveLast } from "./client";
import { ItemPicker } from "./ItemPicker";
import { NEW_PROJECT, ProjectField, projectInput } from "./ProjectField";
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
  clients: { id: number; name: string; phone: string; email: string; address: string }[];
  /** Lo que ofrece cada empresa, con su precio */
  items: CatalogItem[];
  /** Las condiciones de la última cotización de cada empresa */
  lastTerms: { company: number; terms: string; deliveryTime: string }[];
  projects: { id: number; name: string; company: number; client: number | null; depositPercent: number | null }[];
};
type Row = {
  key: number;
  name: string;
  detail: string;
  quantity: string;
  price: string;
  /** El precio del catálogo, mientras nadie lo cambie: sigue a la moneda y a la tasa */
  source?: { price: number; currency: Currency };
  note?: string | null;
};
type Contact = "phone" | "email" | "address";

const str = (n: number | null | undefined) => (n ? String(n) : "");
const same = (a: string, b: string) => a.trim().toLocaleLowerCase("es") === b.trim().toLocaleLowerCase("es");
const emptyRow = (key: number): Row => ({ key, name: "", detail: "", quantity: "1", price: "" });
const NO_PRICE = "No tiene precio en el sitio: escríbelo. La próxima vez saldrá este.";
/** "2.5" → 2.5. Se escribe con punto, igual que los montos. */
const parseNumber = (text: string) => (/^\d+(\.\d+)?$/.test(text.trim().replaceAll(",", "")) ? Number(text.trim().replaceAll(",", "")) : NaN);

export function BillForm({ kind, quote, mode, initial, today, validUntil, company: inUse, companies, clients, projects, items, lastTerms }: Props) {
  const router = useRouter();
  const isQuote = kind === "cotizaciones";
  const [key] = useState(() => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : ""));
  const nextKey = useRef((initial?.lines.length ?? 1) + 1);
  const [company, setCompany] = useState(initial ? str(initial.company) : companies.length === 1 ? str(companies[0].id) : str(inUse));
  const [project, setProject] = useState(str(initial?.project));
  const [projectName, setProjectName] = useState("");
  const [client, setClient] = useState(initial?.client ?? "");
  // Lo que se escriba del cliente; lo demás se ve como está en su ficha
  const [contact, setContact] = useState<Partial<Record<Contact, string>>>({});
  const [editContact, setEditContact] = useState(false);
  const [concept, setConcept] = useState(initial?.concept ?? "");
  const [currency, setCurrency] = useState<Currency>(initial?.currency ?? "DOP");
  const [rate, setRate] = useState("");
  const [rows, setRows] = useState<Row[]>(() => initial?.lines.map((l, i) => ({ key: i + 1, ...lineParts(l.description), quantity: String(l.quantity), price: formatAmount(l.unitPrice) })) ?? [emptyRow(1)]);
  const [discountType, setDiscountType] = useState<DiscountType>(initial?.discountValue ? initial.discountType : "porcentaje");
  const [discount, setDiscount] = useState(!initial?.discountValue ? "" : initial.discountType === "monto" ? formatAmount(initial.discountValue) : String(initial.discountValue));
  // Vacío hasta que alguien lo escriba: mientras tanto vale el del proyecto o la empresa
  const [ownDeposit, setOwnDeposit] = useState<string | null>(initial ? str(initial.depositPercent) : null);
  const [date, setDate] = useState(initial?.date ?? "");
  const [dueDate, setDueDate] = useState(initial?.dueDate || (isQuote && mode !== "editar" ? validUntil : ""));
  const [terms, setTerms] = useState(initial?.terms ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [deliveryTime, setDeliveryTime] = useState(initial?.deliveryTime ?? "");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const known = clients.find((c) => same(c.name, client));
  const isNew = client.trim() !== "" && !known;
  const contactOf = (field: Contact) => contact[field] ?? known?.[field] ?? "";
  const onFile = known ? [known.phone, known.email, known.address].filter(Boolean).join(" · ") : "";
  const ofCompany = projects.filter((p) => String(p.company) === company);
  const chosen = ofCompany.find((p) => String(p.id) === project);
  const offered = items.filter((i) => String(i.company) === company);
  const previous = lastTerms.find((t) => String(t.company) === company);
  const deposit = ownDeposit ?? str(chosen?.depositPercent ?? companies.find((c) => String(c.id) === company)?.depositPercent);
  const percent = deposit ? parseNumber(deposit) : null;
  const discountValue = !discount ? 0 : discountType === "monto" ? (parseAmount(discount) ?? NaN) : parseNumber(discount);

  const rateValue = Number(rate);
  const needsRate = rows.some((r) => r.source && r.source.currency !== currency);
  const lines = useMemo(() => {
    const priceOf = ({ source, price }: Row) => {
      if (!source) return parseAmount(price) ?? NaN;
      if (source.currency === currency) return source.price;
      return validRate(rateValue) ? exchange(source.price, source.currency, currency, rateValue) : NaN;
    };
    return rows.map((r) => ({ description: joinLine(r.name, r.detail), quantity: parseNumber(r.quantity), unitPrice: priceOf(r) }));
  }, [rows, currency, rateValue]);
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
  const priceText = (r: Row, i: number) => (!r.source ? r.price : Number.isNaN(lines[i].unitPrice) ? "" : formatAmount(lines[i].unitPrice));
  const autoConcept = conceptOf(rows.map((r) => r.name));

  const editRow = (k: number, change: Partial<Row>) => setRows((list) => list.map((r) => (r.key === k ? { ...r, ...change } : r)));
  /** Trae el nombre, la descripción y el precio. Si aún no hay otro precio puesto, también la moneda. */
  function pickItem(k: number, item: CatalogItem) {
    const source = item.price === null ? undefined : { price: item.price, currency: item.currency };
    editRow(k, { name: item.name, detail: item.detail, price: "", source, note: source ? item.note : NO_PRICE });
    if (!source || source.currency === currency) return;
    if (!quote && rows.every((r) => r.key === k || (!r.source && !r.price))) setCurrency(source.currency);
    else if (!rate) setRate(readLast().rate ?? "");
  }
  function changeClient(name: string) {
    setClient(name);
    const next = clients.find((c) => same(c.name, name));
    // Lo escrito para uno no puede acabar en la ficha de otro
    if (next && next.id !== known?.id) {
      setContact({});
      setEditContact(false);
    }
  }
  function chooseProject(id: string) {
    setProject(id);
    if (id === NEW_PROJECT && !projectName) setProjectName([concept.trim() || autoConcept, client.trim()].filter(Boolean).join(" · ").slice(0, 120));
    const owner = projects.find((p) => String(p.id) === id)?.client;
    if (owner && !client.trim()) changeClient(clients.find((c) => c.id === owner)?.name ?? "");
  }

  function missing(): string | null {
    if (!company) return "Escoge la empresa.";
    if (!client.trim()) return "Escribe el nombre del cliente.";
    if (project === NEW_PROJECT && !projectName.trim()) return "Escribe el nombre del proyecto nuevo.";
    if (needsRate && !validRate(rateValue)) return "Escribe la tasa del día, por ejemplo 58.25.";
    if (typeof bill === "string") return bill;
    if (percent !== null && percent !== 0 && !validPercent(percent)) return "El anticipo va de 0 a 100 %, con hasta 2 decimales.";
    if (dueDate && dueDate < (date || today)) return isQuote ? "La validez no puede terminar antes de la fecha." : "El vencimiento no puede ser antes de la fecha.";
    if (mode === "corregir" && reason.trim().length < 4) return "Escribe el motivo de la corrección: queda en el historial.";
    return null;
  }
  async function save(issue = false) {
    if (busy) return;
    const problem = missing();
    setError(problem);
    if (problem) return;
    setBusy(true);
    try {
      const path = mode === "editar" ? `${initial!.id}/guardar` : mode === "corregir" ? `${initial!.id}/corregir` : "guardar";
      const { id } = await postBill<{ id: number }>(kind, path, {
        company: Number(company),
        ...projectInput(project, projectName),
        client,
        concept: concept.trim() || autoConcept,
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
        clientPhone: contact.phone,
        clientEmail: contact.email,
        clientAddress: contact.address,
        quote: quote?.id ?? null,
        reason,
        clientKey: key,
      });
      if (needsRate) saveLast({ rate });
      // Ya quedó guardada: si no se puede emitir, se dice en su ficha, donde se arregla
      if (issue)
        await postBill<{ message: string }>(kind, `${id}/emitir`, {}).then(
          ({ message }) => toast.success(message),
          (e) => toast.error(`Quedó como borrador. ${messageOf(e)}`),
        );
      router.push(`/admin/collections/${kind}/${id}`);
      router.refresh();
    } catch (e) {
      setError(messageOf(e));
      setBusy(false);
    }
  }

  const symbol = CURRENCIES[currency].symbol;
  const contactField = (field: Contact, label: string, attributes: React.InputHTMLAttributes<HTMLInputElement>) => (
    <label className={styles.field}>
      <span>{label}</span>
      <input autoComplete="off" value={contactOf(field)} onChange={(e) => setContact({ ...contact, [field]: e.currentTarget.value })} {...attributes} />
    </label>
  );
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
                  if (project !== NEW_PROJECT && !projects.some((p) => String(p.id) === project && p.company === c.id)) setProject("");
                }}
              />
              <span>{c.name}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className={styles.pair}>
        <div className={styles.field}>
          <label className={styles.field}>
            <span>Cliente</span>
          <input type="text" list={`clientes-${key}`} maxLength={120} autoComplete="off" placeholder="Escoge uno o escribe uno nuevo" value={client} onChange={(e) => changeClient(e.currentTarget.value)} />
          </label>
          {known ? (
            <small>
              {onFile || "Su ficha no tiene teléfono, correo ni dirección."}{" "}
              {editContact ? null : (
                <button type="button" className={styles.link} onClick={() => setEditContact(true)}>
                  {onFile ? "Cambiar sus datos" : "Agregarlos"}
                </button>
              )}
            </small>
          ) : null}
        </div>
        <datalist id={`clientes-${key}`}>
          {clients.map((c) => (
            <option key={c.id} value={c.name} />
          ))}
        </datalist>
        <ProjectField projects={ofCompany} client={known?.id} value={project} onChange={chooseProject} name={projectName} onName={setProjectName} canCreate />
      </div>
      {isNew || editContact ? (
        <fieldset className={styles.division}>
          <legend>{isNew ? "Cliente nuevo" : `Datos de ${known?.name ?? "este cliente"}`}</legend>
          <p className={styles.muted}>{isNew ? "Su ficha se crea al guardar. Estos datos son opcionales." : "Lo que cambies aquí queda también en su ficha."}</p>
          <div className={styles.pair}>
            {contactField("phone", "Teléfono", { type: "tel", maxLength: 60 })}
            {contactField("email", "Correo", { type: "email", maxLength: 200 })}
          </div>
          {contactField("address", "Dirección", { type: "text", maxLength: 300 })}
        </fieldset>
      ) : null}

      <fieldset className={styles.pills}>
        <legend>Moneda</legend>
        <div>
          {(Object.keys(CURRENCIES) as Currency[]).map((c) => (
            <label key={c}>
              <input type="radio" name={`moneda-${key}`} checked={currency === c} disabled={Boolean(quote) && currency !== c} onChange={() => setCurrency(c)} />
              <span>{CURRENCIES[c].label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      {needsRate ? (
        <label className={styles.field}>
          <span>Tasa del día</span>
          <input type="text" inputMode="decimal" autoComplete="off" placeholder="58.25" value={rate} onChange={(e) => setRate(e.currentTarget.value)} />
          <small>{currency === "DOP" ? "Hay precios en dólares: se pasan a pesos con esta tasa." : "Hay precios en pesos: se pasan a dólares con esta tasa."}</small>
        </label>
      ) : null}

      <fieldset className={styles.division}>
        <legend>{isQuote ? "Qué se cotiza" : "Qué se cobra"}</legend>
        {rows.map((r, i) => {
          const amount = amountOf(i);
          const foreign = r.source && r.source.currency !== currency ? `Son ${formatMoney(r.source.price, r.source.currency)} a la tasa del día.` : null;
          const note = [foreign, r.note].filter(Boolean).join(" ");
          return (
            <div key={r.key} className={styles.line} role="group" aria-label={`Línea ${i + 1}`}>
              <ItemPicker items={offered} value={r.name} onType={(name) => editRow(r.key, { name })} onPick={(item) => pickItem(r.key, item)} />
              <label className={`${styles.field} ${styles.wide}`}>
                <span>Descripción breve (opcional)</span>
                <textarea rows={2} maxLength={700} placeholder="Medidas, materiales o lo que incluye" value={r.detail} onChange={(e) => editRow(r.key, { detail: e.currentTarget.value })} />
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
                    value={priceText(r, i)}
                    onChange={(e) => editRow(r.key, { price: e.currentTarget.value, source: undefined, note: null })}
                    onBlur={() => {
                      const parsed = r.source ? null : parseAmount(r.price);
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
              {note ? <p className={`${styles.muted} ${styles.wide}`}>{note}</p> : null}
            </div>
          );
        })}
        <button type="button" className={styles.link} onClick={() => setRows((l) => [...l, emptyRow(nextKey.current++)])}>
          Agregar otra línea
        </button>
      </fieldset>
      <label className={styles.field}>
        <span>Concepto</span>
        <input type="text" maxLength={120} placeholder={autoConcept || "Cocina residencial"} value={concept} onChange={(e) => setConcept(e.currentTarget.value)} />
        <small>El título del documento. Vacío, se usa lo que escogiste arriba.</small>
      </label>

      <div className={styles.pair}>
        <label className={styles.field}>
          <span>Descuento (opcional)</span>
          <span className={styles.withUnit}>
            <input type="text" inputMode="decimal" autoComplete="off" placeholder="0" value={discount} onChange={(e) => setDiscount(e.currentTarget.value)} />
            <select
              aria-label="Tipo de descuento"
              value={discountType}
              onChange={(e) => {
                setDiscountType(e.currentTarget.value as DiscountType);
                setDiscount("");
              }}
            >
              <option value="porcentaje">%</option>
              <option value="monto">{symbol}</option>
            </select>
          </span>
          <small>{partial && partial.discount > 0 ? `Se restan ${formatMoney(partial.discount, currency)} del total.` : "Se resta de todo lo anterior."}</small>
        </label>
        <label className={styles.field}>
          <span>Anticipo (%)</span>
          <input type="text" inputMode="decimal" autoComplete="off" value={deposit} onChange={(e) => setOwnDeposit(e.currentTarget.value)} />
          <small>Lo que se paga al iniciar. Vacío, un solo pago.</small>
        </label>
        <label className={styles.field}>
          <span>{isQuote ? "Válida hasta (opcional)" : "Vence (opcional)"}</span>
          <input type="date" min={date || today} value={dueDate} onChange={(e) => setDueDate(e.currentTarget.value)} />
        </label>
      </div>

      <details className={styles.more} open={Boolean(initial && (initial.date || initial.terms || initial.notes || initial.deliveryTime))}>
        <summary>{isQuote ? "Fecha, entrega, condiciones y nota (opcional)" : "Fecha, condiciones y observaciones (opcional)"}</summary>
        {isQuote && previous && !terms && !deliveryTime ? (
          <button
            type="button"
            className={styles.link}
            onClick={() => {
              setTerms(previous.terms);
              setDeliveryTime(previous.deliveryTime);
            }}
          >
            Usar la entrega y las condiciones de la última cotización
          </button>
        ) : null}
        <div className={styles.pair}>
          <label className={styles.field}>
            <span>Fecha</span>
            <input type="date" max={today} value={date} onChange={(e) => setDate(e.currentTarget.value)} />
            <small>Vacía, la del día en que se emita.</small>
          </label>
          {isQuote ? (
            <label className={styles.field}>
              <span>Tiempo de entrega</span>
              <input type="text" maxLength={120} placeholder="6 semanas después del anticipo" value={deliveryTime} onChange={(e) => setDeliveryTime(e.currentTarget.value)} />
            </label>
          ) : null}
        </div>
        <label className={styles.field}>
          <span>Condiciones de pago</span>
          <textarea rows={2} maxLength={2000} value={terms} onChange={(e) => setTerms(e.currentTarget.value)} />
        </label>
        <label className={styles.field}>
          <span>{isQuote ? "Nota" : "Observaciones"}</span>
          <textarea rows={isQuote ? 4 : 2} maxLength={2000} value={notes} onChange={(e) => setNotes(e.currentTarget.value)} />
          {isQuote ? <small>La vigencia, el anticipo y el tiempo de entrega se escriben solos en la nota.</small> : null}
        </label>
      </details>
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
                <dt>{discountLabel({ subtotal: partial.subtotal, discount: partial.discount, percent: writtenPercent(discountType, discountValue) })}</dt>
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
          {mode === "corregir" ? null : (
            <button type="button" className={styles.secondary} disabled={busy} onClick={() => void save(true)}>
              Guardar y emitir
            </button>
          )}
        </div>
      </div>
    </form>
  );
}
