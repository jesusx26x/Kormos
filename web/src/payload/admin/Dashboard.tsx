import Image from "next/image";
import Link from "next/link";
import type { AdminViewServerProps, Payload, Where } from "payload";
import type { ReactNode } from "react";
import { BRAND_COLORS, BRAND_NAMES, Monogram } from "./Brand";
import { dayToDb, financeStart, formatDay, formatMonth, shiftMonth, today } from "../finance/days";
import { formatMoney } from "../finance/money";
import { monthDays } from "../finance/period";
import { notices } from "../finance/projects";
import { accountBalances, payables, pendingByCurrency, receivables, totals } from "../finance/queries";
import { canEditSite, canManageFinance, canRecordExpenses, isDirection, needsTwoStep } from "../roles";
import { getStorageUsage } from "../storage";
import { formatDateTime } from "./dates";
import { StatePill } from "./finance/StatePill";
import { BRANDS, RECORD_EXPENSE, TAGLINES, webHome } from "./nav/menu";
import { StorageMeter } from "./StorageMeter";
import shared from "./admin.module.css";
import styles from "./home.module.css";

type User = AdminViewServerProps["initPageResult"]["req"]["user"];

/** Solo el nombre de pila: "Hola, María", no "Hola, María Fernández Pérez" */
const firstName = (user: unknown) =>
  (user && typeof user === "object" && "name" in user && typeof user.name === "string" && user.name.trim().split(/\s+/)[0]) || "";
const dominicanHour = new Intl.DateTimeFormat("en-GB", { timeZone: "America/Santo_Domingo", hour: "2-digit", hourCycle: "h23" });
/** "Buenas tardes, María", según la hora de República Dominicana. */
function greeting(user: unknown) {
  const hour = Number(dominicanHour.format(new Date()));
  const hello = hour < 5 || hour >= 19 ? "Buenas noches" : hour < 12 ? "Buenos días" : "Buenas tardes";
  return firstName(user) ? `${hello}, ${firstName(user)}` : hello;
}

/** Inicio del panel. Cada rol ve lo suyo: quien solo registra gastos no tiene empresas que escoger. */
export async function Dashboard(props: AdminViewServerProps) {
  const { payload, user } = props.initPageResult.req;
  return canEditSite(user) || canManageFinance(user) ? <Home payload={payload} user={user} /> : <TeamDashboard payload={payload} user={user} />;
}

/** Una foto propia de cada marca, de las que ya están en el sitio. */
const PHOTOS = { kormos: "/media/kormos/kormos-interior-butacas.jpg", arpad: "/media/arpad/arpad-villa-2.jpg", aracena: "/media/aracena/aracena-terraza-mar.jpg" } as const;
type Figure = { label: string; value: string; note?: string; late?: boolean; href: string };

