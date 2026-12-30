# Sitio web — Aracena Studio · Arpad Studio · Kormós

Next.js 16 (App Router, Cache Components) + TypeScript + CSS Modules + Payload CMS 3 (panel en `/admin`, SQLite en local). Desarrollo **solo local**. Requiere **Node 24**.
Plan general: [`../ANALISIS-Y-PLAN.md`](../ANALISIS-Y-PLAN.md) · ADN de marca: [`../ADN-DE-MARCA.md`](../ADN-DE-MARCA.md) · Reglas de movimiento: [`DISENO-Y-MOVIMIENTO.md`](DISENO-Y-MOVIMIENTO.md)

## Arrancar

```bash
npm run dev
```

Abre http://localhost:3000. Rutas: `/` (portada), `/arpad`, `/kormos`, `/aracena` y el panel en `/admin`.

La primera vez (o en otra computadora): copia `.env.example` como `.env`, rellena `PAYLOAD_SECRET` y carga el contenido inicial:

```bash
npm run seed
```

Crea la base `data/sitio.db`, sube las fotos a `uploads/` y crea un usuario de prueba para el panel. Su correo y contraseña quedan en `.env` (`SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`). Para empezar de cero: `npm run seed -- --reset`.
Para volver a ver la animación de entrada, borra el `sessionStorage` del sitio (la intro se muestra una vez por sesión).

## Estructura

| Ruta | Qué hay |
|---|---|
| `src/app/(site)/` | El sitio público (su propio layout raíz). `page.tsx` es la portada: las tres marcas al mismo nivel, en orden alfabético |
| `src/app/(site)/{arpad,kormos,aracena}/` | `layout.tsx` (tema + cabecera + pie), inicio y páginas de cada marca (detalle en `proyectos/[slug]` y `catalogo/[slug]`) |
| `src/app/(payload)/` | Panel de administración (`/admin`) y su API (`/api/...`). Plantilla oficial de Payload |
| `src/app/global-not-found.tsx` | 404 de las URL que no existen (hay dos layouts raíz) |
| `src/app/compartir/[id]` | Imagen 1200×630 para compartir de cada foto del panel (se genera al pedirla) |
| `src/payload.config.ts` · `src/payload/` | Configuración del panel: colecciones, campos, permisos y avisos de caché |
| `src/data/` | Lectura del contenido del panel para el sitio (en caché hasta que se edita) |
| `src/lib/legal.ts` · `src/data/legal.ts` | Direcciones y versión de los textos legales; datos del responsable y de GA4 (panel → Legal y medición) |
| `src/lib/analytics.ts` · `src/components/Analytics.tsx` | Permiso de cookies y GA4: nada de Google carga antes de aceptar |
| `src/components/forms/` | Lo común de los formularios: validación, errores y casillas de consentimiento |
| `src/components/projects/` | Rejilla con filtros, ficha, antes/después, galería con visor |
| `src/components/kormos/` | Catálogo de Kormós, ficha de producto, "Mi selección" (carrito) y Atelier |
| `scripts/seed.mts` · `scripts/contenido-inicial/` | Carga inicial del panel con el contenido de muestra |
| `data/` · `uploads/` | Base de datos local y archivos subidos desde el panel (no se publican con el código) |
| `src/lib/cart.ts` | Estado del carrito (localStorage) y del cajón |
| `src/app/(site)/globals.css` | Tokens de diseño y los tres temas `[data-brand]` |
| `src/lib/brands.ts` | Datos de cada marca: textos, menú, fotos del hero, WhatsApp |
| `src/lib/whatsapp.ts` | Enlaces `wa.me` con el mensaje ya escrito (único número: 849-472-2473) |
| `src/components/` | Cabecera, pie, precarga, slideshow, logos, revelado y secciones |
| `public/brand/` | Logos vectorizados (SVG) · `public/media/` fotos de muestra optimizadas |

## Logos y fotos (scripts)

Los logos originales son PNG; se vectorizan con potrace:

```bash
node scripts/prepare-logos.mjs
```

(Para el logotipo completo de Kormós, define `KORMOS_ZIP_DIR` con la carpeta donde se extrajo `LOGO KORMÓS_8.zip`.)

