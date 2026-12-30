import path from "node:path";
import { fileURLToPath } from "node:url";
import { postgresAdapter } from "@payloadcms/db-postgres";
import { sqliteAdapter } from "@payloadcms/db-sqlite";
import { resendAdapter } from "@payloadcms/email-resend";
import { vercelBlobStorage } from "@payloadcms/storage-vercel-blob";
import { es } from "@payloadcms/translations/languages/es";
import { buildConfig } from "payload";
import sharp from "sharp";
import { cloudStoragePlugin } from "@payloadcms/plugin-cloud-storage";
import { AuditLog } from "./payload/collections/AuditLog";
import { Backups } from "./payload/collections/Backups";
import { Categories } from "./payload/collections/Categories";
import { CodeAttempts } from "./payload/collections/CodeAttempts";
import { Documents } from "./payload/collections/Documents";
import { Accounts, ClientProjects, Clients, Companies, FinanceCategories, Suppliers } from "./payload/collections/finance/catalogs";
import { Invoices, Numbering } from "./payload/collections/finance/Invoices";
import { Closings, Reconciliations } from "./payload/collections/finance/Closings";
import { Payables } from "./payload/collections/finance/Payables";
import { Quotes } from "./payload/collections/finance/Quotes";
import { Ledger } from "./payload/collections/finance/Ledger";
import { Movements } from "./payload/collections/finance/Movements";
import { Files } from "./payload/collections/Files";
import { Finishes } from "./payload/collections/Finishes";
import { Media } from "./payload/collections/Media";
import { Packages } from "./payload/collections/Packages";
import { Products } from "./payload/collections/Products";
import { RateLimits } from "./payload/collections/RateLimits";
import { PendingEntries } from "./payload/collections/PendingEntries";
import { Phones } from "./payload/collections/Phones";
import { Projects } from "./payload/collections/Projects";
import { Services } from "./payload/collections/Services";
import { Subscribers } from "./payload/collections/Subscribers";
import { Team } from "./payload/collections/Team";
import { Testimonials } from "./payload/collections/Testimonials";
import { Users } from "./payload/collections/Users";
import { AracenaAreaPrices } from "./payload/globals/AracenaAreaPrices";
import { AracenaFaq } from "./payload/globals/AracenaFaq";
import { ArpadProcess } from "./payload/globals/ArpadProcess";
import { BrandInfo } from "./payload/globals/BrandInfo";
import { Promotion } from "./payload/globals/Promotion";
import { SiteLegal } from "./payload/globals/SiteLegal";
import { accountantEndpoint, reconcileEndpoint } from "./payload/finance/closeEndpoints";
import { reportEndpoint } from "./payload/finance/reportEndpoint";
import { verifiedUrl } from "./payload/databaseUrl";
import { emailConfigured, SITE } from "./payload/emails";
import { keepPublicMessage } from "./payload/errors";
import { privateBlobAdapter, privateBlobConnected } from "./payload/privateStorage";
import { canEditSite } from "./payload/roles";
import { canStartUpload, getStorageUsage, MAX_UPLOAD_BYTES } from "./payload/storage";

const dirname = path.dirname(fileURLToPath(import.meta.url));

if (!process.env.PAYLOAD_SECRET) {
  throw new Error("Falta PAYLOAD_SECRET en web/.env (ver .env.example).");
}

/**
 * Panel de contenido (/admin). En local usa SQLite (web/data/) y guarda las
 * fotos y archivos en web/uploads/. Publicado (ver GUIA-DE-PUBLICACION.md):
 * una DATABASE_URL (o DATABASE_URI) postgres:// activa PostgreSQL y BLOB_READ_WRITE_TOKEN
 * guarda fotos y archivos en Vercel Blob.
 */
// Vercel guarda la base de Neon como DATABASE_URL: se acepta tal cual
const databaseUri = process.env.DATABASE_URI || process.env.DATABASE_URL || "file:./data/sitio.db";
const usePostgres = /^postgres(ql)?:\/\//.test(databaseUri);
const blobToken = process.env.BLOB_READ_WRITE_TOKEN;
/**
 * Páginas desde las que la sesión del panel vale: el sitio, con y sin www, y la
 * dirección propia de cada publicación de Vercel. En desarrollo no se limita.
 */
const site = new URL(SITE);
const panelOrigins =
  process.env.NODE_ENV === "development"
    ? []
    : [
        site.origin,
        `${site.protocol}//${site.host.startsWith("www.") ? site.host.slice(4) : `www.${site.host}`}`,
        ...[process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL].filter(Boolean).map((host) => `https://${host}`),
      ];

