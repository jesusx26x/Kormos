import type { Metadata } from "next";
import { CookieSettings } from "@/components/CookieSettings";
import { getLegal } from "@/data/legal";
import { LEGAL } from "@/lib/legal";
import { pageMeta } from "@/lib/seo";
import { LegalPage, Table } from "../LegalPage";
import styles from "./cookies.module.css";

export const metadata: Metadata = pageMeta({
  title: "Política de cookies · Grupo Arpad",
  description: "Qué guarda en tu navegador el sitio de Arpad Studio, Kormós y Aracena Studio, para qué sirve, cuánto dura y cómo cambiar de opinión.",
  path: LEGAL.cookies.path,
});

const OWN = [
  ["intro-visto", "No repetir la animación de entrada.", "Hasta cerrar la pestaña"],
  ["catalogo-filtro", "Recordar la categoría que mirabas en el catálogo.", "Hasta cerrar la pestaña"],
  ["kormos-seleccion-v1", "Guardar «Mi selección».", "Hasta que la vacíes"],
];
const CHOICE = ["medicion-v1", "Recordar si aceptaste o rechazaste las estadísticas.", "12 meses"];

export default async function Cookies() {
  const { analyticsId } = await getLegal();
  return (
    <LegalPage title="Política de cookies">
      <p>Una cookie es un archivo pequeño que un sitio guarda en tu navegador. También hay otras formas de guardar datos ahí, y esta página las cubre todas.</p>

      <h2>Lo necesario para que funcione</h2>
      <p>No son cookies y no salen de tu navegador: nadie más las ve, tampoco nosotros. Por eso no hace falta pedirte permiso.</p>
      <Table heads={["Nombre", "Para qué", "Cuánto dura"]} rows={analyticsId ? [...OWN, CHOICE] : OWN} />

      <h2>Estadísticas de visitas</h2>
      {analyticsId ? (
        <>
          <p>
            Usamos Google Analytics para saber qué páginas se visitan y desde cuáles nos escriben. Se activa solo si pulsas «Aceptar»; antes no se carga nada de Google. No lo usamos para mostrarte publicidad, y nunca
            le enviamos lo que escribes en los formularios.
          </p>
          <Table
            heads={["Nombre", "Para qué", "Cuánto dura"]}
            rows={[
              ["_ga", "Distinguir una visita de otra.", "Hasta 2 años"],
              [`_ga_${analyticsId.slice(2)}`, "Mantener los datos de la visita en curso.", "Hasta 2 años"],
            ]}
          />
          <p>Puedes cambiar de opinión cuando quieras. Si rechazas, dejamos de medir y borramos estas cookies.</p>
          <p>
            <CookieSettings className={styles.settings} />
          </p>
        </>
      ) : (
        <p>Ahora mismo no usamos ninguna. Si algún día las activamos, te pediremos permiso antes y aparecerán aquí.</p>
      )}

      <h2>El panel de administración</h2>
      <p>Quienes trabajan con nosotros entran a un panel privado que usa sus propias cookies para mantener la sesión abierta y recordar sus preferencias. Si solo visitas el sitio, no te afectan.</p>

      <h2>Cómo borrarlas</h2>
      <p>Desde la configuración de tu navegador puedes borrar lo que haya guardado cualquier sitio. Si borras lo de este, perderás «Mi selección».</p>
    </LegalPage>
  );
}