Las fotos de muestra salen de `../referencias-instagram` y se optimizan con:

```bash
node scripts/prepare-media.mjs
```

> Son fotos **provisionales** de Instagram y del catálogo Canva: se cambian por los originales en alta antes de publicar.

## Producción local y publicación

```bash
npm run build
npm run start -- -p 3001
```

Antes de publicar, define el dominio para canonical, Open Graph, sitemap y JSON-LD:

```bash
NEXT_PUBLIC_SITE_URL=https://tu-dominio.com
```

Publicación paso a paso: [`GUIA-DE-PUBLICACION.md`](../GUIA-DE-PUBLICACION.md). Lo técnico:

- **Base de datos:** con `DATABASE_URL` (o `DATABASE_URI`) `postgres://…` se usa PostgreSQL; si no, SQLite en `data/`. Fuera de la base local se comprueba siempre el certificado del servidor, también al respaldar (`payload/databaseUrl.ts`).
- **Fotos y archivos:** con `BLOB_READ_WRITE_TOKEN` se guardan en Vercel Blob y se suben directo desde el navegador; si no, en `uploads/`.
- **Migraciones (solo PostgreSQL):** en local, SQLite se adapta solo. Si cambias campos de `src/payload/`, genera la migración contra una base PostgreSQL con `DATABASE_URI=postgres://… npm run migrate:create -- nombre` y súbela con el cambio. En Vercel, `vercel-build` ejecuta `migrate` antes de compilar. Ojo: PostgreSQL no deja agregar una opción a un campo de selección y usarla como valor por defecto en la misma migración; en ese caso, haz dos migraciones.
- **Pasar contenido:** `npm run contenido:exportar` (local) y `npm run contenido:importar` (lee `.env.nube`). `npm run contenido:respaldo` saca copia del sitio publicado.

Imágenes para compartir (1200×630) e iconos por marca, después de cambiar fotos o logos:

```bash
node scripts/prepare-og.mjs
node scripts/prepare-icons.mjs
```

## Panel de administración (`/admin`)

Todo se edita sin tocar código:

| Sección | Qué se edita |
|---|---|
| Kormós → Productos | Nombre, código, categoría, resumen, descripción, fotos, acabados (con fotos propias o no), medidas, materiales, precio (RD$ o US$, visible u oculto), estado y archivos .skp/.dwg/.pdf |
| Kormós → Categorías · Acabados | Filtros del catálogo; maderas, telas y colores reutilizables con su muestra |
| Arpad y Aracena → Proyectos · Paquetes · Preguntas | Portafolio (con antes/después y créditos), paquetes de render y preguntas frecuentes |
| Arpad y Aracena → Servicios · Equipo · Testimonios · Proceso | Servicios (resumen para el inicio y detalle con "Incluye" e "Ideal para"), personas del equipo, testimonios de clientes y pasos del proceso de Arpad |
| Página web → Datos y portada | Frase, presentación, Instagram y correo de cada marca |
| Página web → Para las tres marcas → Fotos · Archivos | Todas las fotos (al subir una se detecta si es un recorte) y los archivos de descarga |

- **Inicio, listas y fichas** son componentes propios en `src/payload/admin/` (diseño en `DISENO-PANEL.md`). Tras añadir o mover uno, ejecuta `npm run generate:importmap`.
- **Orden:** arrastra las filas en la lista. **Ocultar sin borrar:** desmarca "Visible en el sitio".
- Al guardar, el sitio muestra el cambio en la siguiente visita (la caché se invalida sola).
- "Vista previa" abre la ficha pública de un producto o proyecto.
- Las piezas y proyectos nuevos se generan en su primera visita; `npm run build` los deja prerenderizados.
- Los textos están preparados para inglés: basta añadir el idioma en `src/payload.config.ts` (`localization`).

Comandos de Payload (Node 24 necesita el lanzador `scripts/payload-cli.mjs`):

```bash
npm run generate:types
```

```bash
npm run generate:importmap
```

