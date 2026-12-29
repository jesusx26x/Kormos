import Link from "next/link";
import { redirect } from "next/navigation";
import type { AdminViewServerProps, Payload, Where } from "payload";
import type { Foto, Producto } from "@/payload-types";
import { canManageFinance } from "../roles";
import { BRAND_COLORS, BRAND_NAMES, Monogram, type AdminBrand } from "./Brand";
import { formatDateTime } from "./dates";
import { Screen } from "./finance/Screen";
import { isBrand, isGroup, pathOf, WEB_ACTION, webMenu, type Item } from "./nav/menu";
import { thumb } from "./thumb";
import styles from "./admin.module.css";

const ADMIN = "/admin/collections";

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

const firstPhoto = (images: unknown): string | null => {
  const first = Array.isArray(images) ? images[0] : images;
  return first && typeof first === "object" && typeof (first as Foto).url === "string" ? (first as Foto).url! : null;
};

/** De qué se muestran los últimos cambios en cada marca. */
const SOURCES = {
  kormos: [{ collection: "productos", kind: "Pieza", title: "name", branded: false }],
  arpad: [
    { collection: "proyectos", kind: "Proyecto", title: "title", branded: true },
    { collection: "servicios", kind: "Servicio", title: "title", branded: true },
  ],
  aracena: [
    { collection: "proyectos", kind: "Proyecto", title: "title", branded: true },
    { collection: "paquetes", kind: "Paquete", title: "name", branded: false },
  ],
} as const;
const RECENT = 4;

async function recentChanges(payload: Payload, brand: AdminBrand) {
  const lists = await Promise.all(
    SOURCES[brand].map(async (s) => {
      const { docs } = await payload.find({ collection: s.collection, where: s.branded ? { brand: { equals: brand } } : {}, limit: RECENT, sort: "-updatedAt", depth: 1, overrideAccess: true });
      return docs.map((d) => {
        const record = d as unknown as Record<string, unknown>;
        return { key: `${s.collection}-${d.id}`, title: String(record[s.title] ?? ""), kind: s.kind, href: `${ADMIN}/${s.collection}/${d.id}`, image: firstPhoto(record.images ?? record.cover ?? record.image), updatedAt: d.updatedAt };
      });
    }),
  );
  return lists
    .flat()
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .slice(0, RECENT);
}

/** /admin/empresa?marca=kormos: lo que se puede hacer en la página web de una marca. */
export function BrandHome(props: AdminViewServerProps) {
  const brand = props.searchParams?.marca;
  if (!isBrand(brand)) redirect("/admin");
  return <Screen props={props} need="site" render={() => Home(props, brand)} />;
}

async function Home({ initPageResult }: AdminViewServerProps, brand: AdminBrand) {
  const { payload, user } = initPageResult.req;
  const menu = webMenu(brand);
  const own = menu.filter((e): e is Item => !isGroup(e));
  const groups = menu.filter(isGroup);

  /** Cuántas fichas hay detrás de cada función. Las páginas únicas no llevan número. */
  const countOf = async (item: Item) => {
    const slug = pathOf(item.href).startsWith(`${ADMIN}/`) ? pathOf(item.href).slice(ADMIN.length + 1) : null;
    if (!slug) return null;
    const where: Where = item.href.includes("where[brand]") ? { brand: { equals: brand } } : {};
    return (await payload.count({ collection: slug as "productos", where, overrideAccess: true })).totalDocs;
  };
  const [counts, recent, products, companies] = await Promise.all([
    Promise.all(own.map(countOf)),
    recentChanges(payload, brand),
    brand === "kormos" ? payload.find({ collection: "productos", limit: 500, depth: 0, sort: "_order", overrideAccess: true }).then((r) => r.docs) : [],
    canManageFinance(user) ? payload.find({ collection: "empresas", where: { brand: { equals: brand } }, limit: 1, depth: 0, overrideAccess: true }).then((r) => r.docs) : [],
  ]);
  // Agrupado por lo que falta: una lista de 26 piezas con "Falta: medidas" no dice qué hacer primero
  const gaps = GAPS.map((g) => ({ label: g.label, pieces: products.filter(g.missing) })).filter((g) => g.pieces.length > 0);
  const incomplete = products.filter((p) => GAPS.some((g) => g.missing(p))).length;
  const action = WEB_ACTION[brand];

  return (
    <>
      <header className={styles.brandBand} style={{ ["--brand-color" as string]: BRAND_COLORS[brand] }}>
        <Monogram brand={brand} size={52} color="currentColor" />
        <div>
          <p>Página web</p>
          <h1>{BRAND_NAMES[brand]}</h1>
        </div>
        <nav aria-label="Accesos">
          <Link href={action.href} data-main>
            {action.label}
          </Link>
          <a href={`/${brand}`} target="_blank" rel="noopener noreferrer">
            Ver la página ↗
          </a>
          {companies[0] ? <Link data-in-menu href={`/admin/finanzas?empresa=${companies[0].id}`}>Finanzas</Link> : null}
        </nav>
      </header>

      <ul className={styles.functions}>
        {own.map((item, i) => (
          <li key={item.label}>
            <Link href={item.href}>
              <strong>{item.label}</strong>
              {counts[i] === null ? null : <span>{counts[i]}</span>}
              <small>{item.help}</small>
            </Link>
          </li>
        ))}
      </ul>

      {gaps.length > 0 ? (
        <details className={styles.fold}>
          <summary>
            Qué falta en las piezas <span className={styles.badge}>{incomplete}</span>
          </summary>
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
        </details>
      ) : null}

      <div className={styles.columns}>
        {recent.length > 0 ? (
          <section aria-labelledby="recientes">
            <h2 id="recientes" className={styles.panelTitle}>
              Últimos cambios
            </h2>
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
        ) : null}
        {groups.map((g) => (
          <section key={g.label} aria-labelledby="comun">
            <h2 id="comun" className={styles.panelTitle}>
              {g.label}
            </h2>
            <ul className={styles.rows}>
              {g.items.map((item) => (
                <li key={item.label}>
                  <Link href={item.href} className={styles.row}>
                    <span className={styles.rowBody}>
                      <strong>{item.label}</strong>
                      <small>{item.help}</small>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </>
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
