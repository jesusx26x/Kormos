"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { BASE, CURRENCIES, formatAmount, parseAmount, validRate, type Currency } from "../../finance/money";
import { messageOf, postPayable, RequestError, type Receipt } from "./client";
import { NEW_PROJECT, ProjectField, projectInput } from "./ProjectField";
import { ReceiptPicker } from "./ReceiptPicker";
import styles from "./finance.module.css";

type Option = { id: number; name: string };
export type PayableInitial = {
  id: number;
  concept: string;
  supplier: string;
  company: number;
  project: number | null;
  category: number;
  date: string;
  dueDate: string;
  total: number;
  currency: Currency;
  rate: number;
  supplierDocument: string;
  notes: string;
  /** Con pagos ya no cambian la empresa, el proveedor, el proyecto, la categoría ni la moneda */
  paid: boolean;
};
type Props = {
  today: string;
  start: string;
  companies: Option[];
  projects: (Option & { company: number; client: number | null })[];
  categories: Option[];
  /** Con la categoría de su última cuenta, para no escogerla de nuevo */
  suppliers: { name: string; category: number | null }[];
  requested: { company: number | null; project: number | null; supplier: string };
  initial?: PayableInitial;
};
const str = (n: number | null | undefined) => (n == null ? "" : String(n));

