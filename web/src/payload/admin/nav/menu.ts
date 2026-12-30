import type { AdminBrand } from "../Brand";

// Qué hay en el panel y dónde. El menú, el inicio y la página de cada empresa
// salen de aquí: una función nueva se agrega una sola vez. Sin dependencias de
// servidor: también lo usa el navegador.

export type Item = {
  label: string;
  href: string;
  /** Qué se hace ahí, en una frase */
  help: string;
  /** Otras rutas que son parte de lo mismo: la ficha, el formulario… */
  also?: string[];
};
export type Group = { label: string; items: Item[] };
export type Entry = Item | Group;
export type Company = { id: number; brand: AdminBrand };
export const isGroup = (e: Entry): e is Group => "items" in e;

/** En el orden de siempre: Kormós, Arpad, Aracena. */
export const BRANDS = ["kormos", "arpad", "aracena"] as const satisfies AdminBrand[];
export const isBrand = (value: unknown): value is AdminBrand => typeof value === "string" && (BRANDS as readonly string[]).includes(value);
export const TAGLINES: Record<AdminBrand, string> = { kormos: "Muebles y piezas de autor", arpad: "Arquitectura, diseño y construcción", aracena: "Renders y visualización" };

const list = (slug: string) => `/admin/collections/${slug}`;
const global = (slug: string) => `/admin/globals/${slug}`;
const ofBrand = (slug: string, brand: AdminBrand) => `${list(slug)}?where[brand][equals]=${brand}`;

/** Lo que comparten las tres páginas web. */
const LIBRARY: Group = {
  label: "Para las tres marcas",
  items: [
    { label: "Fotos", href: list("fotos"), help: "Todas las fotos del sitio." },
    { label: "Archivos", href: list("archivos"), help: "Planos y modelos para descargar." },
    { label: "Suscriptores", href: list("suscriptores"), help: "Quién recibe los avisos por correo." },
    { label: "Datos y portada", href: global("marcas"), help: "La presentación, las redes y las fotos de portada de cada marca." },
    { label: "Legal y medición", href: global("legal"), help: "Quién responde por el sitio y la medición de visitas." },
  ],
};

export function webMenu(brand: AdminBrand): Entry[] {
  const own: Record<AdminBrand, Item[]> = {
    kormos: [
      { label: "Piezas", href: list("productos"), help: "El catálogo: fotos, medidas, precios y si están disponibles." },
      { label: "Categorías", href: list("categorias"), help: "Cómo se agrupan las piezas en el catálogo." },
      { label: "Acabados", href: list("acabados"), help: "Maderas, telas y colores que se pueden escoger." },
      { label: "Promoción", href: global("promocion"), help: "El descuento de lanzamiento y su cupón." },
    ],
    arpad: [
      { label: "Proyectos", href: ofBrand("proyectos", brand), help: "Las obras que se muestran en su página." },
      { label: "Servicios", href: ofBrand("servicios", brand), help: "Lo que ofrece el estudio." },
      { label: "Proceso", href: global("proceso-arpad"), help: "Los pasos de trabajo, de la primera visita a la entrega." },
      { label: "Equipo", href: ofBrand("equipo", brand), help: "Las personas del estudio." },
      { label: "Testimonios", href: ofBrand("testimonios", brand), help: "Lo que dicen los clientes." },
    ],
    aracena: [
      { label: "Proyectos", href: ofBrand("proyectos", brand), help: "Los renders que se muestran en su página." },
      { label: "Paquetes", href: list("paquetes"), help: "Lo que incluye cada paquete y su precio." },
      { label: "Precios por área", href: global("precios-aracena"), help: "La tabla de precios por metro cuadrado." },
      { label: "Preguntas frecuentes", href: global("preguntas-aracena"), help: "Las dudas que se responden en la página." },
    ],
  };
  return [...own[brand], LIBRARY];
}

/** La acción más usada de cada página web. */
export const WEB_ACTION: Record<AdminBrand, { label: string; href: string }> = {
  kormos: { label: "Agregar pieza", href: `${list("productos")}/create` },
  arpad: { label: "Agregar proyecto", href: `${list("proyectos")}/create` },
  aracena: { label: "Agregar proyecto", href: `${list("proyectos")}/create` },
};
export const RECORD_EXPENSE = { label: "Registrar gasto", href: "/admin/finanzas/registrar?tipo=gasto" };

/** Listas de finanzas que se pueden ver de una sola empresa, y en qué campos se busca. */
const SCOPED: Record<string, string[]> = {
  movimientos: ["company", "toCompany", "splits.company"],
  cotizaciones: ["company"],
  facturas: ["company"],
};
export const scopeQuery = (slug: string, company: number) => SCOPED[slug].map((field, i) => `where[or][${i}][${field}][equals]=${company}`).join("&");
const scoped = (slug: string, company: number | null) => (company ? `${list(slug)}?${scopeQuery(slug, company)}` : list(slug));
const screen = (path: string, company: number | null) => `/admin/finanzas${path}${company ? `?empresa=${company}` : ""}`;

