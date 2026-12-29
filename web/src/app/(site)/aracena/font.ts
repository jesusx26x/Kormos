import localFont from "next/font/local";

// La misma de app/fonts.ts, pero precargada: aquí es la de los titulares y, si
// llega tarde, el texto grande cambia de tamaño a la vista.
export const marcellus = localFont({ variable: "--font-marcellus", src: "../../fuentes/marcellus.woff2", weight: "400", display: "swap", adjustFontFallback: "Times New Roman" });
