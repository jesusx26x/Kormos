import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import { errorOf, PASSWORD, startPayload } from "./entorno.mjs";

type App = Awaited<ReturnType<typeof startPayload>>;
type Person = Awaited<ReturnType<App["user"]>>;

let app: App;
let direccion: Person, administracion: Person, personal: Person, sitio: Person;
const uploaded: string[] = [];

before(async () => {
  app = await startPayload("permisos");
  direccion = await app.user("direccion");
  administracion = await app.user("administracion");
  personal = await app.user("personal");
  sitio = await app.user("sitio");
});
after(async () => {
  for (const file of uploaded) fs.rmSync(path.join(process.cwd(), "uploads/documentos", file), { force: true });
  await app.stop();
});

/** Lo que cualquiera ve en el sitio publicado: también lo ve quien solo registra gastos. */
const PUBLIC = ["productos", "categorias", "acabados", "proyectos", "paquetes", "servicios", "equipo", "testimonios", "fotos", "archivos"];
/** Lo único a lo que un usuario de gastos entra, siempre limitado a lo suyo. Una colección nueva falla aquí hasta decidirlo. */
const OWN_ONLY = ["usuarios", "documentos"];

describe("un usuario de gastos no abre nada más, ni por enlace directo", () => {
  test("colecciones", async () => {
    const slugs = app.config.collections.map((c) => c.slug).filter((s) => !s.startsWith("payload-"));
    for (const slug of slugs) {
      const token = personal.token;
      const readable = PUBLIC.includes(slug) || OWN_ONLY.includes(slug);
      assert.equal((await app.request("GET", `/${slug}`, { token })).status, readable ? 200 : 403, `leer ${slug}`);
      if (slug !== "documentos") assert.equal((await app.request("POST", `/${slug}`, { token, body: { name: "x" } })).status, 403, `crear en ${slug}`);
      if (slug !== "usuarios") {
        for (const [method, target] of [["PATCH", "/1"], ["PATCH", "?where[id][exists]=true"], ["DELETE", "/1"], ["DELETE", "?where[id][exists]=true"]]) {
          assert.equal((await app.request(method, `/${slug}${target}`, { token, body: { name: "x" } })).status, 403, `${method} ${slug}${target}`);
        }
      }
      if (app.config.collections.find((c) => c.slug === slug)!.versions) {
        assert.equal((await app.request("GET", `/${slug}/versions`, { token })).status, 403, `historial de ${slug}`);
      }
    }
  });

  test("ajustes del sitio", async () => {
    for (const { slug, versions } of app.config.globals) {
      assert.equal((await app.request("POST", `/globals/${slug}`, { token: personal.token, body: {} })).status, 403, slug);
      if (versions) assert.equal((await app.request("GET", `/globals/${slug}/versions`, { token: personal.token })).status, 403, `historial de ${slug}`);
    }
  });

  test("acciones propias del panel", async () => {
    for (const person of [personal, administracion]) {
      for (const [method, url] of [["GET", "/suscriptores/exportar"], ["GET", "/espacio"], ["POST", "/productos/1/avisar"], ["POST", "/proyectos/1/avisar"]]) {
        assert.equal((await app.request(method, url, { token: person.token })).status, 403, url);
      }
    }
    for (const [method, url] of [["GET", "/suscriptores/exportar"], ["GET", "/espacio"]]) assert.equal((await app.request(method, url)).status, 401, url);
  });

  test("solo ve su propio usuario", async () => {
    const list = await app.request("GET", "/usuarios", { token: personal.token });
    assert.deepEqual((list.json.docs as { id: number }[]).map((d) => d.id), [personal.doc.id]);
    assert.equal((await app.request("GET", `/usuarios/${direccion.doc.id}`, { token: personal.token })).status, 404);
    assert.notEqual((await app.request("PATCH", `/usuarios/${direccion.doc.id}`, { token: personal.token, body: { name: "x" } })).status, 200);
    assert.equal((await app.request("DELETE", `/usuarios/${direccion.doc.id}`, { token: personal.token })).status, 403);
    assert.equal((await app.request("POST", "/usuarios/unlock", { token: personal.token, body: { email: direccion.email } })).status, 403);
  });

  test("no puede subirse el rol ni tocar la verificación de nadie", async () => {
    const body = { name: "Nuevo nombre", role: "direccion", twoStepEnabled: true, twoStepSecret: "x", twoStepRecovery: ["x"] };
    assert.equal((await app.request("PATCH", `/usuarios/${personal.doc.id}`, { token: personal.token, body })).status, 200);
    const saved = await app.payload.findByID({ collection: "usuarios", id: personal.doc.id, showHiddenFields: true });
    assert.equal(saved.name, "Nuevo nombre");
    assert.equal(saved.role, "personal");
    assert.equal(saved.twoStepEnabled, false);
    assert.equal(saved.twoStepSecret, null);
    assert.equal((await app.request("POST", `/usuarios/${sitio.doc.id}/dos-pasos/restablecer`, { token: personal.token })).status, 403);
  });
});

