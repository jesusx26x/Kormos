import localFont from "next/font/local";

// Compartidas por el layout del sitio, la página 404 global y el panel
// (cada layout raíz carga sus propias fuentes).
//
// Los archivos están en el proyecto y no se piden a Google al compilar: una
// respuesta inesperada de Google Fonts detenía la publicación. Son las mismas
// fuentes (latín, variables), con licencia libre: ver fuentes/LICENCIAS.txt.

// Sans fina y espaciada (Kormós, texto base de todo el sitio)
const jost = localFont({ variable: "--font-jost", src: "./fuentes/jost.woff2", weight: "300 500", display: "swap" });
// Serif editorial (titulares de Arpad)
const cormorant = localFont({
  variable: "--font-cormorant",
  src: [
    { path: "./fuentes/cormorant-garamond.woff2", weight: "400 500", style: "normal" },
    { path: "./fuentes/cormorant-garamond-cursiva.woff2", weight: "400 500", style: "italic" },
  ],
  display: "swap",
  adjustFontFallback: "Times New Roman",
  // Solo la usa Arpad: no se precarga en todas las páginas
  preload: false,
});
// Serif clásica en mayúsculas (Aracena)
const marcellus = localFont({ variable: "--font-marcellus", src: "./fuentes/marcellus.woff2", weight: "400", display: "swap", adjustFontFallback: "Times New Roman", preload: false });
// Sans humanista (texto del logotipo de Arpad)
const montserrat = localFont({ variable: "--font-montserrat", src: "./fuentes/montserrat.woff2", weight: "400 500", display: "swap", preload: false });

export const FONT_VARIABLES = `${jost.variable} ${cormorant.variable} ${marcellus.variable} ${montserrat.variable}`;
