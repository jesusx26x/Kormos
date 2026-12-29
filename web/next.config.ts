import { withPayload } from "@payloadcms/next/withPayload";
import type { NextConfig } from "next";

// Solo el almacén propio: con un comodín, cualquiera usaría el sitio para reducir sus fotos
const blobStore = process.env.BLOB_READ_WRITE_TOKEN?.match(/^vercel_blob_rw_([a-z\d]+)_/i)?.[1].toLowerCase();
const BLOB = blobStore ? `https://${blobStore}.public.blob.vercel-storage.com` : null;
const isPublic = process.env.NEXT_PUBLIC_SITE_URL?.startsWith("https://");

// Solo se usan si la persona acepta las estadísticas (ver components/Analytics.tsx)
const GOOGLE = "https://*.google-analytics.com https://*.googletagmanager.com";

/**
 * De dónde puede cargar cosas una página. Los guiones van con 'unsafe-inline'
 * porque las páginas se guardan ya hechas y una clave por visita lo impediría;
 * lo que sí se corta es cargar o enviar algo a un sitio ajeno.
 */
const contentPolicy = (analytics: boolean) => [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${analytics ? " https://www.googletagmanager.com" : ""}${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob:${BLOB ? ` ${BLOB}` : ""}${analytics ? ` ${GOOGLE}` : ""}`,
  "font-src 'self' data:",
  // El panel sube los archivos grandes directo a Vercel Blob
  `connect-src 'self'${BLOB ? ` ${BLOB} https://vercel.com https://blob.vercel-storage.com` : ""}${analytics ? ` ${GOOGLE} https://*.analytics.google.com` : ""}`,
  "worker-src 'self' blob:",
  "frame-src 'self'",
  "frame-ancestors 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  ...(isPublic ? ["upgrade-insecure-requests"] : []),
].join("; ");

const nextConfig: NextConfig = {
  poweredByHeader: false,
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "Content-Security-Policy", value: contentPolicy(true) },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "SAMEORIGIN" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(), payment=(), usb=()" },
        { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
        ...(isPublic ? [{ key: "Strict-Transport-Security", value: "max-age=63072000" }] : []),
      ],
    },
    // Los enlaces de estas páginas llevan la clave personal de cada suscriptor
    // y en el panel hay finanzas: nada de Google en ninguna de las tres
    ...["/confirmar", "/baja", "/admin/:path*"].map((source) => ({
      source,
      headers: [
        // La siguiente página del sitio sí puede medir: no debe saber la dirección completa de esta
        { key: "Referrer-Policy", value: "strict-origin" },
        { key: "Content-Security-Policy", value: contentPolicy(false) },
      ],
    })),
  ],
  cacheComponents: true,
  partialPrefetching: true,
  images: {
    // Las fotos son protagonistas: AVIF/WebP y calidad alta para heroes
    formats: ["image/avif", "image/webp"],
    qualities: [75, 85],
    // Fotos subidas desde el panel (Payload las sirve en /api/fotos/file/...)
    localPatterns: [{ pathname: "/media/**" }, { pathname: "/brand/**" }, { pathname: "/api/fotos/file/**" }],
    // Fotos del panel ya publicado (Vercel Blob)
    remotePatterns: BLOB ? [{ protocol: "https", hostname: new URL(BLOB).hostname }] : [],
  },
  // Genera los PDF de facturas y recibos: lee sus propios datos del disco, no se puede empaquetar
  serverExternalPackages: ["pdfkit"],
  outputFileTracingIncludes: { "/api/**": ["./src/payload/finance/pdf/fuentes/*.ttf", "./src/payload/finance/pdf/logos/*.png"] },
  experimental: {
    // Sitio y panel tienen layouts raíz distintos: la 404 general va aparte
    globalNotFound: true,
  },
};

const config = withPayload(nextConfig, { devBundleServerPackages: false });

// Payload pide el modo claro u oscuro del equipo en todas las páginas, y para
// eso el navegador repite la primera visita. Solo lo usa el panel.
const allHeaders = config.headers!;
config.headers = async () => (await allHeaders()).map((rule) => (rule.headers.some((h) => h.key === "Critical-CH") ? { ...rule, source: "/admin/:path*" } : rule));

export default config;