Tras cambiar campos en `src/payload/`, ejecuta `generate:types`. Si el cambio **borra** un campo con datos, Payload pide confirmación en la terminal de `npm run dev` antes de tocar la base, y las páginas se quedan esperando hasta que respondes. Arranca `npm run dev` en una terminal propia para poder contestar.

### Roles y datos privados

- Los roles viven en `src/payload/roles.ts` y las reglas en `access.ts`. **Tener sesión no da permiso**: una colección del sitio usa `siteEditor`, y una de finanzas, `canManageFinance` o `canRecordExpenses`. Una colección nueva hace fallar `pruebas/permisos.test.mts` hasta decidir quién la ve.
- Los recibos y facturas van en `documentos` (almacén privado, `privateStorage.ts`), nunca en `fotos` ni `archivos`, que son públicos.
- Para dejar un cambio en la bitácora, agregue `auditHooks(campos, título)` a la colección. Solo se registran los campos indicados: así no se cuela ninguna clave.
- La verificación en dos pasos está en `src/payload/twoStep/`. El control final es `requireCodeOnLogin`, por donde pasan la entrada y la recuperación de contraseña.
- Aprobar la entrada desde el celular está en `src/payload/phone/` (Web Push; lo recibe `public/panel-avisos.js`). La pantalla que espera y el celular tienen claves distintas, y hay una sola oportunidad de escribir el número. Las claves con que el sitio firma los avisos salen de `PAYLOAD_SECRET`: si cambia, cada persona vuelve a activar su celular.

### Finanzas

- Las reglas viven en `src/payload/finance/` y las pantallas en `src/payload/admin/finance/`. Todo monto es un entero en centavos (`money.ts`); los días se guardan a mediodía UTC (`days.ts`).
- Un movimiento solo se crea, corrige, aprueba o anula con las funciones de `movements.ts` (`/api/movimientos/…`): la API normal de Payload lo rechaza. Cada uno escribe en `libro` renglones que suman cero por empresa (`ledger.ts`).
- Una factura (`invoices.ts`, `/api/facturas/…`) solo se cambia en borrador. Al emitirse guarda una copia de todos sus datos (`snapshot`) y su PDF; un disparador de la migración `finanzas_facturas` impide alterarlos después. Lo cobrado nunca se guarda en ella: se suma de los ingresos enlazados (`receivables` en `queries.ts`).
- Una cotización (`quotes.ts`, `/api/cotizaciones/…`) comparte con la factura los campos (`billFields.ts`), los cálculos y la copia fija de sus datos (`bills.ts`). No entra en el libro. La factura guarda de cuál sale (`quote`), y `checkQuote` impide pasar de lo aprobado.
- Lo que se puede escoger en cada línea sale de `catalogItems.ts`: piezas de Kormós, paquetes y renders de Aracena, servicios de Arpad y lo ya cotizado. Cada línea guarda un solo texto, con el nombre en el primer renglón (`lineParts`).
- Los clientes y los proyectos nuevos se crean al guardar (`byName`, `projectOf`), en la misma operación: ninguna pantalla debe mandar a otra a crear lo que le falta.
- Una cuenta por pagar (`payables.ts`, `/api/cuentas-por-pagar/…`) tampoco entra en el libro. Se paga con un gasto enlazado (`payable`), y lo pagado se suma siempre de esos gastos. El costo de un proyecto (`projects.ts`) es lo pagado más lo que falta por pagar.
- Los números salen de `nextNumber`, dentro de la misma operación que los usa. Los PDF se dibujan en `pdf/render.ts`; sus fuentes son copias en TTF de las del sitio. La cotización tiene su propio dibujo (`pdf/quote.ts`), que reproduce la plantilla de Excel de las tres empresas.
- Los saldos y totales salen siempre del libro (`queries.ts`). No guardes un saldo en otra tabla: tarde o temprano dejaría de coincidir.
- La pantalla de reportes, el PDF y el Excel (`/api/finanzas/reporte`) muestran el mismo `buildReport` (`report.ts`). El Excel se escribe en `xlsx.ts`, sin fórmulas: lo que alguien digite en el panel nunca se ejecuta.
- Cerrar un mes (`closing.ts`) es por empresa y en orden: basta conocer el último mes cerrado. Registrar toma un turno compartido y cerrar uno exclusivo (`pg_advisory_xact_lock`), y un disparador en `libro` lo vuelve a comprobar. Anular algo de un mes cerrado escribe la reversa con fecha de hoy; por eso `entries` solo oculta lo anulado cuando la reversa lleva la misma fecha.
- `libro` es inmutable por un disparador de la base de datos, creado a mano en la migración `finanzas_movimientos`. Si se regenera esa migración, hay que volver a añadirlo.
- El registro abre el 1 de enero de 2027 en producción; en los demás entornos, un año antes, para poder practicar.

