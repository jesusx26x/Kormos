import type { Metadata } from "next";
import { BRANDS, WHATSAPP_NUMBER, type Brand, type BrandSlug } from "./brands";

/**
 * URL pública del sitio: NEXT_PUBLIC_SITE_URL (el dominio propio). Si faltara
 * en Vercel, la dirección de producción del proyecto, para que los enlaces
 * para compartir y el mapa del sitio nunca apunten a localhost.
 */
const vercelUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : undefined;
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || vercelUrl || "http://localhost:3000").replace(/\/$/, "");
export const SITE_NAME = "Aracena Studio · Arpad Studio · Kormós";

/** Fecha de la última actualización de contenido (constante: no depende del reloj al prerenderizar). */
export const CONTENT_UPDATED = "2026-10-16";

/** Para una ficha que no existe: la página se envía por partes y su estado no siempre llega a tiempo. */
export const NOT_FOUND_META: Metadata = { title: "Página no encontrada", robots: { index: false } };

/**
 * Descripción de una ficha para los buscadores: al resumen le suma datos de la
 * propia ficha mientras quepan. Muy corta, Google escribe la suya.
 */
export function describe(summary: string, ...extras: (string | false | null | undefined)[]): string {
  const sentence = (text: string) => (/[.!?…]$/.test(text) ? text : `${text}.`);
  let text = sentence(summary.trim());
  for (const extra of extras) if (extra && text.length + extra.length + 2 <= 160) text = `${text} ${sentence(extra.trim())}`;
  return text.length <= 160 ? text : `${text.slice(0, 159).replace(/[\s,;:.]+\S*$/, "")}…`;
}

type PageMetaInput = {
  title: string;
  description: string;
  /** Ruta de la página, p. ej. "/kormos/catalogo" */
  path: string;
  /** Imagen para compartir (1200×630 idealmente); relativa al sitio */
  image?: string;
  brand?: BrandSlug;
  type?: "website" | "article";
};

/**
 * Metadatos completos de una página: título, descripción, canonical y
 * Open Graph (lo que WhatsApp, Facebook o LinkedIn muestran al compartir).
 */
export function pageMeta({ title, description, path, image, brand, type = "website" }: PageMetaInput): Metadata {
  const ogImage = image ?? (brand ? `/og/og-${brand}.jpg` : "/og/og-portada.jpg");
  const siteName = brand ? BRANDS[brand].name : SITE_NAME;
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: {
      title,
      description,
      url: path,
      siteName,
      locale: "es_DO",
      type,
      images: [{ url: ogImage, width: 1200, height: 630, alt: title }],
    },
    twitter: { card: "summary_large_image", title, description, images: [ogImage] },
  };
}

/** Datos estructurados de cada marca (schema.org) */
export function brandJsonLd(b: Brand) {
  const slug = b.slug;
  const type = slug === "kormos" ? "FurnitureStore" : "ProfessionalService";
  return {
    "@context": "https://schema.org",
    "@type": type,
    "@id": `${SITE_URL}/${slug}#negocio`,
    name: b.name,
    description: b.intro,
    slogan: b.tagline,
    url: `${SITE_URL}/${slug}`,
    logo: `${SITE_URL}/brand/${b.monogram}.svg`,
    image: `${SITE_URL}/og/og-${slug}.jpg`,
    foundingDate: String(b.founded),
    telephone: `+${WHATSAPP_NUMBER}`,
    ...(b.email ? { email: b.email } : {}),
    address: { "@type": "PostalAddress", addressCountry: "DO" },
    areaServed: { "@type": "Country", name: "República Dominicana" },
    sameAs: [`https://www.instagram.com/${b.instagram}/`],
    parentOrganization: { "@id": GROUP_ID },
  };
}

const GROUP_ID = `${SITE_URL}/#grupo`;

/** El grupo que reúne las tres marcas, y el sitio que publica */
export function groupJsonLd(brands: Brand[]) {
  return [
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      "@id": GROUP_ID,
      name: "Grupo Arpad",
      alternateName: SITE_NAME,
      url: SITE_URL,
      logo: `${SITE_URL}/icon.png`,
      address: { "@type": "PostalAddress", addressCountry: "DO" },
      areaServed: { "@type": "Country", name: "República Dominicana" },
      subOrganization: brands.map((b) => ({ "@id": `${SITE_URL}/${b.slug}#negocio` })),
    },
    {
      "@context": "https://schema.org",
      "@type": "WebSite",
      "@id": `${SITE_URL}/#sitio`,
      name: SITE_NAME,
      url: SITE_URL,
      inLanguage: "es-DO",
      publisher: { "@id": GROUP_ID },
    },
  ];
}

export function breadcrumbJsonLd(items: { name: string; path: string }[]) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((it, i) => ({ "@type": "ListItem", position: i + 1, name: it.name, item: `${SITE_URL}${it.path}` })),
  };
}
