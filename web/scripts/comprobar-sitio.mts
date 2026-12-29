// Recorre el sitio abierto como lo haría un visitante y se detiene si algo no
// está bien: enlaces, metadatos, imágenes, contraste, desbordes y cabeceras.
//
//   npm run entorno && npm run sitio:comprobar
//   SITIO_URL=http://localhost:3000 npm run sitio:comprobar
import fs from "node:fs";
import { AxeBuilder } from "@axe-core/playwright";
import { chromium, type Page } from "playwright";

const BASE = (process.env.SITIO_URL ?? "http://localhost:3100").replace(/\/$/, "");
const WIDTHS = [360, 768, 1440];
/** Páginas que no deben salir en los buscadores. */
const PRIVATE = ["/baja", "/confirmar"];

const problems = new Map<string, string[]>();
const report = (page: string, text: string) => {
  const list = problems.get(page) ?? [];
  if (!list.includes(text)) problems.set(page, [...list, text]);
};
const local = (url: string) => url.replace(/^https?:\/\/[^/]+/, "") || "/";
/** «/kormos/catalogo/[ficha]»: axe solo hace falta una vez por tipo de página. */
const kind = (path: string) => path.replace(/^(\/\w+\/(?:proyectos|catalogo))\/.+/, "$1/[ficha]");

const sitemap = await fetch(`${BASE}/sitemap.xml`).then((r) => r.text());
const pages = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => local(url));
if (pages.length === 0) throw new Error(`El mapa del sitio de ${BASE} está vacío.`);

const preinstalled = "/opt/pw-browsers/chromium";
const browser = await chromium.launch(process.env.CI || !fs.existsSync(preinstalled) ? {} : { executablePath: preinstalled });
const titles = new Map<string, string>();
const descriptions = new Map<string, string>();
const links = new Map<string, string>();
const images = new Map<string, string>();
const audited = new Set<string>();

async function settle(page: Page) {
  // Baja hasta el final: carga las fotos diferidas y termina las apariciones
  await page.evaluate(async () => {
    for (let y = 0; y < document.body.scrollHeight; y += innerHeight * 0.8) {
      // «instant»: el sitio se desliza con animación y no llegaría a bajar
      scrollTo({ top: y, behavior: "instant" });
      await new Promise((r) => setTimeout(r, 60));
      // Dos pintados: con la máquina ocupada, el tiempo solo no basta para que el sitio note cada tramo
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }
    scrollTo({ top: 0, behavior: "instant" });
  });
  await page.waitForLoadState("networkidle").catch(() => {});
}

