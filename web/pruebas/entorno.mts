// Cada archivo de pruebas trabaja en su propia base PostgreSQL, creada vacía,
// con las migraciones de verdad y borrada al terminar. Nunca usa la del sitio.
import pg from "pg";
import type { Payload } from "payload";
import type { Usuario } from "../src/payload-types";
import type { Role } from "../src/payload/roles";

const SERVER = process.env.PRUEBAS_DATABASE_URL ?? "postgres://postgres:postgres@127.0.0.1:5432/postgres";
if (!["127.0.0.1", "localhost"].includes(new URL(SERVER).hostname)) throw new Error("Las pruebas solo corren contra un PostgreSQL local.");

const onServer = async (sql: string) => {
  const db = new pg.Client({ connectionString: SERVER });
  await db.connect();
  await db.query(sql);
  await db.end();
};

export async function temporaryDatabase(label: string) {
  const name = `kormos_prueba_${label}_${process.pid}`;
  await onServer(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
  await onServer(`CREATE DATABASE ${name}`);
  const url = new URL(SERVER);
  url.pathname = `/${name}`;
  return { url: url.toString(), drop: () => onServer(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`) };
}

export const PASSWORD = "una-clave-larga-de-prueba";

/** Payload sobre una base nueva. Hay que llamarla antes de importar nada que lea la configuración. */
export async function startPayload(label: string, { migrate = true } = {}) {
  const database = await temporaryDatabase(label);
  for (const key of ["VERCEL", "VERCEL_ENV", "BLOB_READ_WRITE_TOKEN", "DOCUMENTOS_READ_WRITE_TOKEN", "DOCUMENTOS_STORE_ID", "RESEND_API_KEY", "EMAIL_FROM"]) delete process.env[key];
  process.env.DATABASE_URI = database.url;
  process.env.PAYLOAD_SECRET = "secreto-solo-para-pruebas";

  const { getPayload, handleEndpoints } = await import("payload");
  const configModule = await import("../src/payload.config");
  const config = await ((configModule.default as unknown as { default?: typeof configModule.default }).default ?? configModule.default);
  const payload: Payload = await getPayload({ config });
  payload.logger.level = "silent";
  type Migrations = NonNullable<NonNullable<Parameters<typeof payload.db.migrate>[0]>["migrations"]>;
  const migrations = (await import("../src/migrations")).migrations as unknown as Migrations;
  if (migrate) await payload.db.migrate({ migrations });

  /** Una petición como las que llegan por internet, con la sesión de quien se indique. */
  async function request(method: string, path: string, { token, body, headers }: { token?: string; body?: unknown; headers?: Record<string, string> } = {}) {
    const isForm = body instanceof FormData;
    const response = await handleEndpoints({
      config,
      request: new Request(`http://localhost:3000/api${path}`, {
        method,
        headers: {
          ...(token ? { Authorization: `JWT ${token}` } : {}),
          ...(body && !isForm ? { "Content-Type": "application/json" } : {}),
          ...headers,
        },
        body: isForm ? body : body ? JSON.stringify(body) : undefined,
      }),
    });
    const text = await response.clone().text();
    let json: Record<string, unknown> = {};
    try {
      json = JSON.parse(text);
    } catch {
      // No todas las respuestas son JSON (archivos, CSV)
    }
    return { status: response.status, headers: response.headers, text, json, response };
  }

  const login = (email: string, code?: string, password = PASSWORD) => request("POST", "/usuarios/login", { body: { email, password, code } });

  async function user(role: Role, email = `${role}@prueba.test`) {
    const doc = (await payload.create({ collection: "usuarios", data: { email, password: PASSWORD, role, name: role } })) as Usuario;
    const token = (await login(email)).json.token as string;
    return { doc, token, email };
  }

  const stop = async () => {
    await payload.destroy();
    // Payload deja una conexión abierta: sin cerrarla, borrar la base sería un error
    const { pool } = payload.db as unknown as { pool: { _clients: pg.Client[]; on(event: "error", fn: () => void): void } };
    pool.on("error", () => {});
    await Promise.all(pool._clients.map((c) => c.on("error", () => {}).end()));
    await database.drop();
  };
  return { payload, config, migrations, request, login, user, stop, url: database.url };
}

export const errorOf = (r: { json: Record<string, unknown> }) => (r.json.errors as { message: string; data?: { step?: string } }[] | undefined)?.[0];