## Pruebas

```bash
npm test
```

Necesitan un PostgreSQL local y sus herramientas (`pg_dump`). Por defecto usan `postgres://postgres:postgres@127.0.0.1:5432/postgres`; se cambia con `PRUEBAS_DATABASE_URL`, y `PG_BIN` indica la carpeta de las herramientas. Cada archivo crea su propia base y la borra al terminar. GitHub las ejecuta en cada subida, junto con el estilo, los tipos y la compilación, y aparte abre el sitio con contenido de muestra y lo recorre.

SQLite sirve para trabajar en el sitio, pero no agrupa operaciones ("todo o nada"): **las finanzas se desarrollan y prueban con PostgreSQL**.

### Todo en una orden

```bash
npm run verificar
```

Busca claves a la vista y corre el estilo, los tipos, los avisos de seguridad de las dependencias y las pruebas. Con `-- --todo`, además compila el sitio sobre una base local con contenido de muestra (`npm run entorno`) y lo recorre entero (`npm run sitio:comprobar`): enlaces, títulos y descripciones, imágenes, accesibilidad, desbordes, páginas 404 y cabeceras de seguridad. Cuando Claude trabaja en el proyecto, los ganchos de `.claude/` revisan cada archivo que edita y no dejan subir nada sin esta verificación.

## Si el servidor de desarrollo no ve un archivo regenerado

La carpeta está en OneDrive y a veces el vigilante de archivos no avisa de los cambios (pasó con `media.generated.ts`). Detén `npm run dev` y vuelve a arrancarlo.

OneDrive también sincroniza `data/sitio.db`. Eso sirve de copia de seguridad, pero si algún día aparece "database is locked", pausa la sincronización mientras trabajas.

## Decisiones técnicas a recordar

- **Un solo botón principal por marca** (`cta` en `src/lib/brands.ts`, `<BrandCta>`): el mismo texto y destino en la cabecera, la portada y el cierre. Lo demás es secundario.
- **Al cambiar un texto legal**, sube `LEGAL_VERSION`: cada suscriptor guarda la versión que aceptó.
- **Los mensajes de WhatsApp no van en un enlace `href`** cuando llevan datos de la persona: Google Analytics anota la dirección de los enlaces que se pulsan (`openWhatsApp`).
- **Las fichas que no existen responden 200 con `noindex`** en su primera visita: con Cache Components la página ya empezó a enviarse. Un 404 exigiría un proxy en cada visita.
- **Keyframes dentro de cada CSS Module**: CSS Modules les da ámbito local, así que no ven los de `globals.css`.
- **Logos**: los estáticos se pintan por máscara CSS (`<Logo>`, ligero, hereda el color). Solo la precarga usa SVG en línea (`<LogoAnimated>`, servidor) para animar el trazo.
- **Enlaces entre marcas con `scroll={false}`** + `<ScrollToTop>`: con Cache Components, el scroll automático de Next caía una pantalla más abajo.
- **Fichas de proyecto y producto con `instant = false`** y sin `<Suspense>`: todas se prerenderizan, así el HTML sale completo y en línea (mejor SEO) en vez de un armazón con el contenido oculto.
- **Cabecera sólida sin JS** en páginas sin foto arriba: el elemento raíz de la página lleva `data-solid-header` (ver `SiteHeader.module.css`).
- **Precio con formato fijo** (no `toLocaleString`) para que servidor y navegador coincidan al hidratar.
- **`<Reveal>`** controla `is-visible` con estado de React (evita desajustes de hidratación) y comparte un único IntersectionObserver.