async function visit(path: string, indexed: boolean) {
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "es-DO", reducedMotion: "reduce" });
  // La animación de entrada se muestra una vez por sesión
  // «__name» la añade tsx al compilar este archivo y en el navegador no existe
  await context.addInitScript('sessionStorage.setItem("intro-visto", "1"); globalThis.__name = (f) => f;');
  const page = await context.newPage();
  page.on("pageerror", (e) => report(path, `Error de JavaScript: ${e.message.slice(0, 160)}`));
  page.on("console", (m) => m.type() === "error" && report(path, `Error en la consola: ${m.text().slice(0, 160)}`));

  const response = await page.goto(BASE + path, { waitUntil: "load" });
  if (response?.status() !== 200) {
    report(path, `Responde ${response?.status()}`);
    return context.close();
  }
  await settle(page);

  const seen = await page.evaluate(() => {
    const meta = (key: string) => document.querySelector<HTMLMetaElement>(`meta[name="${key}"],meta[property="${key}"]`)?.content ?? "";
    // Next deja en el documento las pantallas anteriores, sin mostrarlas
    const shown = (e: Element) => e.checkVisibility();
    const badJson = [...document.querySelectorAll('script[type="application/ld+json"]')].filter((s) => {
      try {
        JSON.parse(s.textContent ?? "");
        return false;
      } catch {
        return true;
      }
    }).length;
    return {
      title: document.title,
      description: meta("description"),
      robots: meta("robots"),
      canonical: document.querySelector<HTMLLinkElement>('link[rel="canonical"]')?.href ?? "",
      og: { title: meta("og:title"), description: meta("og:description"), image: meta("og:image"), url: meta("og:url") },
      icon: Boolean(document.querySelector('link[rel="icon"]')),
      h1: [...document.querySelectorAll("h1")].filter(shown).length,
      badJson,
      images: [...document.images].filter(shown).map((i) => ({ src: i.currentSrc || i.src, alt: i.getAttribute("alt"), broken: i.complete && i.naturalWidth === 0 })),
      links: [...document.querySelectorAll<HTMLAnchorElement>("a[href]")].filter(shown).map((a) => ({ href: a.href, name: (a.textContent || a.getAttribute("aria-label") || a.querySelector("img")?.alt || a.title || "").trim() })),
    };
  });

  if (indexed) {
    if (seen.title.length < 10 || seen.title.length > 65) report(path, `Título de ${seen.title.length} letras (de 10 a 65): «${seen.title}»`);
    if (seen.description.length < 70 || seen.description.length > 165) report(path, `Descripción de ${seen.description.length} letras (de 70 a 165)`);
    if (titles.has(seen.title)) report(path, `Mismo título que ${titles.get(seen.title)}`);
    if (descriptions.has(seen.description)) report(path, `Misma descripción que ${descriptions.get(seen.description)}`);
    titles.set(seen.title, path);
    descriptions.set(seen.description, path);
    if (local(seen.canonical) !== path) report(path, `Dirección canónica equivocada: ${seen.canonical || "ninguna"}`);
    for (const [key, value] of Object.entries(seen.og)) if (!value) report(path, `Falta og:${key}`);
    if (seen.og.image) images.set(local(seen.og.image), path);
    if (/noindex/.test(seen.robots)) report(path, "Está en el mapa del sitio y pide no aparecer en buscadores");
  } else if (!/noindex/.test(seen.robots)) report(path, "No debería aparecer en buscadores");
  if (!seen.icon) report(path, "Sin icono");
  if (seen.h1 !== 1) report(path, `${seen.h1} títulos principales (debe haber uno)`);
  if (seen.badJson) report(path, "Datos estructurados mal escritos");
  for (const image of seen.images) {
    if (image.broken) report(path, `Imagen rota: ${local(image.src)}`);
    if (image.alt === null) report(path, `Imagen sin descripción: ${local(image.src)}`);
    else if (/\.(jpe?g|png|webp|avif)$|^(img|dsc|image)[-_ ]?\d+/i.test(image.alt)) report(path, `La descripción de una imagen es el nombre del archivo: «${image.alt}»`);
  }
  for (const link of seen.links) {
    if (!link.name) report(path, `Enlace sin nombre: ${link.href}`);
    if (link.href.startsWith(BASE)) links.set(local(link.href), path);
    else if (link.href.startsWith("http:")) report(path, `Enlace sin cifrar: ${link.href}`);
  }

  for (const width of WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    await page.waitForTimeout(80);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth);
    if (wide > width) report(path, `Se sale de la pantalla a ${width} px (${wide})`);
  }

  if (!audited.has(kind(path))) {
    audited.add(kind(path));
    for (const width of [1440, 390]) {
      await page.setViewportSize({ width, height: 900 });
      await settle(page);
      // A mitad de una aparición, el texto todavía es casi transparente. Se espera a que
      // todo haya empezado a aparecer (React tarda si la máquina está ocupada) y termine
      await page
        .waitForFunction(
          () =>
            [...document.querySelectorAll<HTMLElement>("[data-reveal]:not(.is-visible)")].every((el) => !el.offsetParent) &&
            // Las de más de dos segundos son las de las fotos de portada, que no paran
            document.getAnimations().every((a) => a.playState !== "running" || Number(a.effect?.getComputedTiming().activeDuration) > 2000),
          undefined,
          { timeout: 10_000 },
        )
        .catch(() => report(path, `A ${width} px hay contenido que no termina de aparecer`));
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      for (const v of violations) for (const node of v.nodes.slice(0, 4)) report(path, `Accesibilidad a ${width} px, ${v.id}: ${node.target.join(" ")}${v.id === "color-contrast" ? ` (${node.any[0]?.message.match(/contrast of ([\d.]+)/)?.[1]})` : ""}`);
    }
  }
  await context.close();
}

