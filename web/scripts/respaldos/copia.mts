// Copia de los datos dentro de la misma base, justo antes de cambiar las tablas.
// Sirve para deshacer una migración que salga mal; no sustituye al respaldo
// diario, porque se perdería junto con la base.
import pg from "pg";

const KEEP = 2;
const MAX_BYTES = 100 * 1024 * 1024;
const PREFIX = "copia_";

/** Devuelve el nombre de la copia, o null si la base es demasiado grande para duplicarla. */
export async function copyBeforeMigrating(db: pg.Client, now = new Date()) {
  const { rows: tables } = await db.query<{ name: string }>("SELECT tablename AS name FROM pg_tables WHERE schemaname = 'public' ORDER BY 1");
  const { bytes } = (await db.query("SELECT coalesce(sum(pg_table_size(oid)), 0)::bigint::text AS bytes FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relkind = 'r'")).rows[0];
  if (Number(bytes) > MAX_BYTES) return null;

  const schema = PREFIX + now.toISOString().replace(/\D/g, "").slice(0, 14);
  // Todo o nada, y con todas las tablas del mismo instante
  await db.query("BEGIN ISOLATION LEVEL REPEATABLE READ");
  try {
    await db.query(`CREATE SCHEMA ${schema}`);
    await db.query(`REVOKE ALL ON SCHEMA ${schema} FROM PUBLIC`);
    for (const { name } of tables) {
      const table = pg.escapeIdentifier(name);
      await db.query(`CREATE TABLE ${schema}.${table} AS TABLE public.${table}`);
    }
    // El nombre completo del patrón evita tocar cualquier espacio que no sea una copia nuestra
    const { rows: copies } = await db.query<{ name: string }>("SELECT nspname AS name FROM pg_namespace WHERE nspname ~ '^copia_[0-9]{14}$' ORDER BY 1 DESC");
    for (const { name } of copies.slice(KEEP)) await db.query(`DROP SCHEMA ${name} CASCADE`);
    await db.query("COMMIT");
  } catch (err) {
    await db.query("ROLLBACK");
    throw err;
  }
  return { schema, tables: tables.length };
}
