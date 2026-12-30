"use client";

import Link from "next/link";
import { useMemo, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";
import type { Kind } from "../../finance/ledger";
import { BASE, CURRENCIES, distribute, formatAmount, formatMoney, parseAmount, validRate, type Currency } from "../../finance/money";
import { postMovement, readLast, RequestError, saveLast, type Receipt } from "./client";
import { NEW_PROJECT, ProjectField, projectInput } from "./ProjectField";
import { ReceiptPicker } from "./ReceiptPicker";
import styles from "./finance.module.css";

type Option = { id: number; name: string };
export type FormOptions = {
  companies: Option[];
  /** La empresa en la que se estaba trabajando */
  company: number | null;
  accounts: (Option & { currency: Currency })[];
  categories: Option[];
  projects: (Option & { company: number; client: number | null })[];
  partners: Option[];
  suppliers: string[];
  clients: string[];
  /** Facturas por cobrar, al registrar un ingreso; cuentas por pagar, al registrar un gasto */
  pending: Pending[];
};
export type Pending = { id: number; label: string; company: number; currency: Currency; left: number; suggested: number; concept: string; category: number | null };
export type Initial = {
  id: number;
  date: string;
  amount: number;
  rate: number;
  concept: string;
  account: number | null;
  company: number | null;
  toAccount: number | null;
  toCompany: number | null;
  toAmount: number | null;
  category: number | null;
  splits: { company: number; project: number | null; amount: number }[];
  partner: number | null;
  method: string | null;
  reference: string;
  supplierDocument: string;
  tax: number | null;
  notes: string;
  supplier: string;
  client: string;
  invoice: number | null;
  payable: number | null;
  applied: number | null;
  receipts: Receipt[];
};
type Props = { kind: Kind; options: FormOptions; today: string; start: string; canApprove: boolean; canManage: boolean; initial?: Initial; pendingId?: number };
type Part = { key: number; company: string; project: string; projectName: string; value: string };

const METHODS = [
  ["transferencia", "Transferencia"],
  ["efectivo", "Efectivo"],
  ["tarjeta", "Tarjeta"],
  ["cheque", "Cheque"],
  ["otra", "Otra"],
];
const str = (n: number | null | undefined) => (n == null ? "" : String(n));
const num = (s: string) => (s ? Number(s) : null);

const noSubscribe = () => () => {};

export function MovementForm(props: Props) {
  // El aparato solo se puede consultar en el navegador; hasta entonces, la pantalla se ve igual
  const ready = useSyncExternalStore(noSubscribe, () => true, () => false);
  const [round, setRound] = useState(0);
  return <Form key={`${ready}-${round}`} {...props} last={ready && !props.initial ? readLast() : {}} onAgain={() => setRound((r) => r + 1)} />;
}

function Form({ kind, options, today, start, canApprove, canManage, initial, pendingId, last, onAgain }: Props & { last: Record<string, string>; onAgain: () => void }) {
  const isExpense = kind === "gasto";
  const isIncome = kind === "ingreso";
  const shared = isExpense || isIncome;
  const twoSided = kind === "transferencia" || kind === "entre-empresas";
  const withPartner = kind === "aporte" || kind === "retiro";

  const known = (list: Option[], id: string | undefined) => (id && list.some((o) => String(o.id) === id) ? id : list.length === 1 ? String(list[0].id) : "");
  const [key] = useState(() => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : ""));
  const nextKey = useRef(1);

  const requested = initial ? undefined : options.pending.find((i) => i.id === pendingId);
  // La factura que se cobra o la cuenta que se paga
  const [bill, setBill] = useState(str(initial?.invoice ?? initial?.payable ?? requested?.id));
  const [applied, setApplied] = useState(initial?.applied ? formatAmount(initial.applied) : "");
  const [amount, setAmount] = useState(initial ? formatAmount(initial.amount) : requested ? formatAmount(requested.suggested) : "");
  const [concept, setConcept] = useState(initial?.concept ?? requested?.concept ?? "");
  const [date, setDate] = useState(initial?.date ?? today);
  const [company, setCompany] = useState(initial ? str(initial.splits.length === 1 ? initial.splits[0].company : initial.company) : requested ? String(requested.company) : str(options.company) || known(options.companies, last.company));
  const [project, setProject] = useState(initial?.splits.length === 1 ? str(initial.splits[0].project) : "");
  const [projectName, setProjectName] = useState("");
  const [category, setCategory] = useState(str(initial ? initial.category : requested?.category));
  const [account, setAccount] = useState(initial ? str(initial.account) : known(options.accounts, last.account));
  const [rate, setRate] = useState(initial && initial.rate !== 1 ? String(initial.rate) : (last.rate ?? ""));
  const [toAccount, setToAccount] = useState(str(initial?.toAccount));
  const [toCompany, setToCompany] = useState(str(initial?.toCompany));
  const [toAmount, setToAmount] = useState(initial?.toAmount ? formatAmount(initial.toAmount) : "");
  const [partner, setPartner] = useState(str(initial?.partner));
  const [party, setParty] = useState((isExpense ? initial?.supplier : initial?.client) ?? "");
  const [method, setMethod] = useState(initial?.method ?? "");
  const [reference, setReference] = useState(initial?.reference ?? "");
  const [supplierDocument, setSupplierDocument] = useState(initial?.supplierDocument ?? "");
  const [tax, setTax] = useState(initial?.tax ? formatAmount(initial.tax) : "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [receipts, setReceipts] = useState<Receipt[]>(initial?.receipts ?? []);
  const [reason, setReason] = useState("");

  const [dividing, setDividing] = useState((initial?.splits.length ?? 0) > 1);
  const [unit, setUnit] = useState<"monto" | "%">("monto");
  const [parts, setParts] = useState<Part[]>(() =>
    initial && initial.splits.length > 1
      ? initial.splits.map((s, i) => ({ key: -1 - i, company: str(s.company), project: str(s.project), projectName: "", value: formatAmount(s.amount) }))
      : [],
  );
  // La empresa que puso el dinero, cuando no es la dueña del gasto
  const paidByOther = Boolean(initial && shared && initial.splits.length === 1 && initial.splits[0].company !== initial.company);
  const [otherPays, setOtherPays] = useState(paidByOther);
  const [payer, setPayer] = useState(initial && (paidByOther || initial.splits.length > 1) ? str(initial.company) : "");

  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [repeated, setRepeated] = useState<{ message: string; approve: boolean } | null>(null);
  const [done, setDone] = useState<{ id: number; message: string; state: string } | null>(null);

  const currencyOf = (id: string): Currency => options.accounts.find((a) => String(a.id) === id)?.currency ?? BASE;
  const currency = currencyOf(account);
  const cents = parseAmount(amount);
  const billed = shared ? options.pending.find((i) => String(i.id) === bill) : undefined;
  const appliesOther = Boolean(billed && account && billed.currency !== currency);
  const exchange = twoSided && toAccount !== "" && currencyOf(toAccount) !== currency;
  const needsRate = currency !== BASE && !(exchange && currencyOf(toAccount) === BASE);
  const projectsOf = (id: string) => options.projects.filter((p) => String(p.company) === id);

  /** Montos en centavos de cada parte, o el motivo por el que no cuadran. */
  const division = useMemo(() => {
    if (!dividing) return { amounts: [] as number[], left: 0, problem: null as string | null };
    const values = parts.map((p) => parseAmount(p.value));
    if (values.some((v) => v === null || v === 0)) return { amounts: [], left: 0, problem: "Escribe cuánto le toca a cada parte." };
    const sum = (values as number[]).reduce((a, b) => a + b, 0);
    if (unit === "%") {
      // Los porcentajes se leen como los montos: "33.33" son 3333 centésimas
      if (sum !== 10_000) return { amounts: [], left: 0, problem: `Los porcentajes suman ${formatAmount(sum)} %: deben sumar 100 %.` };
      return { amounts: cents ? distribute(cents, values as number[]) : [], left: 0, problem: null };
    }
    const left = (cents ?? 0) - sum;
    return { amounts: values as number[], left, problem: left === 0 ? null : left > 0 ? `Faltan ${formatMoney(left, currency)} por repartir.` : `Sobran ${formatMoney(-left, currency)} en el reparto.` };
  }, [dividing, parts, unit, cents, currency]);

  const newPart = (companyId = ""): Part => ({ key: nextKey.current++, company: companyId, project: "", projectName: "", value: "" });
  const editPart = (k: number, change: Partial<Part>) => setParts((list) => list.map((p) => (p.key === k ? { ...p, ...change } : p)));

  function startDividing() {
    setParts([{ ...newPart(company), project, projectName }, newPart()]);
    setPayer(payer || company);
    setDividing(true);
  }
  function equalParts() {
    const shares = unit === "%" ? distribute(10_000, parts.map(() => 1)) : cents ? distribute(cents, parts.map(() => 1)) : null;
    if (!shares) return setError("Escribe primero el monto total.");
    setParts((list) => list.map((p, i) => ({ ...p, value: formatAmount(shares[i]) })));
  }

  function chooseBill(id: string) {
    setBill(id);
    const next = options.pending.find((i) => String(i.id) === id);
    if (!next) return;
    // La empresa, el proyecto y el cliente o proveedor son los de esa cuenta
    setDividing(false);
    setCompany(String(next.company));
    if (payer === String(next.company)) setOtherPays(false);
    if (!amount) setAmount(formatAmount(next.suggested));
    if (!concept.trim()) setConcept(next.concept);
    if (!category) setCategory(str(next.category));
  }

  /** El primer dato que falta, con las palabras de la pantalla. El servidor lo vuelve a comprobar todo. */
  function missing(): string | null {
    if (!cents) return "Escribe el monto. Usa coma para los miles y punto para los centavos.";
    if (shared && !concept.trim()) return "Escribe para qué fue.";
    if (!dividing && !company) return "Escoge la empresa.";
    if (dividing && parts.some((p) => !p.company)) return "Escoge la empresa de cada parte.";
    if (division.problem) return division.problem;
    if (shared && (dividing || otherPays) && !payer) return isExpense ? "Escoge qué empresa puso el dinero." : "Escoge qué empresa recibió el dinero.";
    if (shared && !billed && (dividing ? parts : [{ project, projectName }]).some((p) => p.project === NEW_PROJECT && !p.projectName.trim())) return "Escribe el nombre del proyecto nuevo.";
    if (shared && !category) return "Escoge la categoría.";
    if (!account) return twoSided ? "Escoge de qué cuenta sale." : "Escoge la cuenta.";
    if (twoSided && !toAccount) return "Escoge a qué cuenta llega.";
    if (kind === "entre-empresas" && !toCompany) return "Escoge la empresa que recibe.";
    if (appliesOther && !parseAmount(applied)) return `Escribe cuánto abona a la ${isIncome ? "factura" : "cuenta"}, en su moneda.`;
    if (billed && (appliesOther ? parseAmount(applied)! : cents) > billed.left) return `A esa ${isIncome ? "factura" : "cuenta"} le faltan ${formatMoney(billed.left, billed.currency)}. Registra lo que sobra como otro ${kind}.`;
    if (exchange && !parseAmount(toAmount)) return "Escribe cuánto llegó a la otra cuenta.";
    if (needsRate && !validRate(Number(rate))) return "Escribe la tasa del día, por ejemplo 58.25.";
    if (withPartner && !partner) return "Escoge qué propietario.";
    if (tax && !parseAmount(tax)) return "Revisa el ITBIS.";
    if (initial && reason.trim().length < 4) return "Escribe el motivo de la corrección: queda en el historial.";
    return null;
  }

  async function save(approve: boolean, allowRepeated = false) {
    if (busy) return;
    const problem = missing();
    setRepeated(null);
    setError(problem);
    if (problem) return;
    setBusy(true);
    const splits = dividing
      ? parts.map((p, i) => ({ company: Number(p.company), ...projectInput(p.project, p.projectName), amount: division.amounts[i] }))
      : [{ company: Number(company), ...projectInput(project, projectName), amount: cents }];
    const body = {
      kind,
      date,
      amount: cents,
      concept,
      account: num(account),
      company: num(shared && (dividing || otherPays) ? payer : company),
      ...(shared ? { splits, category: num(category), [isExpense ? "supplier" : "client"]: party } : {}),
      ...(billed ? { [isIncome ? "invoice" : "payable"]: billed.id, applied: appliesOther ? parseAmount(applied) : null } : {}),
      ...(twoSided ? { toAccount: num(toAccount), toCompany: num(toCompany), toAmount: exchange ? parseAmount(toAmount) : null } : {}),
      ...(needsRate ? { rate: Number(rate) } : {}),
      ...(withPartner ? { partner: num(partner) } : {}),
      method,
      reference,
      notes,
      ...(isExpense ? { supplierDocument, tax: tax ? parseAmount(tax) : null, approve } : {}),
      documents: receipts.map((r) => r.id),
      clientKey: key,
      allowRepeated,
      ...(initial ? { reason } : {}),
    };
    try {
      setDone(await postMovement<{ id: number; message: string; state: string }>(initial ? `${initial.id}/corregir` : "registrar", body));
      saveLast({ account, ...(dividing ? {} : { company }), ...(needsRate ? { rate } : {}) });
    } catch (e) {
      if (e instanceof RequestError && e.code === "recibo-repetido") setRepeated({ message: e.message, approve });
      else setError(e instanceof Error ? e.message : "No se pudo guardar. Inténtalo de nuevo.");
    }
    setBusy(false);
  }

  if (done) {
    return (
      <section className={styles.done} role="status">
        <h2>{done.message}</h2>
        <p>{done.state === "por-aprobar" ? "Quedó por aprobar." : done.state === "aprobado" ? "Quedó aprobado." : "Ya cuenta en los saldos."}</p>
        <div className={styles.actions}>
          {initial || requested ? null : (
            <button type="button" className={styles.primary} onClick={onAgain}>
              Registrar otro
            </button>
          )}
          {canManage ? (
            <Link className={styles.secondary} href={`/admin/collections/movimientos/${done.id}`}>
              {isIncome ? "Hacer el recibo del cliente" : "Ver el movimiento"}
            </Link>
          ) : null}
          <Link className={styles.secondary} href={billed ? `/admin/collections/${isIncome ? "facturas" : "cuentas-por-pagar"}/${billed.id}` : canManage ? "/admin/finanzas" : "/admin"}>
            {billed ? (isIncome ? "Ver la factura" : "Ver la cuenta por pagar") : "Terminar"}
          </Link>
        </div>
      </section>
    );
  }

  const select = (label: string, value: string, set: (v: string) => void, list: Option[], extra: { empty?: string; hint?: ReactNode; required?: boolean } = {}) => (
    <label className={styles.field}>
      <span>{label}</span>
      <select value={value} onChange={(e) => set(e.currentTarget.value)} required={extra.required}>
        <option value="">{extra.empty ?? "Escoge…"}</option>
        {list.map((o) => (
          <option key={o.id} value={o.id}>
            {o.name}
          </option>
        ))}
      </select>
      {extra.hint ? <small>{extra.hint}</small> : null}
    </label>
  );
  const text = (label: string, value: string, set: (v: string) => void, extra: React.InputHTMLAttributes<HTMLInputElement> & { hint?: string } = {}) => {
    const { hint, ...attributes } = extra;
    return (
      <label className={styles.field}>
        <span>{label}</span>
        <input type="text" value={value} onChange={(e) => set(e.currentTarget.value)} {...attributes} />
        {hint ? <small>{hint}</small> : null}
      </label>
    );
  };
  const money = (label: string, value: string, set: (v: string) => void, unitLabel: string, big = false) => (
    <label className={styles.field}>
      <span>{label}</span>
      <span className={big ? styles.bigMoney : styles.money}>
        <span aria-hidden="true">{unitLabel}</span>
        <input
          type="text"
          inputMode="decimal"
          autoComplete="off"
          placeholder="0.00"
          value={value}
          onChange={(e) => set(e.currentTarget.value)}
          onBlur={() => {
            const parsed = parseAmount(value);
            if (parsed) set(formatAmount(parsed));
          }}
        />
      </span>
    </label>
  );
  const pills = (label: string, value: string, set: (v: string) => void, exclude?: string) => (
    <fieldset className={styles.pills}>
      <legend>{label}</legend>
      <div>
        {options.companies
          .filter((c) => String(c.id) !== exclude)
          .map((c) => (
            <label key={c.id}>
              <input type="radio" name={`${label}-${key}`} checked={value === String(c.id)} onChange={() => set(String(c.id))} />
              <span>{c.name}</span>
            </label>
          ))}
      </div>
    </fieldset>
  );

  const chooseCompany = (id: string) => {
    setCompany(id);
    if (project !== NEW_PROJECT && !projectsOf(id).some((p) => String(p.id) === project)) setProject("");
    if (toCompany === id) setToCompany("");
  };

  return (
    <form
      className={styles.form}
      noValidate
      // Un aviso ya atendido no debe seguir en pantalla
      onChange={() => {
        setError(null);
        setRepeated(null);
      }}
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        void save(canApprove && isExpense);
      }}
    >
      {isExpense ? (
        <div className={styles.field}>
          <span>Recibo</span>
          <ReceiptPicker receipts={receipts} onChange={setReceipts} onBusy={setUploading} />
        </div>
      ) : null}

      {shared && options.pending.length > 0
        ? select(
            isIncome ? "¿Paga una factura?" : "¿Es el pago de una cuenta pendiente?",
            bill,
            chooseBill,
            options.pending.map((i) => ({ id: i.id, name: i.label })),
            { empty: "No", hint: billed ? `Le faltan ${formatMoney(billed.left, billed.currency)}. ${isIncome ? "La empresa, el cliente y el proyecto salen de la factura." : "La empresa, el proveedor, el proyecto y la categoría salen de esa cuenta."}` : undefined },
          )
        : null}

      {money(exchange ? "Monto que sale" : "Monto", amount, setAmount, CURRENCIES[currency].symbol, true)}
      {text(shared ? "¿Para qué fue?" : "Detalle (opcional)", concept, setConcept, { maxLength: 200, placeholder: isExpense ? "Madera de pino para el ottoman" : isIncome ? "Anticipo de la cocina" : "" })}

      {dividing ? (
        <fieldset className={styles.division}>
          <legend>Reparto</legend>
          <div className={styles.segmented} role="group" aria-label="Repartir por">
            {(["monto", "%"] as const).map((u) => (
              <button
                key={u}
                type="button"
                aria-pressed={unit === u}
                onClick={() => {
                  if (u === unit) return;
                  setUnit(u);
                  setParts((l) => l.map((p) => ({ ...p, value: "" })));
                }}
              >
                {u === "monto" ? "Por monto" : "Por porcentaje"}
              </button>
            ))}
            <button type="button" className={styles.link} onClick={equalParts}>
              Partes iguales
            </button>
          </div>
          {parts.map((p, i) => (
            <div key={p.key} className={styles.part}>
              {select(`Empresa ${i + 1}`, p.company, (v) => editPart(p.key, { company: v, project: p.project === NEW_PROJECT ? p.project : "" }), options.companies)}
              <ProjectField projects={projectsOf(p.company)} value={p.project} onChange={(v) => editPart(p.key, { project: v })} name={p.projectName} onName={(v) => editPart(p.key, { projectName: v })} canCreate={canManage} />
              {money(unit === "%" ? "Porcentaje" : "Monto", p.value, (v) => editPart(p.key, { value: v }), unit === "%" ? "%" : CURRENCIES[currency].symbol)}
              {parts.length > 2 ? (
                <button type="button" className={styles.link} onClick={() => setParts((l) => l.filter((x) => x.key !== p.key))}>
                  Quitar
                </button>
              ) : null}
            </div>
          ))}
          <p className={division.problem ? styles.warning : styles.muted} role="status">
            {division.problem ?? "El reparto está completo."}
          </p>
          <div className={styles.actions}>
            <button type="button" className={styles.link} onClick={() => setParts((l) => [...l, newPart()])}>
              Agregar otra parte
            </button>
            <button type="button" className={styles.link} onClick={() => setDividing(false)}>
              No repartir
            </button>
          </div>
          {pills(isExpense ? "¿Qué empresa puso el dinero?" : "¿Qué empresa recibió el dinero?", payer, setPayer)}
        </fieldset>
      ) : (
        <>
          {billed ? null : pills(kind === "entre-empresas" ? "Empresa que paga" : "Empresa", company, chooseCompany)}
          {shared && !billed ? (
            <ProjectField projects={projectsOf(company)} value={project} onChange={setProject} name={projectName} onName={setProjectName} canCreate={canManage} hint={!canManage && company && projectsOf(company).length === 0 ? "Esta empresa no tiene proyectos." : undefined} />
          ) : null}
          {shared ? (
            <div className={styles.toggles}>
              {billed ? null : (
                <button type="button" className={styles.link} onClick={startDividing}>
                  Repartir entre empresas o proyectos
                </button>
              )}
              <label className={styles.check}>
                <input type="checkbox" checked={otherPays} onChange={(e) => setOtherPays(e.currentTarget.checked)} />
                <span>{isExpense ? "Lo pagó otra empresa" : "Lo recibió otra empresa"}</span>
              </label>
            </div>
          ) : null}
          {shared && otherPays ? pills(isExpense ? "¿Qué empresa puso el dinero?" : "¿Qué empresa recibió el dinero?", payer, setPayer, company) : null}
        </>
      )}

      {kind === "entre-empresas" ? pills("Empresa que recibe", toCompany, setToCompany, company) : null}
      {shared && !(billed && isExpense) ? select("Categoría", category, setCategory, options.categories) : null}
      {withPartner ? select("Propietario", partner, setPartner, options.partners) : null}
      <div className={styles.pair}>
        {select(isExpense ? "¿Con qué cuenta se pagó?" : isIncome || kind === "aporte" ? "¿A qué cuenta llegó?" : "¿De qué cuenta sale?", account, setAccount, options.accounts)}
        {twoSided ? select("¿A qué cuenta llega?", toAccount, setToAccount, kind === "transferencia" ? options.accounts.filter((a) => String(a.id) !== account) : options.accounts) : null}
        {appliesOther && billed ? money(`Cuánto abona a la ${isIncome ? "factura" : "cuenta"}`, applied, setApplied, CURRENCIES[billed.currency].symbol) : null}
        {exchange ? money("Monto que llegó", toAmount, setToAmount, CURRENCIES[currencyOf(toAccount)].symbol) : null}
        {needsRate ? text("Tasa del día", rate, setRate, { inputMode: "decimal", placeholder: "58.25", hint: "Pesos por cada dólar." }) : null}
        {text("Fecha", date, setDate, { type: "date", min: start, max: today })}
      </div>

      <details className={styles.more} open={Boolean(initial)}>
        <summary>Más datos (opcional)</summary>
        <div className={styles.pair}>
          {shared && !billed ? text(isExpense ? "Proveedor" : "Cliente", party, setParty, { list: `personas-${key}`, maxLength: 120, autoComplete: "off", hint: "Si es nuevo, se crea su ficha." }) : null}
          <datalist id={`personas-${key}`}>
            {(isExpense ? options.suppliers : options.clients).map((n) => (
              <option key={n} value={n} />
            ))}
          </datalist>
          <label className={styles.field}>
            <span>Forma de pago</span>
            <select value={method} onChange={(e) => setMethod(e.currentTarget.value)}>
              <option value="">Sin indicar</option>
              {METHODS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          {text("Número de referencia", reference, setReference, { maxLength: 100 })}
          {isExpense ? text("Comprobante del proveedor", supplierDocument, setSupplierDocument, { maxLength: 60, hint: "NCF o número de factura, si lo trae." }) : null}
          {isExpense ? money("ITBIS incluido", tax, setTax, CURRENCIES[currency].symbol) : null}
        </div>
        <label className={styles.field}>
          <span>Notas</span>
          <textarea rows={3} maxLength={2000} value={notes} onChange={(e) => setNotes(e.currentTarget.value)} />
        </label>
        {isExpense ? null : (
          <div className={styles.field}>
            <span>Comprobante</span>
            <ReceiptPicker receipts={receipts} onChange={setReceipts} onBusy={setUploading} />
          </div>
        )}
      </details>

      {initial ? text("Motivo de la corrección", reason, setReason, { maxLength: 300 }) : null}

      <div className={styles.saveBar}>
        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
        {repeated ? (
          <div className={styles.repeated} role="alert">
            <p>{repeated.message}</p>
            <button type="button" className={styles.secondary} disabled={busy} onClick={() => void save(repeated.approve, true)}>
              Es otro gasto: guardar de todos modos
            </button>
          </div>
        ) : null}
        <div className={styles.actions}>
          <button type="submit" className={styles.primary} disabled={busy || uploading}>
            {busy ? "Guardando…" : uploading ? "Subiendo el recibo…" : canApprove && isExpense ? "Guardar y aprobar" : "Guardar"}
          </button>
          {canApprove && isExpense ? (
            <button type="button" className={styles.secondary} disabled={busy || uploading} onClick={() => void save(false)}>
              Guardar por aprobar
            </button>
          ) : null}
        </div>
      </div>
    </form>
  );
}

