import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { after, before, describe, test } from "node:test";
import pg from "pg";
import { checkPrivateStore, type Probe } from "../scripts/comprobar-almacen.mjs";
import { PASSWORD, startPayload } from "./entorno.mjs";

let app: Awaited<ReturnType<typeof startPayload>>;
let db: pg.Client;
before(async () => {
  app = await startPayload("publicacion", { migrate: false });
  db = new pg.Client({ connectionString: app.url });
  await db.connect();
});
after(async () => {
  await db.end();
  await app.stop();
});

const check = (env: Record<string, string>) => {
  const result = spawnSync(process.execPath, ["--import", "tsx/esm", "scripts/comprobar-publicacion.mts"], {
    env: { PATH: process.env.PATH, DATABASE_URI: app.url, ...env } as unknown as NodeJS.ProcessEnv,
    encoding: "utf8",
  });
  return { ok: result.status === 0, text: result.stdout + result.stderr };
};

const copyNames = async () => (await db.query("SELECT nspname AS name FROM pg_namespace WHERE nspname LIKE 'copia%' ORDER BY 1")).rows.map((r) => r.name as string);

test("ninguna migración usa los campos de hoy: una base nueva se detendría al agregar uno", () => {
  const files = fs.readdirSync("src/migrations").filter((f) => /^\d.*\.ts$/.test(f));
  assert.ok(files.length > 0);
  const live = files.filter((f) => /\bpayload\s*\.\s*(find|create|update|delete|count|db)/.test(fs.readFileSync(`src/migrations/${f}`, "utf8")));
  assert.deepEqual(live, [], "Escribe los datos con SQL, o cárgalos en scripts/seed.mts");
});

describe("migración de los roles", () => {
  test("los usuarios que ya existían conservan su acceso como Dirección", async () => {
    const index = app.migrations.findIndex((m) => m.name.endsWith("roles_bitacora_y_documentos"));
    await app.payload.db.migrate({ migrations: app.migrations.slice(0, index) });
    await db.query("INSERT INTO usuarios (name, email) VALUES ('Antes', 'antes@prueba.test')");

    const first = check({ VERCEL_ENV: "production" });
    assert.ok(first.ok, first.text);
    assert.match(first.text, /todavía no hay respaldos/);

    // La copia guarda los datos de antes, sin las columnas nuevas
    const copies = await copyNames();
    assert.equal(copies.length, 1);
    assert.deepEqual((await db.query(`SELECT name, email FROM ${copies[0]}.usuarios`)).rows, [{ name: "Antes", email: "antes@prueba.test" }]);

    await app.payload.db.migrate({ migrations: app.migrations });
    assert.equal((await db.query("SELECT role FROM usuarios")).rows[0].role, "direccion");
  });

  test("el primer usuario de un panel nuevo es de Dirección", async () => {
    await db.query("DELETE FROM usuarios");
    const res = await app.request("POST", "/usuarios/first-register", { body: { email: "primero@prueba.test", password: PASSWORD } });
    assert.equal(res.status, 200, res.text);
    assert.equal((await db.query("SELECT role FROM usuarios")).rows[0].role, "direccion");
  });
});

describe("comprobación antes de publicar", () => {
  test("una vista previa sin su propia base no se publica", () => {
    assert.ok(!check({ VERCEL_ENV: "preview" }).ok);
    assert.ok(check({ VERCEL_ENV: "preview", BASE_DE_PRUEBAS: "1" }).ok);
  });

  test("con cambios pendientes hace falta un respaldo reciente", async () => {
    await db.query("DELETE FROM payload_migrations WHERE name = $1", [app.migrations.at(-1)!.name]);
    await db.query("INSERT INTO respaldos (name, created_at) VALUES ('viejo', now() - interval '3 days')");
    const old = check({ VERCEL_ENV: "production" });
    assert.ok(!old.ok);
    assert.match(old.text, /72 horas/);
    assert.ok(check({ VERCEL_ENV: "production", MIGRAR_SIN_RESPALDO: "1" }).ok);
    await db.query("INSERT INTO respaldos (name) VALUES ('de hoy')");
    assert.ok(check({ VERCEL_ENV: "production" }).ok);
  });

  test("se conservan solo las dos últimas copias y nada ajeno se borra", async () => {
    const { copyBeforeMigrating } = await import("../scripts/respaldos/copia.mjs");
    await db.query("CREATE SCHEMA copia_del_cliente");
    for (const day of [1, 2, 3]) await copyBeforeMigrating(db, new Date(Date.UTC(2030, 0, day)));
    assert.deepEqual(await copyNames(), ["copia_20300102000000", "copia_20300103000000", "copia_del_cliente"]);
  });
});

describe("almacén privado de recibos y facturas", () => {
  const attempt = async (changes: Partial<Probe> = {}) => {
    const files = new Map<string, string>();
    const result = await checkPrivateStore({
      save: async (name, body) => (files.set(name, body), { url: `https://almacen.test/${name}` }),
      read: async (name) => files.get(name) ?? null,
      remove: async (name) => void files.delete(name),
      open: async () => ({ ok: false }),
      ...changes,
    });
    assert.equal(files.size, 0, "La prueba no deja nada guardado");
    return result.state;
  };

  test("distingue si funciona, si falla y si está a la vista", async () => {
    assert.equal(await attempt(), "correcto");
    assert.equal(await attempt({ open: async () => ({ ok: true }) }), "expuesto");
    assert.equal(await attempt({ read: async () => "otra cosa" }), "falla");
    assert.equal(await attempt({ save: () => Promise.reject(new Error("sin permiso")) }), "falla");
    assert.equal((await checkPrivateStore(null)).state, "sin conectar");
  });

  test("sin conectar, el sitio se publica y lo avisa", () => {
    const result = check({ VERCEL_ENV: "production", MIGRAR_SIN_RESPALDO: "1" });
    assert.ok(result.ok, result.text);
    assert.match(result.text, /falta conectar el almacén privado/);
  });
});

test("el entorno de pruebas nunca envía correos", async () => {
  const { emailConfigured } = await import("../src/payload/emails");
  Object.assign(process.env, { RESEND_API_KEY: "re_x", EMAIL_FROM: "x@prueba.test" });
  assert.equal(emailConfigured(), true);
  process.env.VERCEL_ENV = "preview";
  assert.equal(emailConfigured(), false);
  for (const key of ["RESEND_API_KEY", "EMAIL_FROM", "VERCEL_ENV"]) delete process.env[key];
});

test("compilado, los mensajes propios llegan a la pantalla y los internos no", async () => {
  const { keepPublicMessage } = await import("../src/payload/errors");
  const run = (error: object) => keepPublicMessage({ error, result: { errors: [{ message: "An unknown error occurred." }] } } as never) as { response: { errors: { message: string }[] } } | undefined;
  assert.equal(run({ name: "", message: "Escribe el código.", isPublic: true })?.response.errors[0].message, "Escribe el código.");
  assert.equal(run({ name: "", message: "clave de la base", isPublic: false }), undefined);
  assert.equal(run({ name: "Error", message: "clave de la base" }), undefined);
});
