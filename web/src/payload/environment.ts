/**
 * Entorno de pruebas: cualquier publicación de Vercel que no sea la real
 * (ver "Entorno de pruebas" en GUIA-DE-PUBLICACION.md). Su base es una copia,
 * con correos de personas reales: por eso no envía ningún correo.
 */
export const isTestEnvironment = () => Boolean(process.env.VERCEL_ENV) && process.env.VERCEL_ENV !== "production";
