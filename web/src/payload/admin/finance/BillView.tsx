import Link from "next/link";
import type { AdminViewServerProps, Payload } from "payload";
import type { Cotizacione, Factura } from "@/payload-types";
import { catalogItems } from "../../finance/catalogItems";
import { addWorkdays, dbToDay, today } from "../../finance/days";
import { formatMoney } from "../../finance/money";
import shared from "../admin.module.css";
import { companyInUse } from "../nav/menu";
import { BillForm, type BillInitial, type BillKind } from "./BillForm";
import { Screen } from "./Screen";
import styles from "./finance.module.css";

type Mode = "nueva" | "editar" | "copiar" | "corregir";
const TEXTS: Record<BillKind, { list: string; lost: string; titles: Record<Mode, string>; leads: Record<Mode, string> }> = {
  facturas: {
    list: "Ver las facturas",
    lost: "Esa factura no existe o ya cambió de estado.",
    titles: { nueva: "Nueva factura interna", editar: "Editar borrador", copiar: "Copia de una factura", corregir: "Corregir factura" },
    leads: {
      nueva: "Se guarda como borrador para revisarla. Al emitirla recibe su número y ya no cambia.",
      editar: "Todavía no tiene número: puedes cambiar lo que quieras.",
      copiar: "Con los mismos datos, para no escribirlos de nuevo.",
      corregir: "Se anula la original y se emite esta con un número nuevo. Lo ya cobrado pasa a la nueva.",
    },
  },
  cotizaciones: {
    list: "Ver las cotizaciones",
    lost: "Esa cotización no existe o ya cambió de estado.",
    titles: { nueva: "Nueva cotización", editar: "Editar borrador", copiar: "Copia de una cotización", corregir: "Cambiar cotización" },
    leads: {
      nueva: "Se guarda como borrador para revisarla. Al emitirla recibe su número y su PDF.",
      editar: "Todavía no tiene número: puedes cambiar lo que quieras.",
      copiar: "Con los mismos datos, para no escribirlos de nuevo.",
      corregir: "Se emite esta versión con un número nuevo. La anterior queda anulada en el historial.",
    },
  },
};
const idOf = (value: unknown) => (value && typeof value === "object" && "id" in value ? (value.id as number) : ((value as number | null | undefined) ?? null));
const day = (value: string | null | undefined) => (value ? dbToDay(value) : "");

const initialOf = (doc: Cotizacione | Factura, dates: boolean): BillInitial => ({
  id: doc.id,
  company: idOf(doc.company),
  project: idOf(doc.project),
  client: doc.clientName ?? "",
  concept: doc.concept,
  currency: doc.currency,
  lines: (doc.lines ?? []).map(({ description, quantity, unitPrice }) => ({ description, quantity, unitPrice })),
  discountType: doc.discountType,
  discountValue: doc.discountValue,
  depositPercent: doc.depositPercent ?? null,
  date: dates ? day(doc.date) : "",
  dueDate: dates ? day(doc.dueDate) : "",
  terms: doc.terms ?? "",
  notes: doc.notes ?? "",
  deliveryTime: "deliveryTime" in doc ? (doc.deliveryTime ?? "") : "",
});

const lastTermsOf = async (payload: Payload, companies: { id: number }[]) =>
  (
    await Promise.all(
      companies.map(async ({ id }) => {
        const { docs } = await payload.find({ collection: "cotizaciones", where: { company: { equals: id }, state: { not_equals: "anulada" } }, sort: "-createdAt", limit: 1, depth: 0, overrideAccess: true });
        return { company: id, terms: docs[0]?.terms ?? "", deliveryTime: docs[0]?.deliveryTime ?? "" };
      }),
    )
  ).filter((t) => t.terms || t.deliveryTime);

/** /admin/finanzas/factura, o ?editar=3, ?copiar=3, ?corregir=3, ?cotizacion=3 (y &monto= en centavos, si es una parte) */
export const InvoiceView = (props: AdminViewServerProps) => <Bill props={props} kind="facturas" />;
/** /admin/finanzas/cotizacion, con las mismas opciones */
export const QuoteView = (props: AdminViewServerProps) => <Bill props={props} kind="cotizaciones" />;

