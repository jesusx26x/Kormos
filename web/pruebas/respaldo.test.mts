import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import pg from "pg";
import { copyFiles, type Source } from "../scripts/respaldos/archivos.mjs";
import { cipherFor } from "../scripts/respaldos/cifrado.mjs";
import { destination, expired } from "../scripts/respaldos/destino.mjs";
import { startPayload, temporaryDatabase } from "./entorno.mjs";

const KEY = "clave-de-respaldo-solo-para-pruebas-0123456789";
const folder = fs.mkdtempSync(path.join(os.tmpdir(), "respaldo-"));
let app: Awaited<ReturnType<typeof startPayload>>;
const spare: Awaited<ReturnType<typeof temporaryDatabase>>[] = [];

before(async () => {
  app = await startPayload("respaldo");
  const { doc } = await app.user("direccion");
  await app.payload.update({ collection: "usuarios", id: doc.id, data: { name: "Ñandú «Pérez»" } });
});
after(async () => {
  await app.stop();
  await Promise.all(spare.map((d) => d.drop()));
  fs.rmSync(folder, { recursive: true });
});

const empty = async (label: string) => {
  const database = await temporaryDatabase(label);
  spare.push(database);
  return database.url;
};
const run = (script: string, args: string[], env: Record<string, string> = {}) => {
  const result = spawnSync(process.execPath, ["--import", "tsx/esm", `scripts/${script}.mts`, ...args], {
    env: { PATH: process.env.PATH, PG_BIN: process.env.PG_BIN ?? "", RESPALDO_CARPETA: folder, RESPALDO_CLAVE: KEY, RESPALDO_BASE_URL: app.url, ...env } as unknown as NodeJS.ProcessEnv,
    encoding: "utf8",
  });
  return { ok: result.status === 0, text: result.stdout + result.stderr };
};
/** Todo el contenido de la base, tabla por tabla. */
const contents = async (url: string) => {
  const db = new pg.Client({ connectionString: url });
  await db.connect();
  const { rows } = await db.query<{ t: string }>("SELECT tablename AS t FROM pg_tables WHERE schemaname = 'public' ORDER BY 1");
  const out: Record<string, string> = {};
  // La propia tabla de respaldos cambia al terminar la copia
  for (const { t } of rows.filter((r) => r.t !== "respaldos")) out[t] = JSON.stringify((await db.query(`SELECT x::text FROM "${t}" x ORDER BY 1`)).rows);
  await db.end();
  return out;
};

describe("respaldo diario", () => {
  test("copia, comprueba y recupera la base completa en una vacía", async () => {
    const made = run("respaldo", [], { RESPALDO_VERIFICAR_URL: await empty("verificar") });
    assert.ok(made.ok, made.text);
    const { docs } = await app.payload.find({ collection: "respaldos" });
    assert.equal(docs.length, 1);

    const target = await empty("recuperada");
    const restored = run("recuperar-respaldo", ["base", "ultima"], { RECUPERAR_EN_URL: target });
    assert.ok(restored.ok, restored.text);
    const original = await contents(app.url);
    assert.ok(Object.keys(original).length > 30);
    assert.deepEqual(await contents(target), original);

    const db = new pg.Client({ connectionString: target });
    await db.connect();
    await assert.rejects(db.query("DELETE FROM bitacora"), /no se puede modificar/);
    // Los contadores siguen donde iban: el próximo registro no choca con uno viejo
    await db.query("INSERT INTO respaldos (name) VALUES ('siguiente')");
    await db.query("INSERT INTO usuarios (email) VALUES ('siguiente@prueba.test')");
    await db.end();

    const again = run("recuperar-respaldo", ["base", "ultima"], { RECUPERAR_EN_URL: target });
    assert.ok(!again.ok);
    assert.match(again.text, /no está vacía/);
  });

  test("la copia no se lee sin la clave ni se acepta si está dañada", async () => {
    const file = fs.readdirSync(path.join(folder, "base")).find((f) => f.endsWith(".dump"))!;
    const data = fs.readFileSync(path.join(folder, "base", file));
    assert.ok(!data.includes("PGDMP") && !data.includes("prueba.test"));
    const target = await empty("clave");
    const wrong = run("recuperar-respaldo", ["base", "ultima"], { RECUPERAR_EN_URL: target, RESPALDO_CLAVE: KEY.replace("0", "9") });
    assert.ok(!wrong.ok);
    assert.match(wrong.text, /clave no es la correcta/);
    data[data.length - 5] ^= 1;
    assert.throws(() => cipherFor(KEY).decrypt(data), /dañado/);
    assert.throws(() => cipherFor("corta"), /32 caracteres/);
  });

  test("falla, y no se apunta como hecho, si falta un documento", async () => {
    await app.payload.db.create({ collection: "documentos", data: { filename: "recibo-perdido.pdf" } });
    const made = run("respaldo", [], { RESPALDO_VERIFICAR_URL: await empty("falta") });
    assert.ok(!made.ok);
    assert.match(made.text, /Faltan 1 documentos/);
    assert.equal((await app.payload.count({ collection: "respaldos" })).totalDocs, 1);
  });
});

test("los archivos se copian una vez, se actualizan si cambian y no se pierden al borrarlos", async () => {
  process.env.RESPALDO_CARPETA = fs.mkdtempSync(path.join(folder, "archivos-"));
  const store = destination();
  const cipher = cipherFor(KEY);
  const files = new Map([["a.pdf", crypto.randomBytes(2000)], ["carpeta/ñ b.jpg", crypto.randomBytes(300)]]);
  const dates = new Map([...files.keys()].map((k) => [k, new Date(Date.now() - 60_000)]));
  const source: Source = {
    folder: "privado",
    async *files() {
      for (const [pathname, body] of files) yield { pathname, size: body.length, uploadedAt: dates.get(pathname)! };
    },
    read: async (pathname) => files.get(pathname)!,
  };
  assert.equal((await copyFiles([source], store, cipher)).copied, 2);
  assert.equal((await copyFiles([source], store, cipher)).copied, 0);
  files.set("a.pdf", crypto.randomBytes(2000));
  dates.set("a.pdf", new Date(Date.now() + 5000));
  assert.equal((await copyFiles([source], store, cipher)).copied, 1);
  assert.deepEqual(cipher.decrypt(await store.get("archivos/privado/a.pdf")), files.get("a.pdf"));
  files.delete("carpeta/ñ b.jpg");
  assert.equal((await copyFiles([source], store, cipher)).saved.size, 2);

  const out = path.join(folder, "salida");
  const result = run("recuperar-respaldo", ["archivos", out], { RESPALDO_CARPETA: process.env.RESPALDO_CARPETA });
  assert.ok(result.ok, result.text);
  assert.deepEqual(fs.readFileSync(path.join(out, "privado/a.pdf")), files.get("a.pdf"));
  assert.ok(fs.existsSync(path.join(out, "privado/carpeta/ñ b.jpg")));
});

test("se conservan 35 días y la primera copia de cada mes", () => {
  const days = Array.from({ length: 120 }, (_, i) => `base/${new Date(Date.UTC(2027, 0, 1 + i)).toISOString().slice(0, 10)}T08-00-00.dump`);
  const now = new Date(Date.UTC(2027, 0, 120, 8));
  const gone = expired(days, now);
  const kept = days.filter((d) => !gone.includes(d));
  assert.equal(kept.length, 36 + 3);
  for (const month of ["01", "02", "03", "04"]) assert.ok(kept.includes(`base/2027-${month}-01T08-00-00.dump`));
  assert.deepEqual(expired([], now), []);
});