export default buildConfig({
  secret: process.env.PAYLOAD_SECRET,
  csrf: panelOrigins,
  admin: {
    user: Users.slug,
    importMap: { baseDir: dirname },
    meta: { titleSuffix: " · Panel del sitio", icons: [{ rel: "icon", type: "image/png", url: "/icon.png" }, { rel: "apple-touch-icon", url: "/brand/icono-192.png" }], manifest: "/panel.webmanifest" },
    // El mismo formato que las fechas de los componentes propios (admin/dates.ts)
    dateFormat: "d 'de' MMMM 'de' yyyy, HH:mm",
    // Sin Gravatar: la foto de usuario se pedía a un servicio externo y salía rota
    avatar: "default",
    components: {
      graphics: { Logo: "/payload/admin/Brand#Logo", Icon: "/payload/admin/Brand#Icon" },
      header: ["/payload/admin/Brand#TestBanner"],
      actions: ["/payload/admin/nav/HomeButton#HomeButton"],
      Nav: "/payload/admin/nav/Nav#Nav",
      views: {
        dashboard: { Component: "/payload/admin/Dashboard#Dashboard" },
        login: { Component: "/payload/admin/Login#Login", path: "/login", exact: true },
        // Se abre al tocar el aviso del celular, que puede no tener la sesión iniciada
        approve: { Component: "/payload/admin/Approve#Approve", path: "/aprobar", exact: true },
        brand: { Component: "/payload/admin/BrandHome#BrandHome", path: "/empresa", exact: true },
        // Sin plantilla ni permiso por defecto: cada una comprueba quién entra (finance/Screen.tsx)
        finance: { Component: "/payload/admin/finance/FinanceHome#FinanceHome", path: "/finanzas", exact: true },
        financeRegister: { Component: "/payload/admin/finance/RegisterView#RegisterView", path: "/finanzas/registrar", exact: true },
        financeInvoice: { Component: "/payload/admin/finance/BillView#InvoiceView", path: "/finanzas/factura", exact: true },
        financeQuote: { Component: "/payload/admin/finance/BillView#QuoteView", path: "/finanzas/cotizacion", exact: true },
        financeReceivables: { Component: "/payload/admin/finance/ReceivablesView#ReceivablesView", path: "/finanzas/por-cobrar", exact: true },
        financePayables: { Component: "/payload/admin/finance/ReceivablesView#PayablesView", path: "/finanzas/por-pagar", exact: true },
        financePayable: { Component: "/payload/admin/finance/PayableView#PayableView", path: "/finanzas/cuenta-por-pagar", exact: true },
        financeProjects: { Component: "/payload/admin/finance/ProjectsView#ProjectsView", path: "/finanzas/proyectos", exact: true },
        financeProject: { Component: "/payload/admin/finance/ProjectView#ProjectView", path: "/finanzas/proyecto", exact: true },
        financeSupplier: { Component: "/payload/admin/finance/SupplierView#SupplierView", path: "/finanzas/proveedor", exact: true },
        financeReports: { Component: "/payload/admin/finance/ReportView#ReportView", path: "/finanzas/reportes", exact: true },
        financeClose: { Component: "/payload/admin/finance/CloseView#CloseView", path: "/finanzas/cierre", exact: true },
        financeReconcile: { Component: "/payload/admin/finance/ReconcileView#ReconcileView", path: "/finanzas/conciliar", exact: true },
        financeSearch: { Component: "/payload/admin/finance/SearchView#SearchView", path: "/finanzas/buscar", exact: true },
      },
    },
  },
  endpoints: [
    reportEndpoint,
    reconcileEndpoint,
    accountantEndpoint,
    {
      // /api/espacio: el panel consulta el espacio antes de empezar una subida
      path: "/espacio",
      method: "get",
      handler: async (req) => (canEditSite(req.user) ? Response.json(await getStorageUsage(req.payload)) : Response.json({}, { status: req.user ? 403 : 401 })),
    },
  ],
  collections: [Products, Categories, Finishes, Projects, Packages, Services, Team, Testimonials, Subscribers, Media, Files, Movements, Quotes, Invoices, Payables, ClientProjects, Clients, Suppliers, Accounts, FinanceCategories, Companies, Ledger, Numbering, Closings, Reconciliations, Documents, Users, AuditLog, Backups, CodeAttempts, RateLimits, Phones, PendingEntries],
  globals: [AracenaAreaPrices, AracenaFaq, ArpadProcess, BrandInfo, Promotion, SiteLegal],
  i18n: {
    supportedLanguages: { es },
    fallbackLanguage: "es",
    // Confirmaciones que dicen qué pasa en el sitio
    translations: {
      es: {
        general: {
          // Sin {{label}}: "Categoría guardado" no concuerda en género
          successfullyCreated: "Listo, se guardó. Si es del sitio y está visible, ya aparece.",
          updatedSuccessfully: "Guardado. Si es del sitio, el cambio ya se ve.",
          successfullyDeleted: "Se borró «{{label}}». Ya no aparece en el sitio.",
          // Payload lo muestra entre corchetes en fichas nuevas y en las que no tienen nombre
          untitled: "Ficha nueva",
          creatingNewLabel: "{{label}} sin guardar",
          // Venían como «Buscar por Nombre O Código» y «<Sin Categoría>»
          or: "o",
          noLabel: "Sin {{label}}",
          // Un solo verbo para añadir en todo el panel; la lista le pone un "+" (custom.css)
          createNew: "Agregar",
        },
        upload: {
          bulkUpload: "Subir varios a la vez",
        },
      },
    },
  },
  // Textos traducibles desde ya: para el sitio en inglés basta con añadir
  // { label: "English", code: "en" } y traducir en el panel.
  localization: {
    locales: [{ label: "Español", code: "es" }],
    defaultLocale: "es",
    fallback: true,
  },
  // Sin clave de Resend, Payload solo escribe los correos en la consola (ver notify.ts)
  email:
    emailConfigured()
      ? resendAdapter({
          apiKey: process.env.RESEND_API_KEY!,
          defaultFromAddress: process.env.EMAIL_FROM!,
          defaultFromName: process.env.EMAIL_FROM_NAME ?? "Aracena Studio · Arpad Studio · Kormós",
        })
      : undefined,
  db: usePostgres
    ? postgresAdapter({
        pool: { connectionString: verifiedUrl(databaseUri) },
        // PostgreSQL es siempre la base publicada: su esquema cambia solo con
        // migraciones (npm run migrate). Sin esto, un script lanzado fuera de
        // producción (seed, contenido:importar) la ajustaría en modo desarrollo
        // y el siguiente despliegue se detendría a pedir confirmación.
        push: false,
        migrationDir: path.resolve(dirname, "migrations"),
      })
    : sqliteAdapter({ client: { url: databaseUri } }),
  plugins: [
    // Siempre registrado, aunque falte la clave: así la lista de componentes del
    // panel (importMap) es la misma en local y publicado. Si se genera sin el
    // componente de subida a Blob, el panel publicado se queda en blanco.
    vercelBlobStorage({
      enabled: Boolean(blobToken),
      token: blobToken,
      // Las mismas columnas en la base con o sin Blob: así las migraciones no
      // dependen de dónde se generen
      alwaysInsertFields: true,
      // Las fotos y los .skp/.dwg/.pdf son públicos: se sirven directo desde Blob,
      // sin pasar por el servidor (un .skp puede pesar 150 MB)
      collections: { fotos: { disablePayloadAccessControl: true }, archivos: { disablePayloadAccessControl: true } },
      // Vercel limita a 4.5 MB lo que entra al servidor: el navegador sube directo a Blob
      clientUploads: { access: canStartUpload },
    }),
    // Recibos y facturas: otro almacén, privado, y siempre a través del control de acceso
    cloudStoragePlugin({
      enabled: privateBlobConnected(),
      alwaysInsertFields: true,
      collections: { documentos: { adapter: privateBlobAdapter, disableLocalStorage: true } },
    }),
  ],
  upload: {
    limits: { fileSize: MAX_UPLOAD_BYTES },
  },
  hooks: { afterError: [keepPublicMessage] },
  // Los roles llegaron cuando ya había usuarios. La base publicada los recibe por
  // migración; la local (SQLite) se ajusta sola y dejaría al único usuario sin permisos.
  onInit: async (payload) => {
    if (usePostgres) return;
    const directors = await payload.count({ collection: "usuarios", where: { role: { equals: "direccion" } } });
    if (directors.totalDocs > 0) return;
    const { docs } = await payload.find({ collection: "usuarios", sort: "createdAt", limit: 1, depth: 0 });
    if (docs[0]) await payload.update({ collection: "usuarios", id: docs[0].id, data: { role: "direccion" } });
  },
  graphQL: { disable: true },
  telemetry: false,
  sharp,
  typescript: { outputFile: path.resolve(dirname, "payload-types.ts") },
});
