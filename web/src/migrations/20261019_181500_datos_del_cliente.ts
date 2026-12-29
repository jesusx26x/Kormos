import type { MigrateDownArgs, MigrateUpArgs } from "@payloadcms/db-postgres";

// Pasó al panel las fotos de portada y los nombres completos del equipo.
// Ya se aplicó en la base del sitio. Escribía con los campos de hoy, así que
// una base nueva se detenía aquí en cuanto se agregaba un campo. Una base nueva
// recibe ese contenido, ya corregido, de `npm run seed`.
export async function up(_args: MigrateUpArgs): Promise<void> {}

export async function down(_args: MigrateDownArgs): Promise<void> {}
