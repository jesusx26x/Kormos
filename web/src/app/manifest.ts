import type { MetadataRoute } from "next";

/** Nombre, colores e icono al guardar el sitio en la pantalla del teléfono. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Arpad Studio, Kormós y Aracena Studio",
    short_name: "Grupo Arpad",
    description: "Arquitectura, mobiliario a medida y visualización arquitectónica en República Dominicana.",
    lang: "es-DO",
    start_url: "/",
    display: "browser",
    background_color: "#17130f",
    theme_color: "#1e1b18",
    icons: [
      { src: "/brand/icono-192.png", sizes: "192x192", type: "image/png" },
      { src: "/brand/icono-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
