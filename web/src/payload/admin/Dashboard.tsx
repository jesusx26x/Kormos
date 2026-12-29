import Link from "next/link";
import type { AdminViewServerProps, Payload, Where } from "payload";
import type { ReactNode } from "react";
import type { Foto, Producto } from "@/payload-types";
import { BRAND_COLORS, BRAND_NAMES, Monogram, type AdminBrand } from "./Brand";
import { formatDay } from "../finance/days";
import { formatMoney } from "../finance/money";
import { canEditSite, canManageFinance, canRecordExpenses, isDirection, needsTwoStep } from "../roles";
import { getStorageUsage } from "../storage";
import { formatDateTime } from "./dates";
import { StatePill } from "./finance/StatePill";
import { StorageMeter } from "./StorageMeter";
import { thumb } from "./thumb";
import styles from "./admin.module.css";

const ADMIN = "/admin/collections";

/** Enlace a una lista ya filtrada (mismo formato de consulta que usa el panel). */
function listUrl(collection: string, where?: Record<string, string>) {
  if (!where) return `${ADMIN}/${collection}`;
  const params = Object.entries(where).map(([k, v]) => `where[${k}][equals]=${encodeURIComponent(v)}`);
  return `${ADMIN}/${collection}?${params.join("&")}`;
}

type Stat = { label: string; value: number; href: string; tone?: "warn" };
type Gap = { label: string; pieces: { id: number; name: string }[] };
type Recent = { key: string; title: string; kind: string; href: string; image: string | null; updatedAt: string };

const firstPhoto = (images: unknown): string | null => {
  const first = Array.isArray(images) ? images[0] : images;
  return first && typeof first === "object" && typeof (first as Foto).url === "string" ? (first as Foto).url! : null;
};

/** Lo que le puede faltar a una pieza para estar completa en el sitio. */
const GAPS: { label: string; missing: (p: Producto) => boolean }[] = [
  { label: "Medidas", missing: (p) => p.height == null && p.width == null && p.depth == null },
  { label: "Descripción", missing: (p) => !p.description?.trim() },
  { label: "Materiales", missing: (p) => !p.materials?.length },
  { label: "Precio (marcado para mostrarse, sin cifra)", missing: (p) => Boolean(p.showPrice) && p.priceAmount == null },
  { label: "Archivos de descarga", missing: (p) => !p.fileSkp && !p.fileDwg && !p.filePdf },
];
const SHOWN_NAMES = 3;

/** Lista de piezas con esos ids: un filtro que el panel entiende sin campos especiales. */
const piecesUrl = (ids: number[]) => `${ADMIN}/productos?${ids.map((id, i) => `where[id][in][${i}]=${id}`).join("&")}`;

const pieces = (n: number) => (n === 1 ? "1 pieza" : `${n} piezas`);

/** Solo el nombre de pila: "Hola, María", no "Hola, María Fernández Pérez" */
const firstName = (user: unknown) =>
  (user && typeof user === "object" && "name" in user && typeof user.name === "string" && user.name.trim().split(/\s+/)[0]) || "";

/** Inicio del panel. Cada rol ve lo suyo: quien no edita el sitio no recibe ni sus cifras. */
export async function Dashboard(props: AdminViewServerProps) {
  const { payload, user } = props.initPageResult.req;
  const notices = <Notices payload={payload} user={user} />;
  return canEditSite(user) ? <SiteDashboard {...props} notices={notices} /> : <TeamDashboard payload={payload} user={user} notices={notices} />;
}