describe("cada rol", () => {
  test("sin sesión no se lee nada privado", async () => {
    for (const slug of ["usuarios", "documentos", "suscriptores", "bitacora", "respaldos", "intentos-codigo", "limites"]) {
      assert.equal((await app.request("GET", `/${slug}`)).status, 403, slug);
    }
  });

  test("el editor cambia el sitio, pero no ve usuarios, documentos ni bitácora", async () => {
    const made = await app.payload.create({ collection: "testimonios", data: { author: "Oculto", quote: "x", brand: "arpad", published: false }, context: { disableRevalidate: true } });
    const ids = async (token?: string) => ((await app.request("GET", "/testimonios", { token })).json.docs as { id: number }[]).map((d) => d.id);
    assert.ok((await ids(sitio.token)).includes(made.id));
    assert.ok(!(await ids(personal.token)).includes(made.id));
    assert.ok(!(await ids()).includes(made.id));
    assert.equal((await app.request("GET", "/suscriptores", { token: sitio.token })).status, 200);
    assert.equal((await app.request("GET", "/suscriptores/exportar", { token: sitio.token })).status, 200);
    for (const slug of ["documentos", "bitacora", "respaldos"]) assert.equal((await app.request("GET", `/${slug}`, { token: sitio.token })).status, 403, slug);
    assert.equal(((await app.request("GET", "/usuarios", { token: sitio.token })).json.docs as unknown[]).length, 1);
  });

  test("Dirección y Administración no ven finanzas sin la verificación en dos pasos", async () => {
    for (const { token, doc } of [direccion, administracion]) {
      assert.equal((await app.request("GET", "/documentos", { token })).status, 403);
      await app.payload.db.updateOne({ collection: "usuarios", id: doc.id, data: { twoStepEnabled: true } });
      assert.equal((await app.request("GET", "/documentos", { token })).status, 200);
    }
    assert.equal((await app.request("GET", "/bitacora", { token: direccion.token })).status, 200);
    assert.equal((await app.request("GET", "/bitacora", { token: administracion.token })).status, 403);
  });

  test("solo Dirección crea usuarios; sin escoger rol nacen con el que menos puede", async () => {
    const body = { email: "nuevo@prueba.test", password: "otra-clave-larga", currentPassword: PASSWORD };
    for (const { token } of [administracion, sitio]) assert.equal((await app.request("POST", "/usuarios", { token, body })).status, 403);
    const made = await app.request("POST", "/usuarios", { token: direccion.token, body });
    assert.equal(made.status, 201);
    assert.equal((made.json.doc as { role: string }).role, "personal");
  });

  test("siempre queda alguien de Dirección", async () => {
    const demote = await app.request("PATCH", `/usuarios/${direccion.doc.id}`, { token: direccion.token, body: { role: "sitio", currentPassword: PASSWORD } });
    assert.equal(demote.status, 400);
    assert.match(errorOf(demote)!.message, /única persona de Dirección/);
    assert.equal((await app.request("DELETE", `/usuarios/${direccion.doc.id}`, { token: direccion.token })).status, 400);
  });
});