export function PayableForm({ today, start, companies, projects, categories, suppliers, requested, initial }: Props) {
  const router = useRouter();
  const fixed = Boolean(initial?.paid);
  const [key] = useState(() => (typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : ""));
  const [concept, setConcept] = useState(initial?.concept ?? "");
  const [supplier, setSupplier] = useState(initial?.supplier ?? requested.supplier);
  const [company, setCompany] = useState(str(initial?.company ?? requested.company ?? (companies.length === 1 ? companies[0].id : null)));
  const [project, setProject] = useState(str(initial ? initial.project : requested.project));
  const [projectName, setProjectName] = useState("");
  // Vacía hasta que alguien la escoja: mientras tanto vale la última de ese proveedor
  const [ownCategory, setCategory] = useState<string | null>(initial ? str(initial.category) : null);
  const usual = suppliers.find((s) => s.name.trim().toLocaleLowerCase("es") === supplier.trim().toLocaleLowerCase("es"))?.category;
  const category = ownCategory ?? (categories.some((c) => c.id === usual) ? str(usual) : "");
  const [date, setDate] = useState(initial?.date ?? today);
  const [dueDate, setDueDate] = useState(initial?.dueDate ?? "");
  const [total, setTotal] = useState(initial ? formatAmount(initial.total) : "");
  const [currency, setCurrency] = useState<Currency>(initial?.currency ?? BASE);
  const [rate, setRate] = useState(initial && initial.rate !== 1 ? String(initial.rate) : "");
  const [supplierDocument, setSupplierDocument] = useState(initial?.supplierDocument ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [repeated, setRepeated] = useState<string | null>(null);

  /** El servidor lo vuelve a comprobar todo. */
  function missing(): string | null {
    if (!supplier.trim()) return "Escribe a quién se le debe.";
    if (!concept.trim()) return "Escribe qué se compró o contrató.";
    if (!parseAmount(total)) return "Escribe el monto. Usa coma para los miles y punto para los centavos.";
    if (currency !== BASE && !validRate(Number(rate))) return "Escribe la tasa del día, por ejemplo 58.25.";
    if (!company) return "Escoge la empresa.";
    if (project === NEW_PROJECT && !projectName.trim()) return "Escribe el nombre del proyecto nuevo.";
    if (!category) return "Escoge la categoría.";
    if (dueDate && dueDate < date) return "El vencimiento no puede ser antes de la compra.";
    if (initial && reason.trim().length < 4) return "Escribe el motivo del cambio: queda en el historial.";
    return null;
  }
  async function save(allowRepeated = false) {
    if (busy) return;
    const problem = missing();
    setRepeated(null);
    setError(problem);
    if (problem) return;
    setBusy(true);
    try {
      const { id } = await postPayable<{ id: number }>(initial ? `${initial.id}/guardar` : "guardar", {
        concept,
        supplier,
        company: Number(company),
        ...projectInput(project, projectName),
        category: Number(category),
        date,
        dueDate: dueDate || null,
        total: parseAmount(total),
        currency,
        rate: currency === BASE ? null : Number(rate),
        supplierDocument,
        notes,
        documents: receipts.map((r) => r.id),
        clientKey: key,
        allowRepeated,
        ...(initial ? { reason } : {}),
      });
      router.push(`/admin/collections/cuentas-por-pagar/${id}`);
      router.refresh();
    } catch (e) {
      if (e instanceof RequestError && e.code === "recibo-repetido") setRepeated(e.message);
      else setError(messageOf(e));
      setBusy(false);
    }
  }

  return (
    <form
      className={styles.form}
      noValidate
      onChange={() => {
        setError(null);
        setRepeated(null);
      }}
      onSubmit={(e: FormEvent) => {
        e.preventDefault();
        void save();
      }}
    >
      {initial ? null : (
        <div className={styles.field}>
          <span>Factura del proveedor (opcional)</span>
          <ReceiptPicker receipts={receipts} onChange={setReceipts} onBusy={setUploading} />
        </div>
      )}
      <label className={styles.field}>
        <span>¿A quién se le debe?</span>
        <input type="text" list={`proveedores-${key}`} maxLength={120} autoComplete="off" disabled={fixed} value={supplier} onChange={(e) => setSupplier(e.currentTarget.value)} />
        <small>Un proveedor, un contratista o quien pagó de su bolsillo. Si es nuevo, se crea su ficha.</small>
      </label>
      <datalist id={`proveedores-${key}`}>
        {suppliers.map((s) => (
          <option key={s.name} value={s.name} />
        ))}
      </datalist>
      <label className={styles.field}>
        <span>¿Por qué?</span>
        <input type="text" maxLength={200} placeholder="Mármol para la cocina" value={concept} onChange={(e) => setConcept(e.currentTarget.value)} />
      </label>
      <div className={styles.pair}>
        <label className={styles.field}>
          <span>Total</span>
          <span className={styles.money}>
            <span aria-hidden="true">{CURRENCIES[currency].symbol}</span>
            <input
              type="text"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0.00"
              value={total}
              onChange={(e) => setTotal(e.currentTarget.value)}
              onBlur={() => {
                const cents = parseAmount(total);
                if (cents) setTotal(formatAmount(cents));
              }}
            />
          </span>
        </label>
        <label className={styles.field}>
          <span>Moneda</span>
          <select disabled={fixed} value={currency} onChange={(e) => setCurrency(e.currentTarget.value as Currency)}>
            {Object.entries(CURRENCIES).map(([value, { label }]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
        {currency === BASE ? null : (
          <label className={styles.field}>
            <span>Tasa del día</span>
            <input type="text" inputMode="decimal" placeholder="58.25" value={rate} onChange={(e) => setRate(e.currentTarget.value)} />
            <small>Pesos por dólar, para estimar el costo. Al pagar se usa la tasa de ese día.</small>
          </label>
        )}
      </div>
      <fieldset className={styles.pills} disabled={fixed}>
        <legend>Empresa</legend>
        <div>
          {companies.map((c) => (
            <label key={c.id}>
              <input
                type="radio"
                name={`empresa-${key}`}
                checked={company === String(c.id)}
                onChange={() => {
                  setCompany(String(c.id));
                  if (project !== NEW_PROJECT) setProject("");
                }}
              />
              <span>{c.name}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className={styles.pair}>
        <ProjectField projects={projects.filter((p) => String(p.company) === company)} value={project} onChange={setProject} name={projectName} onName={setProjectName} canCreate disabled={fixed} />
        <label className={styles.field}>
          <span>Categoría</span>
          <select disabled={fixed} value={category} onChange={(e) => setCategory(e.currentTarget.value)}>
            <option value="">Escoge…</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.field}>
          <span>Fecha de la compra</span>
          <input type="date" min={start} max={today} value={date} onChange={(e) => setDate(e.currentTarget.value)} />
        </label>
        <label className={styles.field}>
          <span>Vence (opcional)</span>
          <input type="date" min={date} value={dueDate} onChange={(e) => setDueDate(e.currentTarget.value)} />
          <small>El panel avisa 7 días antes.</small>
        </label>
        <label className={styles.field}>
          <span>Comprobante del proveedor (opcional)</span>
          <input type="text" maxLength={60} autoComplete="off" value={supplierDocument} onChange={(e) => setSupplierDocument(e.currentTarget.value)} />
          <small>NCF o número de factura, si lo trae.</small>
        </label>
      </div>
      <label className={styles.field}>
        <span>Notas (opcional)</span>
        <textarea rows={3} maxLength={2000} value={notes} onChange={(e) => setNotes(e.currentTarget.value)} />
      </label>
      {initial ? (
        <label className={styles.field}>
          <span>Motivo del cambio</span>
          <input type="text" maxLength={300} value={reason} onChange={(e) => setReason(e.currentTarget.value)} />
        </label>
      ) : null}
      <div className={styles.saveBar}>
        {error ? (
          <p className={styles.error} role="alert">
            {error}
          </p>
        ) : null}
        {repeated ? (
          <div className={styles.repeated} role="alert">
            <p>{repeated}</p>
            <button type="button" className={styles.secondary} disabled={busy} onClick={() => void save(true)}>
              Es otra: guardar de todos modos
            </button>
          </div>
        ) : null}
        <div className={styles.actions}>
          <button type="submit" className={styles.primary} disabled={busy || uploading}>
            {busy ? "Guardando…" : uploading ? "Subiendo el archivo…" : "Guardar"}
          </button>
          <Link className={styles.secondary} href={initial ? `/admin/collections/cuentas-por-pagar/${initial.id}` : "/admin/finanzas/por-pagar"}>
            Cancelar
          </Link>
        </div>
      </div>
    </form>
  );
}