// De cuatro en cuatro: más pestañas a la vez no van más rápido
const queue: [string, boolean][] = [...pages.map((p): [string, boolean] => [p, true]), ...PRIVATE.map((p): [string, boolean] => [p, false])];
await Promise.all(
  Array.from({ length: 4 }, async () => {
    for (let next = queue.shift(); next; next = queue.shift()) await visit(...next);
  }),
);
await browser.close();

for (const [href, from] of links) {
  const [path, anchor] = href.split("#");
  const response = await fetch(BASE + (path || "/"), { redirect: "manual" });
  if (response.status !== 200) report(from, `Enlace roto (${response.status}): ${href}`);
  // En el catálogo, la parte tras «#» escoge la categoría: la revisa CatalogGrid
  else if (anchor && path !== "/kormos/catalogo" && !(await response.text()).includes(`id="${decodeURIComponent(anchor)}"`)) report(from, `El enlace apunta a una sección que no existe: ${href}`);
}
for (const [src, from] of images) {
  const response = await fetch(BASE + src);
  const size = (await response.arrayBuffer()).byteLength;
  if (!response.ok || !response.headers.get("content-type")?.startsWith("image/")) report(from, `La imagen para compartir no carga (${response.status}): ${src}`);
  // WhatsApp no muestra las más pesadas
  else if (size > 300_000) report(from, `La imagen para compartir pesa ${Math.round(size / 1000)} KB (máximo 300): ${src}`);
}
// Una dirección cualquiera responde 404. En una ficha, Next ya empezó a enviar la
// página cuando sabe que no existe y el estado se queda en 200: ahí cuenta que
// pida no salir en los buscadores y que se vea la página de error.
for (const path of ["/no-existe", "/kormos/catalogo/no-existe", "/arpad/proyectos/no-existe", "/aracena/proyectos/no-existe"]) {
  const response = await fetch(BASE + path);
  const html = await response.text();
  if (path === "/no-existe" && response.status !== 404) report(path, `Una dirección que no existe responde ${response.status} y no 404`);
  if (!/<meta name="robots" content="noindex/.test(html)) report(path, "Una ficha que no existe puede salir en los buscadores");
  if (!html.includes("Esta página no existe")) report(path, "No se ve la página de error");
  if (!html.includes("Página no encontrada")) report(path, "El título no dice que la página no existe");
}

// Su dirección lleva la clave de un suscriptor, o detrás hay finanzas: Google no carga ahí ni la ve después
for (const path of ["/confirmar", "/baja", "/admin/login"]) {
  const { headers: own } = await fetch(BASE + path);
  if (/google/.test(own.get("content-security-policy") ?? "google")) report(path, "Esta página no debe admitir nada de Google");
  if (own.get("referrer-policy") !== "strict-origin") report(path, "La siguiente página puede ver la dirección completa de esta");
}

const { headers } = await fetch(BASE);
for (const name of ["content-security-policy", "x-content-type-options", "referrer-policy", "permissions-policy", ...(BASE.startsWith("https") ? ["strict-transport-security"] : [])]) if (!headers.get(name)) report("/", `Falta la cabecera de seguridad ${name}`);
if (headers.get("x-powered-by")) report("/", "La cabecera x-powered-by cuenta con qué está hecho el sitio");
const robots = await fetch(`${BASE}/robots.txt`).then((r) => r.text());
for (const path of ["/admin", "/api"]) if (!robots.includes(`Disallow: ${path}`)) report("/robots.txt", `No deja fuera ${path}`);

if (problems.size) {
  for (const [page, list] of problems) console.error(`\n${page}\n${list.map((t) => `  ${t}`).join("\n")}`);
  console.error(`\n${[...problems.values()].flat().length} problemas en ${problems.size} páginas.`);
  process.exit(1);
}
console.log(`${pages.length + PRIVATE.length} páginas y ${links.size} enlaces revisados, sin problemas.`);