describe("documentos privados", () => {
  const PDF = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\nstartxref\n0\n%%EOF");
  const upload = (token: string | undefined, name = "Recibo cliente.pdf", type = "application/pdf", content: Buffer = PDF, extra: object = {}) => {
    const form = new FormData();
    form.set("file", new File([new Uint8Array(content)], name, { type }));
    form.set("_payload", JSON.stringify(extra));
    return app.request("POST", "/documentos", { token, body: form });
  };
  type Doc = { id: number; filename: string; url: string; originalName: string; owner: { id: number } | number; sha256: string };
  let mine: Doc, theirs: Doc;

  before(async () => {
    const a = await upload(personal.token, undefined, undefined, undefined, { owner: direccion.doc.id, sha256: "falso", originalName: "falso" });
    assert.equal(a.status, 201, a.text);
    mine = a.json.doc as Doc;
    theirs = (await upload(administracion.token)).json.doc as Doc;
    uploaded.push(mine.filename, theirs.filename);
  });

  test("se guardan con nombre al azar, dueño y huella que no se pueden falsear", () => {
    assert.match(mine.filename, /^[0-9a-f-]{36}\.pdf$/);
    assert.equal(mine.originalName, "Recibo cliente.pdf");
    assert.equal(typeof mine.owner === "object" ? mine.owner.id : mine.owner, personal.doc.id);
    assert.match(mine.sha256, /^[0-9a-f]{64}$/);
  });

  test("el enlace directo solo le abre a quien tiene permiso", async () => {
    const open = (doc: Doc, token?: string) => app.request("GET", `/documentos/file/${doc.filename}`, { token });
    const own = await open(mine, personal.token);
    assert.equal(own.status, 200);
    assert.equal(own.text, PDF.toString());
    assert.equal(own.headers.get("cache-control"), "private, no-store");
    assert.equal(own.headers.get("x-content-type-options"), "nosniff");
    assert.equal((await open(mine, direccion.token)).status, 200);
    for (const token of [undefined, sitio.token]) assert.ok([403, 404].includes((await open(mine, token)).status));
    assert.ok([403, 404].includes((await open(theirs, personal.token)).status));
    assert.deepEqual(((await app.request("GET", "/documentos", { token: personal.token })).json.docs as Doc[]).map((d) => d.id), [mine.id]);
  });

  test("nadie los cambia ni los borra", async () => {
    for (const { token } of [direccion, administracion, personal]) {
      assert.equal((await app.request("PATCH", `/documentos/${mine.id}`, { token, body: { originalName: "otro" } })).status, 403);
      assert.equal((await app.request("DELETE", `/documentos/${mine.id}`, { token })).status, 403);
    }
  });

  test("se rechaza lo que no es foto ni PDF, lo que pesa de más y a quien no puede", async () => {
    assert.equal((await upload(sitio.token)).status, 403);
    assert.equal((await upload(undefined)).status, 403);
    assert.equal((await upload(personal.token, "pagina.html", "text/html", Buffer.from("<script>alert(1)</script>"))).status, 400);
    assert.equal((await upload(personal.token, "falso.pdf", "application/pdf", Buffer.from("<html><script>alert(1)</script></html>"))).status, 400);
    const heavy = await upload(personal.token, "pesado.pdf", "application/pdf", Buffer.concat([PDF, Buffer.alloc(4.2 * 1024 * 1024), PDF]));
    assert.equal(heavy.status, 400);
    assert.match(errorOf(heavy)!.message, /máximo es 4 MB/);
  });

  test("publicado y sin almacén privado, avisa en vez de perder el recibo", async () => {
    process.env.VERCEL = "1";
    const refused = await upload(personal.token);
    delete process.env.VERCEL;
    assert.equal(refused.status, 503);
  });
});

describe("bitácora", () => {
  test("apunta quién cambió qué, sin contraseñas ni claves", async () => {
    await app.request("PATCH", `/usuarios/${sitio.doc.id}`, { token: direccion.token, body: { role: "personal", password: "clave-cambiada-123", currentPassword: PASSWORD } });
    const { docs } = await app.payload.find({ collection: "bitacora", where: { and: [{ docId: { equals: String(sitio.doc.id) } }, { action: { equals: "modificar" } }] } });
    assert.equal(docs.length, 1);
    assert.equal(docs[0].userEmail, direccion.email);
    assert.match(docs[0].summary!, /Rol: Editor del sitio → Personal autorizado/);
    assert.match(docs[0].summary!, /Contraseña cambiada/);
    const everything = JSON.stringify(await app.payload.find({ collection: "bitacora", pagination: false }));
    for (const secret of ["clave-cambiada-123", PASSWORD, "hash", "salt", "twoStepSecret"]) assert.ok(!everything.includes(secret), secret);
  });

  test("ni la base de datos deja cambiarla o borrarla", async () => {
    const { default: pg } = await import("pg");
    const db = new pg.Client({ connectionString: app.url });
    await db.connect();
    for (const sql of ["UPDATE bitacora SET summary = 'x'", "DELETE FROM bitacora", "TRUNCATE bitacora CASCADE"]) await assert.rejects(db.query(sql), /no se puede modificar/, sql);
    await db.end();
  });
});
