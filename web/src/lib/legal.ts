/**
 * Páginas legales. LEGAL_VERSION cambia cada vez que cambia lo que se acepta:
 * se guarda junto a cada suscripción, para saber qué texto aceptó esa persona.
 */
export const LEGAL_VERSION = "2026-12-29";
export const LEGAL_UPDATED = "29 de diciembre de 2026";

export const LEGAL = {
  privacidad: { path: "/legal/privacidad", label: "Privacidad" },
  terminos: { path: "/legal/terminos", label: "Términos y condiciones" },
  cookies: { path: "/legal/cookies", label: "Cookies" },
  creditos: { path: "/legal/creditos", label: "Créditos de las imágenes" },
} as const;

/** Condiciones de la promoción, dentro de los términos. */
export const PROMO_TERMS_PATH = `${LEGAL.terminos.path}#cupones`;
/** Lo que se acepta al pedir una cotización, dentro de los términos. */
export const ORDER_TERMS_PATH = `${LEGAL.terminos.path}#cotizaciones`;