/** Con una empresa, solo lo suyo; con `null`, las tres juntas. */
export function financeMenu(company: number | null): Entry[] {
  return [
    { label: "Resumen", href: screen("", company), help: "Cuánto hay, cómo va el mes y qué está pendiente." },
    { label: "Movimientos", href: scoped("movimientos", company), help: "Cada gasto, ingreso y transferencia.", also: ["/admin/finanzas/buscar"] },
    {
      label: "Ventas y cobros",
      items: [
        { label: "Cotizaciones", href: scoped("cotizaciones", company), help: "Preparar, enviar y dar seguimiento.", also: ["/admin/finanzas/cotizacion"] },
        { label: "Facturas internas", href: scoped("facturas", company), help: "Lo que se le cobra a cada cliente.", also: ["/admin/finanzas/factura"] },
        { label: "Por cobrar", href: screen("/por-cobrar", company), help: "Quién debe, cuánto y desde cuándo." },
        { label: "Clientes", href: list("clientes"), help: "Sus datos y a qué se les cobra." },
      ],
    },
    {
      label: "Compras y pagos",
      items: [
        { label: "Por pagar", href: screen("/por-pagar", company), help: "Lo que se debe y cuándo vence.", also: [list("cuentas-por-pagar"), "/admin/finanzas/cuenta-por-pagar"] },
        { label: "Proveedores", href: list("proveedores"), help: "A quién se le compra.", also: ["/admin/finanzas/proveedor"] },
      ],
    },
    { label: "Proyectos", href: screen("/proyectos", company), help: "Cuánto cuesta y cuánto deja cada trabajo.", also: [list("proyectos-clientes"), "/admin/finanzas/proyecto"] },
    { label: "Reportes", href: screen("/reportes", company), help: "Por día, semana, mes o año, en PDF y Excel." },
    {
      label: "Banco y cierre",
      items: [
        { label: "Conciliar", href: "/admin/finanzas/conciliar", help: "Comparar con el estado de cuenta." },
        { label: "Cierre de mes", href: screen("/cierre", company), help: "Dejar fijo un mes terminado y entregarlo al contador." },
      ],
    },
    {
      label: "Configurar",
      items: [
        { label: "Cuentas", href: list("cuentas"), help: "De dónde sale y a dónde entra el dinero." },
        { label: "Categorías", href: list("categorias-finanzas"), help: "En qué se gasta y por qué se cobra." },
        { label: "Datos de las empresas", href: list("empresas"), help: "Lo que sale en cotizaciones y facturas." },
      ],
    },
  ];
}

export const SETTINGS: Group = {
  label: "Ajustes",
  items: [
    { label: "Usuarios", href: list("usuarios"), help: "Quién entra y qué puede hacer." },
    { label: "Historial de cambios", href: list("bitacora"), help: "Quién cambió qué, y cuándo." },
    { label: "Respaldos", href: list("respaldos"), help: "Las copias de seguridad." },
  ],
};

export const pathOf = (href: string) => href.split("?")[0];
const inside = (pathname: string, path: string) => pathname === path || pathname.startsWith(`${path}/`);
/** Las pantallas empiezan todas por /admin/finanzas: el resumen es solo esa. */
export const isCurrent = (item: Item, pathname: string) =>
  (pathOf(item.href) === "/admin/finanzas" ? pathname === "/admin/finanzas" : inside(pathname, pathOf(item.href))) || Boolean(item.also?.some((p) => inside(pathname, p)));

const flat = (menu: Entry[]) => menu.flatMap((e) => (isGroup(e) ? e.items : [e]));
export type Place = { area: "web" | "finanzas" | null; brand: AdminBrand | null };

/** Sin «empresa» en la dirección, estas pantallas suman las tres. */
const TOGETHER = ["", "/por-cobrar", "/por-pagar", "/proyectos", "/reportes", "/cierre"].map((p) => `/admin/finanzas${p}`);

/** En qué empresa y en qué parte se está. Si la dirección no lo dice (una ficha, las fotos), vale la última escogida. */
export function placeOf(pathname: string, query: { get(name: string): string | null }, companies: Company[], last: AdminBrand | null): Place {
  const byId = (value: string | null) => companies.find((c) => String(c.id) === value)?.brand ?? null;
  if (pathname === "/admin/empresa") {
    const brand = query.get("marca");
    return isBrand(brand) ? { area: "web", brand } : { area: null, brand: null };
  }
  if (flat(financeMenu(null)).some((i) => isCurrent(i, pathname)) || inside(pathname, "/admin/finanzas")) {
    const slug = Object.keys(SCOPED).find((s) => pathname === list(s));
    if (slug) return { area: "finanzas", brand: byId(query.get("where[or][0][company][equals]")) };
    const asked = byId(query.get("empresa"));
    return { area: "finanzas", brand: asked ?? (TOGETHER.includes(pathname) ? null : last) };
  }
  const owners = BRANDS.filter((b) => webMenu(b).some((e) => !isGroup(e) && isCurrent(e, pathname)));
  const asked = query.get("where[brand][equals]");
  if (owners.length > 0) return { area: "web", brand: owners.find((b) => b === asked) ?? owners.find((b) => b === last) ?? owners[0] };
  if (LIBRARY.items.some((i) => isCurrent(i, pathname)) && last) return { area: "web", brand: last };
  return { area: null, brand: null };
}

export const webHome = (brand: AdminBrand) => `/admin/empresa?marca=${brand}`;
/** Al cambiar de empresa se queda en la misma pantalla, si las dos la tienen. */
export function switchTo(place: Place, pathname: string, company: Company | null): string {
  if (place.area === "web" && company) return webHome(company.brand);
  const same = flat(financeMenu(company?.id ?? null)).find((i) => pathOf(i.href) === pathname);
  return same?.href ?? screen("", company?.id ?? null);
}

export const COOKIE = "panel-empresa";
/** La última empresa escogida, para que el menú y los formularios abran en ella. */
export function rememberedBrand(headers: Headers): AdminBrand | null {
  const value = new RegExp(`(?:^|;\\s*)${COOKIE}=(\\w+)`).exec(headers.get("cookie") ?? "")?.[1];
  return isBrand(value) ? value : null;
}
/** Con la que abre un formulario nuevo: la empresa en la que se estaba trabajando. */
export function companyInUse(companies: { id: number; brand?: string | null }[], headers: Headers): number | null {
  const brand = rememberedBrand(headers);
  return (brand && companies.find((c) => c.brand === brand)?.id) || null;
}
