// Primer paso de cada publicación en Vercel, antes de tocar la base de datos.
//
// 1. Una vista previa (otra rama) solo se publica si tiene su propia base: con
//    la real, sus migraciones cambiarían el sitio publicado.
// 2. En el sitio real, no se cambian las tablas sin un respaldo reciente y sin
//    guardar antes una copia de los datos en la misma base.
// 3. En el sitio real, el almacén privado guarda, entrega y no deja mirar a nadie.
import pg from "pg";
import { migrations } from "../src/migrations";
import { verifiedUrl } from "../src/payload/databaseUrl";
import { checkPrivateStore } from "./comprobar-almacen.mjs";
import { copyBeforeMigrating } from "./respaldos/copia.mjs";

const MAX_BACKUP_AGE_HOURS = 26;
const { VERCEL_ENV } = process.env;

const stop = (message: string): never => {
  console.error(`\nPublicación detenida: ${message}\n`);
  process.exit(1);
};

if (VERCEL_ENV && VERCEL_ENV !== "production" && process.env.BASE_DE_PRUEBAS !== "1") {
  stop(
    "esta es una vista previa y no consta que tenga su propia base de datos. Conecta una base de pruebas al entorno Preview y agrega ahí BASE_DE_PRUEBAS=1 (ver «Entorno de pruebas» en GUIA-DE-PUBLICACION.md).",
  );
}

if (VERCEL_ENV === "production") {
  const documents = await checkPrivateStore();
  if (documents.state === "expuesto") stop("cualquiera puede abrir lo que se guarda en el almacén de recibos y facturas. Tiene que ser un almacén privado (12.2 en GUIA-DE-PUBLICACION.md).");
  else if (documents.state === "correcto") console.log("Almacén privado: guarda, lee y no se abre sin permiso.");
  else if (documents.state === "falla") console.warn(`Aviso: el almacén privado no responde bien (${documents.reason}). El panel no podrá guardar recibos ni facturas.`);
  else console.warn("Aviso: falta conectar el almacén privado. El panel no acepta recibos ni facturas.");
}

const url = process.env.DATABASE_URI || process.env.DATABASE_URL;
if (VERCEL_ENV === "production" && url?.startsWith("postgres")) {
  const db = new pg.Client({ connectionString: verifiedUrl(url) });
  await db.connect();
  const exists = async (table: string) => (await db.query("SELECT to_regclass($1) IS NOT NULL AS ok", [`public.${table}`])).rows[0].ok as boolean;

  const applied = (await exists("payload_migrations")) ? (await db.query("SELECT name FROM payload_migrations")).rows.map((r) => r.name as string) : [];
  const pending = migrations.filter((m) => !applied.includes(m.name));
  if (applied.length > 0 && pending.length > 0) {
    const last = (await exists("respaldos")) ? ((await db.query("SELECT max(created_at) AS at FROM respaldos")).rows[0].at as Date | null) : null;
    const hours = last ? (Date.now() - last.getTime()) / 3_600_000 : null;
    if (hours === null) {
      console.warn(`Aviso: se van a aplicar ${pending.length} cambios a la base y todavía no hay respaldos automáticos.`);
    } else if (hours > MAX_BACKUP_AGE_HOURS && process.env.MIGRAR_SIN_RESPALDO !== "1") {
      stop(
        `hay cambios para la base de datos y el último respaldo tiene ${Math.round(hours)} horas. Ejecuta el respaldo (GitHub → Actions → Respaldo diario → Run workflow) y publica de nuevo.`,
      );
    }
    const copy = await copyBeforeMigrating(db);
    if (copy) console.log(`Copia previa guardada en «${copy.schema}» (${copy.tables} tablas).`);
    else if (hours === null) stop("la base es demasiado grande para copiarla antes del cambio y no hay respaldos. Activa el respaldo diario.");
  }
  await db.end();
}
console.log("Comprobación previa correcta.");
process.exit(0);