/** El grupo completo arriba, las tres empresas como puertas de entrada y, debajo, solo lo que pide atención. */
async function Home({ payload, user }: { payload: Payload; user: User }) {
  const site = canEditSite(user);
  const finance = canManageFinance(user);
  const [group, web, attention, storage] = await Promise.all([finance ? groupFinances(payload) : null, site ? webFigures(payload) : null, pendingItems(payload, user), site ? getStorageUsage(payload) : null]);
  // Quien no maneja las finanzas recibe el resumen de las páginas web
  const figures = group?.figures ?? web?.figures ?? [];
  const day = formatDay(dayToDb(today()));
  return (
    <div className={`${styles.home} panel-inicio`}>
      <section className={styles.group} aria-label="Resumen de las tres empresas">
        <header className={styles.head}>
          <div>
            <h1>{greeting(user)}</h1>
            <p>Kormós, Arpad y Aracena en un solo lugar · {day}</p>
          </div>
          {group ? (
            <Link className={styles.balance} href="/admin/finanzas" style={{ ["--i" as string]: 1 }}>
              <span>Balance de las tres empresas</span>
              <strong>{formatMoney(group.balance)}</strong>
            </Link>
          ) : null}
        </header>
        <ul className={styles.figures}>
          {figures.map((f, i) => (
            <li key={f.label} style={{ ["--i" as string]: i + 2 }}>
              <Link href={f.href}>
                <span>{f.label}</span>
                <strong>{f.value}</strong>
                {f.note ? <small data-tone={f.late ? "out" : undefined}>{f.note}</small> : null}
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className={styles.doors} aria-label="Empresas">
        {BRANDS.map((brand, i) => {
          const company = group?.companies.get(brand);
          return (
            <article key={brand} className={styles.door} style={{ ["--brand-color" as string]: BRAND_COLORS[brand], ["--i" as string]: i }}>
              <div className={styles.photo}>
                <Image src={PHOTOS[brand]} alt="" fill sizes="(max-width: 768px) 100vw, 33vw" loading="eager" />
              </div>
              <div className={styles.name}>
                <Monogram brand={brand} size={48} color="currentColor" />
                <div>
                  <h2>{BRAND_NAMES[brand]}</h2>
                  <p>{TAGLINES[brand]}</p>
                </div>
              </div>
              <nav aria-label={BRAND_NAMES[brand]}>
                {web ? (
                  <Link href={webHome(brand)}>
                    Página web <small>{web.published[brand]}</small>
                  </Link>
                ) : null}
                {finance || needsTwoStep(user) ? (
                  <Link href={`/admin/finanzas${company ? `?empresa=${company.id}` : ""}`}>
                    Finanzas {company ? <small>{formatMoney(company.balance)}</small> : null}
                  </Link>
                ) : null}
              </nav>
            </article>
          );
        })}
      </section>

      <div className={styles.below}>
        <Attention items={attention} />
        {storage && storage.level !== "ok" ? <StorageMeter usage={{ ...storage, level: storage.level }} /> : null}
      </div>
    </div>
  );
}

function Attention({ items }: { items: Pending[] }) {
  if (items.length === 0) return null;
  return (
    <section className={shared.attention} aria-labelledby="atencion">
      <h2 id="atencion" className={shared.panelTitle}>
        Necesita tu atención
      </h2>
      <ul>
        {items.map((i) => (
          <li key={i.key} data-tone={i.tone}>
            {i.href ? <Link href={i.href}>{i.text}</Link> : <span>{i.text}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** Las tres empresas sumadas, y el balance de cada una para su puerta. */
async function groupFinances(payload: Payload) {
  const month = today().slice(0, 7) < financeStart().slice(0, 7) ? financeStart().slice(0, 7) : today().slice(0, 7);
  const before = shiftMonth(month, -1);
  const [companies, balances, now, last, owed, owing] = await Promise.all([
    payload.find({ collection: "empresas", where: { active: { equals: true } }, pagination: false, depth: 0, overrideAccess: true }).then(({ docs }) => Promise.all(docs.map(async (c) => ({ id: c.id, brand: c.brand, balance: sum(await accountBalances(payload, c.id)) })))),
    accountBalances(payload),
    totals(payload, monthDays(month)),
    before >= financeStart().slice(0, 7) ? totals(payload, monthDays(before)) : null,
    receivables(payload).then((list) => list.filter((r) => r.left > 0)),
    payables(payload).then((list) => list.filter((p) => p.left > 0)),
  ]);
  const report = `/admin/finanzas/reportes?ver=mes&fecha=${month}-01`;
  const name = (m: string) => formatMonth(m).split(" ")[0];
  const compared = (value: number | undefined) => (value === undefined ? `En ${name(month)}` : `En ${name(before)}: ${formatMoney(value).replace(" ", "\u00a0")}`);
  const pending = (list: { currency: "DOP" | "USD"; left: number; status: string }[], none: string, one: string, many: string) => {
    const late = list.filter((x) => x.status === "vencida").length;
    return {
      value: list.length === 0 ? formatMoney(0) : pendingByCurrency(list).map((x) => formatMoney(x.amount, x.currency)).join(" + "),
      note: list.length === 0 ? none : late > 0 ? `${plural(late, "vencida", "vencidas")} de ${list.length}` : plural(list.length, one, many),
      late: late > 0,
    };
  };
  const figures: Figure[] = [
    { label: `Resultado de ${name(month)}`, value: formatMoney(now.result), note: compared(last?.result), href: report },
    { label: "Ingresos cobrados", value: formatMoney(now.income), note: compared(last?.income), href: report },
    { label: "Gastos", value: formatMoney(now.expense), note: compared(last?.expense), href: report },
    { label: "Por cobrar", ...pending(owed, "Nadie debe nada", "factura", "facturas"), href: "/admin/finanzas/por-cobrar" },
    { label: "Por pagar", ...pending(owing, "No se debe nada", "cuenta", "cuentas"), href: "/admin/finanzas/por-pagar" },
  ];
  return { balance: sum(balances), figures, companies: new Map(companies.map((c) => [c.brand, c])) };
}
const sum = (list: { base: number }[]) => list.reduce((total, b) => total + b.base, 0);

/** Lo que hay publicado en las tres páginas. */
async function webFigures(payload: Payload) {
  const count = async (collection: "productos" | "proyectos" | "suscriptores", where: Where) => (await payload.count({ collection, where, overrideAccess: true })).totalDocs;
  const published = { published: { equals: true } };
  const [pieces, arpad, aracena, subscribers] = await Promise.all([
    count("productos", published),
    count("proyectos", { and: [published, { brand: { equals: "arpad" } }] }),
    count("proyectos", { and: [published, { brand: { equals: "aracena" } }] }),
    count("suscriptores", { status: { equals: "activo" } }),
  ]);
  const list = "/admin/collections";
  const figures: Figure[] = [
    { label: "Piezas de Kormós", value: String(pieces), note: "Publicadas", href: `${list}/productos?where[published][equals]=true` },
    { label: "Proyectos de Arpad", value: String(arpad), note: "Publicados", href: `${list}/proyectos?where[brand][equals]=arpad&where[published][equals]=true` },
    { label: "Proyectos de Aracena", value: String(aracena), note: "Publicados", href: `${list}/proyectos?where[brand][equals]=aracena&where[published][equals]=true` },
    { label: "Suscriptores", value: String(subscribers), note: "Reciben los avisos", href: `${list}/suscriptores?where[status][equals]=activo` },
  ];
  return { figures, published: { kormos: plural(pieces, "pieza", "piezas"), arpad: plural(arpad, "proyecto", "proyectos"), aracena: plural(aracena, "proyecto", "proyectos") } };
}

/** Administración sin verificación y personal autorizado: registrar, y lo que cada persona registró. */
async function TeamDashboard({ payload, user }: { payload: Payload; user: User }) {
  const records = canRecordExpenses(user);
  const [mine, attention] = await Promise.all([
    records && user ? payload.find({ collection: "movimientos", where: { registeredBy: { equals: user.id } }, sort: "-createdAt", limit: 10, depth: 0, overrideAccess: true }).then((r) => r.docs) : [],
    pendingItems(payload, user),
  ]);
  return (
    <div className={shared.dashboard}>
      <header className={shared.dashHead}>
        <div>
          <h1 className={shared.dashTitle}>{greeting(user)}</h1>
          <p className={shared.dashLead}>{records ? "Registra cada gasto con la foto de su recibo." : "Activa la verificación en dos pasos para ver las finanzas."}</p>
        </div>
      </header>
      <Attention items={attention} />
      {records ? (
        <>
          <nav className={shared.quick} aria-label="Accesos rápidos">
            <Link href={RECORD_EXPENSE.href} className={shared.quickItem}>
              <span className={shared.quickPlus} aria-hidden="true">+</span>
              <span>
                <strong>Registrar gasto</strong>
                <small>Con foto del recibo</small>
              </span>
            </Link>
          </nav>
          <section className={shared.panel} aria-labelledby="mios">
            <h2 id="mios" className={shared.panelTitle}>
              Lo último que registraste
            </h2>
            {mine.length === 0 ? <p className={shared.empty}>Todavía nada.</p> : null}
            <ul className={shared.rows}>
              {mine.map((m) => (
                <li key={m.id} className={shared.row}>
                  <span className={shared.rowBody}>
                    <strong>{m.concept}</strong>
                    <small>
                      {formatDay(m.date)} · {formatMoney(m.amount, m.currency)}
                    </small>
                  </span>
                  <StatePill state={m.state} />
                </li>
              ))}
            </ul>
          </section>
        </>
      ) : null}
    </div>
  );
}

const BACKUP_LATE_MS = 36 * 60 * 60 * 1000;
/** Más que esto deja de ser «lo que pide atención»: el resto está en el resumen de finanzas. */
const MAX_MONEY = 4;
type Pending = { key: string; tone: "out" | "order"; text: ReactNode; href?: string };

/** Lo que alguien tiene que hacer. Si todo está al día no hay nada: ni siquiera se avisa. */
async function pendingItems(payload: Payload, user: User): Promise<Pending[]> {
  const items: Pending[] = [];
  if (needsTwoStep(user) && !canManageFinance(user)) {
    items.push({ key: "dos-pasos", tone: "out", href: "/admin/account", text: "Activa la verificación en dos pasos en tu cuenta: hace falta para ver las finanzas." });
  }
  if (isDirection(user)) {
    const { docs } = await payload.find({ collection: "respaldos", sort: "-createdAt", limit: 1, depth: 0, overrideAccess: true });
    const last = docs[0];
    const late = !last || Date.now() - new Date(last.createdAt).getTime() > BACKUP_LATE_MS;
    if (late) {
      items.push({
        key: "respaldo",
        tone: "out",
        text: last ? `El último respaldo es del ${formatDateTime(last.createdAt)}: lleva más de un día de retraso. Avisa a quien administra el sitio.` : "Todavía no hay respaldo automático. Pide a quien administra el sitio que lo configure antes de registrar datos financieros.",
      });
    }
  }
  if (canManageFinance(user)) {
    const [approve, money] = await Promise.all([payload.count({ collection: "movimientos", where: { state: { equals: "por-aprobar" } }, overrideAccess: true }), notices(payload, null)]);
    if (approve.totalDocs > 0) {
      items.push({ key: "aprobar", tone: "order", href: "/admin/collections/movimientos?where[state][equals]=por-aprobar", text: approve.totalDocs === 1 ? "1 gasto por aprobar." : `${approve.totalDocs} gastos por aprobar.` });
    }
    items.push(...money.slice(0, MAX_MONEY));
    if (money.length > MAX_MONEY) items.push({ key: "mas", tone: "order", href: "/admin/finanzas", text: `Y ${money.length - MAX_MONEY} avisos más en el resumen de finanzas.` });
  }
  return items;
}