/** Administración y personal autorizado: registrar, y lo que cada persona registró. */
async function TeamDashboard({ payload, user, notices }: { payload: Payload; user: AdminViewServerProps["initPageResult"]["req"]["user"]; notices: ReactNode }) {
  const name = firstName(user);
  const records = canRecordExpenses(user);
  const mine =
    records && user
      ? (await payload.find({ collection: "movimientos", where: { registeredBy: { equals: user.id } }, sort: "-createdAt", limit: 10, depth: 0, overrideAccess: true })).docs
      : [];
  return (
    <div className={styles.dashboard}>
      <header className={styles.dashHead}>
        <div>
          <p className={styles.eyebrow}>Finanzas</p>
          <h1 className={styles.dashTitle}>{name ? `Hola, ${name}` : "Hola"}</h1>
          <p className={styles.dashLead}>{records ? "Registra cada gasto con la foto de su recibo." : "Activa la verificación en dos pasos para ver las finanzas."}</p>
        </div>
        <div className={styles.headLinks}>
          {canManageFinance(user) ? (
            <Link className={styles.siteLink} href="/admin/finanzas">
              Ver la caja
            </Link>
          ) : null}
          <Link className={styles.siteLink} href="/admin/account">
            Tu cuenta
          </Link>
        </div>
      </header>
      {notices}
      {records ? (
        <>
          <nav className={styles.quick} aria-label="Accesos rápidos">
            <Link href="/admin/finanzas/registrar?tipo=gasto" className={styles.quickItem}>
              <span className={styles.quickPlus} aria-hidden="true">+</span>
              <span>
                <strong>Registrar gasto</strong>
                <small>Con foto del recibo</small>
              </span>
            </Link>
          </nav>
          <section className={styles.panel} aria-labelledby="mios">
            <h2 id="mios" className={styles.panelTitle}>
              Lo último que registraste
            </h2>
            {mine.length === 0 ? <p className={styles.empty}>Todavía nada.</p> : null}
            <ul className={styles.rows}>
              {mine.map((m) => (
                <li key={m.id} className={styles.row}>
                  <span className={styles.rowBody}>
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

/** Lo que pide atención: la verificación en dos pasos sin activar y, para Dirección, los respaldos. */
async function Notices({ payload, user }: { payload: Payload; user: unknown }) {
  const account = user && typeof user === "object" ? user : null;
  const items: { key: string; tone: "warn" | "ok"; text: ReactNode }[] = [];
  if (needsTwoStep(account) && !canManageFinance(account)) {
    items.push({
      key: "dos-pasos",
      tone: "warn",
      text: (
        <>
          Activa la <strong>verificación en dos pasos</strong>: con tu rol hará falta para ver las finanzas. <Link href="/admin/account">Ir a tu cuenta →</Link>
        </>
      ),
    });
  }
  if (isDirection(account)) {
    const { docs } = await payload.find({ collection: "respaldos", sort: "-createdAt", limit: 1, depth: 0, overrideAccess: true });
    const last = docs[0];
    // eslint-disable-next-line react-hooks/purity -- componente de servidor: se calcula en cada petición
    const late = !last || Date.now() - new Date(last.createdAt).getTime() > BACKUP_LATE_MS;
    items.push({
      key: "respaldo",
      tone: late ? "warn" : "ok",
      text: !last ? (
        <>
          <strong>Todavía no hay respaldo automático.</strong> Pide a quien administra el sitio que lo configure antes de registrar datos financieros.
        </>
      ) : (
        <>
          Último respaldo comprobado: {formatDateTime(last.createdAt)}. {late ? <strong>Lleva más de un día de retraso: avisa a quien administra el sitio.</strong> : null}
        </>
      ),
    });
  }
  if (items.length === 0) return null;
  return (
    <ul className={styles.notices} aria-label="Avisos">
      {items.map((i) => (
        <li key={i.key} data-tone={i.tone}>
          <span>{i.text}</span>
        </li>
      ))}
    </ul>
  );
}

/** Cifras por marca, accesos rápidos, lo que falta y los últimos cambios. */
async function SiteDashboard({ initPageResult, notices }: AdminViewServerProps & { notices: ReactNode }) {
  const { payload, user } = initPageResult.req;
  const count = async (collection: "productos" | "proyectos" | "paquetes" | "servicios" | "suscriptores", where?: Where) =>
    (await payload.count({ collection, where, overrideAccess: true })).totalDocs;

  const [kVisible, kHidden, kSoldOut, kOnOrder, aProjects, aServices, rProjects, rPackages, subscribers, products, storage] = await Promise.all([
    count("productos", { published: { equals: true } }),
    count("productos", { published: { equals: false } }),
    count("productos", { status: { equals: "agotado" } }),
    count("productos", { status: { equals: "bajo_pedido" } }),
    count("proyectos", { brand: { equals: "arpad" } }),
    count("servicios", { brand: { equals: "arpad" } }),
    count("proyectos", { brand: { equals: "aracena" } }),
    count("paquetes"),
    count("suscriptores", { status: { equals: "activo" } }),
    payload.find({ collection: "productos", limit: 500, depth: 0, sort: "_order", overrideAccess: true }),
    getStorageUsage(payload),
  ]);

  const brands: { brand: AdminBrand; tagline: string; stats: Stat[]; links: { label: string; href: string }[] }[] = [
    {
      brand: "kormos",
      tagline: "Catálogo y Atelier",
      stats: [
        { label: "Piezas visibles", value: kVisible, href: listUrl("productos", { published: "true" }) },
        { label: "Ocultas", value: kHidden, href: listUrl("productos", { published: "false" }) },
        { label: "Bajo pedido", value: kOnOrder, href: listUrl("productos", { status: "bajo_pedido" }) },
        { label: "Agotadas", value: kSoldOut, href: listUrl("productos", { status: "agotado" }), tone: kSoldOut ? "warn" : undefined },
      ],
      links: [
        { label: "Piezas", href: listUrl("productos") },
        { label: "Categorías", href: listUrl("categorias") },
        { label: "Acabados", href: listUrl("acabados") },
        { label: "Promoción", href: "/admin/globals/promocion" },
      ],
    },
    {
      brand: "arpad",
      tagline: "Arquitectura, diseño y construcción",
      stats: [
        { label: "Proyectos", value: aProjects, href: listUrl("proyectos", { brand: "arpad" }) },
        { label: "Servicios", value: aServices, href: listUrl("servicios", { brand: "arpad" }) },
      ],
      links: [
        { label: "Proceso", href: "/admin/globals/proceso-arpad" },
        { label: "Equipo", href: listUrl("equipo") },
        { label: "Testimonios", href: listUrl("testimonios") },
      ],
    },
    {
      brand: "aracena",
      tagline: "Renders y visualización",
      stats: [
        { label: "Proyectos", value: rProjects, href: listUrl("proyectos", { brand: "aracena" }) },
        { label: "Paquetes", value: rPackages, href: listUrl("paquetes") },
      ],
      links: [
        { label: "Precios por área", href: "/admin/globals/precios-aracena" },
        { label: "Preguntas frecuentes", href: "/admin/globals/preguntas-aracena" },
      ],
    },
  ];

  // Agrupado por lo que falta: una lista de 26 piezas con "Falta: medidas" no dice qué hacer primero
  const gaps: Gap[] = GAPS.map((g) => ({ label: g.label, pieces: products.docs.filter(g.missing).map((p) => ({ id: p.id, name: p.name })) })).filter(
    (g) => g.pieces.length > 0,
  );
  const incomplete = products.docs.filter((p) => GAPS.some((g) => g.missing(p))).length;

  const recentSources = [
    { collection: "productos", kind: "Pieza", title: "name" },
    { collection: "proyectos", kind: "Proyecto", title: "title" },
    { collection: "paquetes", kind: "Paquete", title: "name" },
    { collection: "servicios", kind: "Servicio", title: "title" },
  ] as const;
  const recentLists = await Promise.all(
    recentSources.map(async (s) => {
      const { docs } = await payload.find({ collection: s.collection, limit: 8, sort: "-updatedAt", depth: 1, overrideAccess: true });
      return docs.map((d): Recent => {
        const record = d as unknown as Record<string, unknown>;
        return {
          key: `${s.collection}-${d.id}`,
          title: String(record[s.title] ?? ""),
          kind: s.kind,
          href: `${ADMIN}/${s.collection}/${d.id}`,
          image: firstPhoto(record.images ?? record.cover ?? record.image),
          updatedAt: d.updatedAt,
        };
      });
    }),
  );
  const recent = recentLists
    .flat()
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, 8);

  const name = firstName(user);

  return (
    <div className={styles.dashboard}>
      <header className={styles.dashHead}>
        <div>
          <p className={styles.eyebrow}>Panel del sitio</p>
          <h1 className={styles.dashTitle}>{name ? `Hola, ${name}` : "Hola"}</h1>
          <p className={styles.dashLead}>¿Qué quieres hacer hoy? Todo lo que guardes aquí aparece en el sitio en la siguiente visita.</p>
        </div>
        <div className={styles.headLinks}>
          {canManageFinance(user) ? (
            <Link className={styles.siteLink} href="/admin/finanzas">
              Finanzas
            </Link>
          ) : null}
          <Link className={styles.siteLink} href={listUrl("suscriptores", { status: "activo" })}>
            {subscribers === 1 ? "1 suscriptor" : `${subscribers} suscriptores`}
          </Link>
          <a className={styles.siteLink} href="/" target="_blank" rel="noopener noreferrer">
            Ver el sitio ↗
          </a>
        </div>
      </header>

      {notices}

      {/* Solo cuando el espacio empieza a escasear, antes de los accesos para subir */}
      {storage.level !== "ok" ? <StorageMeter usage={{ ...storage, level: storage.level }} /> : null}

      <nav className={styles.quick} aria-label="Accesos rápidos">
        <Link href={`${ADMIN}/productos/create`} className={styles.quickItem}>
          <span className={styles.quickPlus} aria-hidden="true">+</span>
          <span>
            <strong>Agregar pieza</strong>
            <small>Kormós · catálogo</small>
          </span>
        </Link>
        <Link href={`${ADMIN}/proyectos/create`} className={styles.quickItem}>
          <span className={styles.quickPlus} aria-hidden="true">+</span>
          <span>
            <strong>Agregar proyecto</strong>
            <small>Arpad o Aracena</small>
          </span>
        </Link>
        <Link href={`${ADMIN}/paquetes/create`} className={styles.quickItem}>
          <span className={styles.quickPlus} aria-hidden="true">+</span>
          <span>
            <strong>Agregar paquete</strong>
            <small>Aracena · renders</small>
          </span>
        </Link>
        <Link href={`${ADMIN}/fotos/create`} className={styles.quickItem}>
          <span className={styles.quickPlus} aria-hidden="true">+</span>
          <span>
            <strong>Subir fotos</strong>
            <small>Biblioteca</small>
          </span>
        </Link>
      </nav>

      <section className={styles.brands} aria-label="Marcas">
        {brands.map((b) => (
          <article key={b.brand} className={styles.brandCard} style={{ ["--brand-color" as string]: BRAND_COLORS[b.brand] }}>
            <header className={styles.brandHead}>
              <Monogram brand={b.brand} size={36} color="currentColor" />
              <div>
                <h2 className={styles.brandName}>{BRAND_NAMES[b.brand]}</h2>
                <p className={styles.brandTagline}>{b.tagline}</p>
              </div>
            </header>
            <ul className={styles.stats}>
              {b.stats.map((s) => (
                <li key={s.label}>
                  <Link href={s.href} className={styles.stat} data-tone={s.tone}>
                    <span className={styles.statValue}>{s.value}</span>
                    <span className={styles.statLabel}>{s.label}</span>
                  </Link>
                </li>
              ))}
            </ul>
            <ul className={styles.brandLinks}>
              {b.links.map((l) => (
                <li key={l.href}>
                  <Link href={l.href}>{l.label}</Link>
                </li>
              ))}
            </ul>
          </article>
        ))}
      </section>

      <div className={styles.columns}>
        <section className={styles.panel} aria-labelledby="falta">
          <header className={styles.panelHead}>
            <h2 id="falta" className={styles.panelTitle}>
              Qué falta en las piezas
            </h2>
            <span className={styles.badge} title="Piezas a las que les falta algo">
              {incomplete}
            </span>
          </header>
          {gaps.length === 0 ? (
            <p className={styles.empty}>Todas las piezas tienen sus datos completos.</p>
          ) : (
            <ul className={styles.gaps}>
              {gaps.map((g) => {
                const rest = g.pieces.length - SHOWN_NAMES;
                return (
                  <li key={g.label} className={styles.gap}>
                    <p className={styles.gapHead}>
                      <strong>{g.label}</strong>
                      <span>Falta en {pieces(g.pieces.length)}</span>
                    </p>
                    <p className={styles.gapNames}>
                      {g.pieces.slice(0, SHOWN_NAMES).map((p, i) => (
                        <span key={p.id}>
                          {i > 0 ? ", " : null}
                          <Link href={`${ADMIN}/productos/${p.id}`}>{p.name}</Link>
                        </span>
                      ))}
                      {rest > 0 ? ` y ${pieces(rest)} más` : null}
                    </p>
                    {rest > 0 ? (
                      <Link href={piecesUrl(g.pieces.map((p) => p.id))} className={styles.gapAll}>
                        Ver las {g.pieces.length} piezas →
                      </Link>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className={styles.panel} aria-labelledby="recientes">
          <header className={styles.panelHead}>
            <h2 id="recientes" className={styles.panelTitle}>
              Últimos cambios
            </h2>
          </header>
          <ul className={styles.rows}>
            {recent.map((r) => (
              <li key={r.key}>
                <Link href={r.href} className={styles.row}>
                  <Thumb src={r.image} />
                  <span className={styles.rowBody}>
                    <strong>{r.title}</strong>
                    <small>
                      {r.kind} · {formatDateTime(r.updatedAt)}
                    </small>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

function Thumb({ src }: { src: string | null }) {
  return src ? (
    // eslint-disable-next-line @next/next/no-img-element -- miniatura del panel, ya optimizada por /_next/image
    <img className={styles.thumb} src={thumb(src, 96)} alt="" width={48} height={48} loading="lazy" />
  ) : (
    <span className={styles.thumb} aria-hidden="true" />
  );
}
