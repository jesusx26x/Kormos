import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { after, before, beforeEach, describe, test } from "node:test";
import tls from "node:tls";
import { verifiedUrl } from "../src/payload/databaseUrl";

test("la conexión pide siempre comprobar el certificado", () => {
  const base = "postgres://usuario:cl%40ve@localhost/datos";
  for (const mode of ["allow", "prefer", "require", "verify-ca", "verify-full"]) {
    assert.equal(verifiedUrl(`${base}?sslmode=${mode}`), `${base}?sslmode=verify-full`);
    assert.equal(verifiedUrl(`${base}?a=1&sslmode=${mode}&channel_binding=require`), `${base}?a=1&sslmode=verify-full&channel_binding=require`);
  }
  // Ni la base local ni la de SQLite cambian
  for (const url of [base, "postgres://finanzas@127.0.0.1:5432/kormos_local", "file:./data/sitio.db"]) assert.equal(verifiedUrl(url), url);
});

/** Un servidor que se hace pasar por PostgreSQL y apunta si alguien llegó a hablarle. */
describe("ante un servidor que no es el nuestro", () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "conexion-"));
  const certificate = path.join(folder, "falso.crt");
  let server: net.Server;
  let url: string;
  let heard = 0;

  before(async () => {
    const key = path.join(folder, "falso.key");
    execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost", "-keyout", key, "-out", certificate], { stdio: "ignore" });
    const secureContext = tls.createSecureContext({ key: fs.readFileSync(key), cert: fs.readFileSync(certificate) });
    server = net.createServer((socket) => {
      socket.on("error", () => {});
      // El cliente pregunta si hay cifrado; se le dice que sí y se sigue cifrado
      socket.once("data", () => {
        socket.write("S");
        const secure = new tls.TLSSocket(socket, { isServer: true, secureContext });
        secure.on("error", () => {});
        secure.once("data", () => {
          heard++;
          secure.destroy();
        });
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "localhost", resolve));
    url = `postgres://usuario:clave@localhost:${(server.address() as net.AddressInfo).port}/datos?sslmode=require`;
  });
  beforeEach(() => (heard = 0));
  after(() => {
    server.close();
    fs.rmSync(folder, { recursive: true });
  });

  /** En un proceso aparte: en qué certificados se confía se decide al arrancar. */
  const attempt = (code: string, env: Record<string, string> = {}) =>
    new Promise<string>((resolve) => {
      const script = `import { connect, run } from "./scripts/respaldos/base.mts"; try { ${code} } catch (e) { console.log(e.message) } process.exit(0)`;
      const child = spawn(process.execPath, ["--import", "tsx/esm", "--input-type=module", "-e", script], {
        env: { PATH: process.env.PATH, PG_BIN: process.env.PG_BIN ?? "", URL_FALSA: url, ...env } as unknown as NodeJS.ProcessEnv,
      });
      let out = "";
      child.stdout.on("data", (d) => (out += d));
      child.stderr.on("data", (d) => (out += d));
      child.on("close", () => resolve(out));
    });
  const ways = {
    "la conexión del programa": "await connect(process.env.URL_FALSA)",
    "pg_dump": `await run("pg_dump", ["--schema-only"], process.env.URL_FALSA)`,
  };

  for (const [name, code] of Object.entries(ways)) {
    test(`${name} corta antes de decirle nada`, async () => {
      const text = await attempt(code);
      assert.match(text, /certificate/i);
      assert.equal(heard, 0, text);
    });
    // Sin esto, la prueba anterior pasaría también si nunca se conectara
    test(`${name} sigue si su certificado es de confianza`, async () => {
      const text = await attempt(code, { NODE_EXTRA_CA_CERTS: certificate });
      assert.equal(heard, 1, text);
    });
  }
});