function Bill({ props, kind }: { props: AdminViewServerProps; kind: BillKind }) {
  const { payload } = props.initPageResult.req;
  return (
    <Screen
      props={props}
      need="manage"
      render={async () => {
        const query = props.searchParams ?? {};
        const texts = TEXTS[kind];
        const mode: Mode = query.editar ? "editar" : query.corregir ? "corregir" : query.copiar ? "copiar" : "nueva";
        const list = async (collection: "empresas" | "clientes" | "proyectos-clientes") => (await payload.find({ collection, where: { active: { equals: true } }, sort: "name", pagination: false, depth: 0, overrideAccess: true })).docs;
        const find = async (collection: BillKind, id: unknown) => (await payload.findByID({ collection, id: Number(id), depth: 0, disableErrors: true, overrideAccess: true })) as Cotizacione | Factura | null;
        const [companies, clients, projects, doc] = await Promise.all([list("empresas"), list("clientes"), list("proyectos-clientes"), mode === "nueva" ? null : find(kind, query[mode])]);

        const open: string[] = kind === "facturas" ? ["emitida"] : ["emitida", "aprobada", "rechazada"];
        let lost = mode !== "nueva" && (!doc || (mode === "editar" && doc.state !== "borrador") || (mode === "corregir" && !open.includes(doc.state)));
        let initial = doc && !lost ? initialOf(doc, mode !== "copiar") : undefined;

        // De qué cotización sale: la que se pide facturar, o la que ya tenía la factura
        const source = kind === "cotizaciones" || mode === "copiar" ? null : mode === "nueva" ? query.cotizacion : idOf((doc as Factura | null)?.quote);
        const approved = source ? ((await find("cotizaciones", source)) as Cotizacione | null) : null;
        let quote;
        if (source && !lost) {
          const billed = approved ? (await payload.find({ collection: "facturas", where: { quote: { equals: approved.id }, state: { equals: "emitida" } }, pagination: false, depth: 0, overrideAccess: true })).docs.reduce((a, f) => (mode === "corregir" && f.id === doc!.id ? a : a + f.total), 0) : 0;
          const left = approved ? approved.total - billed : 0;
          if (!approved || (mode === "nueva" && (approved.state !== "aprobada" || left <= 0))) lost = true;
          else {
            quote = { id: approved.id, number: approved.number!, left: formatMoney(left, approved.currency) };
            if (mode === "nueva") {
              const asked = Number(query.monto);
              const part = Number.isSafeInteger(asked) && asked > 0 && asked < left ? asked : left;
              initial = initialOf(approved, false);
              // Completa lleva las mismas líneas; una parte, una sola línea con su monto
              if (part < approved.total) initial = { ...initial, lines: [{ description: `Parte de «${approved.concept}», cotización ${approved.number}`, quantity: 1, unitPrice: part }], discountType: "monto", discountValue: 0, depositPercent: null };
            }
          }
        }
        const [items, lastTerms] = lost ? [[], []] : await Promise.all([catalogItems(payload, companies as { id: number; brand?: string | null }[]), lastTermsOf(payload, companies)]);
        return (
          <div className={styles.registerPage}>
            <header>
              <p className={shared.eyebrow}>Finanzas</p>
              <h1 className={shared.dashTitle}>{lost ? "No se puede abrir" : texts.titles[mode]}</h1>
              <p className={shared.dashLead}>{!lost ? texts.leads[mode] : source && !doc ? "Esa cotización no está aprobada o ya se facturó completa." : texts.lost}</p>
            </header>
            {lost ? (
              <Link className={shared.siteLink} href={`/admin/collections/${kind}`}>
                {texts.list}
              </Link>
            ) : (
              <BillForm
                key={`${mode}-${initial?.id ?? 0}`}
                kind={kind}
                quote={quote}
                mode={mode}
                initial={initial}
                today={today()}
                company={companyInUse(companies as { id: number; brand?: string }[], props.initPageResult.req.headers)}
                companies={companies.map((c) => ({ id: c.id, name: c.name, depositPercent: "depositPercent" in c ? (c.depositPercent ?? null) : null }))}
                validUntil={addWorkdays(today(), 7)}
                clients={clients.map((c) => ({ id: c.id, name: c.name, phone: ("phone" in c && c.phone) || "", email: ("email" in c && c.email) || "", address: ("address" in c && c.address) || "" }))}
                projects={projects.flatMap((p) => ("company" in p && p.status !== "cancelado" ? [{ id: p.id, name: p.name, company: idOf(p.company)!, client: idOf(p.client), depositPercent: p.depositPercent ?? null }] : []))}
                items={items}
                lastTerms={lastTerms}
              />
            )}
          </div>
        );
      }}
    />
  );
}
