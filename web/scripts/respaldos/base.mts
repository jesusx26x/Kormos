// Copiar y recuperar la base de datos con las herramientas de PostgreSQL
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import tls from "node:tls";
import pg from "pg";
import { verifiedUrl } from "../../src/payload/databaseUrl";

const BIN = process.env.PG_BIN ? `${process.env.PG_BIN}/` : "";

/** La dirección va por variables de entorno: en los argumentos la vería cualquier programa del equipo. */
function pgEnv(url: string, trusted: string) {
  const u = new URL(verifiedUrl(url));
  return {
    ...process.env,
    PGHOST: u.hostname,
    PGPORT: u.port || "5432",
    PGUSER: decodeURIComponent(u.username),
    PGPASSWORD: decodeURIComponent(u.password),
    PGDATABASE: decodeURIComponent(u.pathname.slice(1)),
    ...(u.searchParams.get("sslmode") ? { PGSSLMODE: u.searchParams.get("sslmode")!, PGSSLROOTCERT: u.searchParams.get("sslrootcert") ?? trusted } : {}),
  };
}

export async function run(command: string, args: string[], url: string, input?: Buffer) {
  // Estas herramientas no traen en qué certificados confiar, y dónde los busca el
  // sistema cambia en cada uno: se les da la misma lista que usa Node al conectarse
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "certificados-"));
  const trusted = path.join(folder, "confianza.crt");
  try {
    fs.writeFileSync(trusted, tls.getCACertificates("default").join("\n"));
    return await execute(command, args, pgEnv(url, trusted), input);
  } finally {
    fs.rmSync(folder, { recursive: true });
  }
}

function execute(command: string, args: string[], env: NodeJS.ProcessEnv, input?: Buffer) {
  return new Promise<Buffer>((resolve, reject) => {
    const child = spawn(`${BIN}${command}`, args, { env, stdio: ["pipe", "pipe", "pipe"] });
    const out: Buffer[] = [];
    let err = "";
    child.stdout.on("data", (d: Buffer) => out.push(d));
    child.stderr.on("data", (d: Buffer) => (err += d));
    child.on("error", (e) => reject(new Error(`No se pudo ejecutar ${command}: ${e.message}`)));
    child.on("close", (code) => (code === 0 ? resolve(Buffer.concat(out)) : reject(new Error(`${command} terminó con error:\n${err.slice(0, 2000)}`))));
    // Si el programa termina antes de leerlo todo, el error que importa es el suyo
    child.stdin.on("error", () => {});
    child.stdin.end(input);
  });
}

export async function connect(url: string) {
  const db = new pg.Client({ connectionString: verifiedUrl(url) });
  await db.connect();
  return db;
}

/** Filas de cada tabla, y cuántas restricciones, índices, disparadores y tipos hay: con esto se compara la copia. */
export async function inventory(db: pg.Client) {
  const { rows } = await db.query<{ name: string }>("SELECT tablename AS name FROM pg_tables WHERE schemaname = 'public' ORDER BY 1");
  const tables: Record<string, number> = {};
  for (const { name } of rows) {
    tables[name] = Number((await db.query(`SELECT count(*) AS n FROM public.${pg.escapeIdentifier(name)}`)).rows[0].n);
  }
  const structure = (
    await db.query(`SELECT
      (SELECT count(*)::int FROM pg_constraint WHERE connamespace = 'public'::regnamespace AND contype <> 'n') AS restricciones,
      (SELECT count(*)::int FROM pg_indexes WHERE schemaname = 'public') AS indices,
      (SELECT count(*)::int FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid WHERE c.relnamespace = 'public'::regnamespace AND NOT t.tgisinternal) AS disparadores,
      (SELECT count(*)::int FROM pg_type WHERE typnamespace = 'public'::regnamespace AND typtype = 'e') AS tipos`)
  ).rows[0] as Record<string, number>;
  return { tables, structure };
}
export type Inventory = Awaited<ReturnType<typeof inventory>>;

/** Copia e inventario del mismo instante, aunque alguien esté trabajando en el panel. */
export async function dump(url: string) {
  const db = await connect(url);
  try {
    await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const snapshot = (await db.query("SELECT pg_export_snapshot() AS id")).rows[0].id as string;
    const data = await run("pg_dump", ["--format=custom", "--no-owner", "--no-privileges", "--schema=public", `--snapshot=${snapshot}`], url);
    const files = (
      await db.query<{ collection: string; filename: string }>(
        "SELECT 'fotos' AS collection, filename FROM fotos UNION ALL SELECT 'archivos', filename FROM archivos UNION ALL SELECT 'documentos', filename FROM documentos",
      )
    ).rows.filter((f) => f.filename);
    const contents = await inventory(db);
    await db.query("COMMIT");
    return { data, contents, files };
  } finally {
    await db.end();
  }
}

export async function assertEmpty(url: string) {
  const db = await connect(url);
  try {
    const { n } = (await db.query("SELECT count(*)::int AS n FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind IN ('r','p','v','m','S')")).rows[0];
    if (n > 0) throw new Error("La base de destino no está vacía. Por seguridad solo se recupera sobre una base nueva.");
  } finally {
    await db.end();
  }
}

/** Todo o nada: si algo falla, la base de destino queda vacía. */
export async function restore(url: string, data: Buffer) {
  await assertEmpty(url);
  await run("pg_restore", ["--no-owner", "--no-privileges", "--schema=public", "--single-transaction", "--exit-on-error", `--dbname=${new URL(url).pathname.slice(1)}`], url, data);
}

export async function assertSame(url: string, expected: Inventory) {
  const db = await connect(url);
  try {
    const actual = await inventory(db);
    const differences = [
      ...Object.keys({ ...expected.tables, ...actual.tables })
        .filter((t) => expected.tables[t] !== actual.tables[t])
        .map((t) => `tabla ${t}`),
      ...Object.keys(expected.structure).filter((k) => expected.structure[k] !== actual.structure[k]),
    ];
    if (differences.length > 0) throw new Error(`La copia recuperada no coincide con la original en: ${differences.join(", ")}.`);
  } finally {
    await db.end();
  }
}
