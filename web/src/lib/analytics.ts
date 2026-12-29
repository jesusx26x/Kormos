"use client";

import { useSyncExternalStore } from "react";

// Medición con Google Analytics, solo si la persona la acepta. Hasta entonces no
// se carga nada de Google ni se guarda ninguna cookie.

export type Choice = "si" | "no";

const KEY = "medicion-v1";
/** Pasado este tiempo se vuelve a preguntar. */
const VALID_MS = 365 * 24 * 60 * 60 * 1000;

type Gtag = (...args: unknown[]) => void;
declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: Gtag;
  }
}

let choice: Choice | null | undefined;
let asking = false;
/** Botón que volvió a abrir el aviso: al responder, el foco vuelve ahí. */
let opener: HTMLElement | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function read(): Choice | null {
  if (choice !== undefined) return choice;
  choice = null;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "null") as { choice?: Choice; at?: number } | null;
    if (saved?.choice && Date.now() - Number(saved.at) < VALID_MS) choice = saved.choice;
  } catch {
    // Sin almacenamiento (modo privado) se pregunta en cada visita
  }
  return choice;
}

export const consent = {
  subscribe(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
  choose(value: Choice) {
    choice = value;
    asking = false;
    try {
      localStorage.setItem(KEY, JSON.stringify({ choice: value, at: Date.now() }));
    } catch {}
    emit();
    // El aviso desaparece con el botón pulsado: sin esto, el foco se pierde
    const next = opener ?? document.getElementById("contenido");
    if (!opener) next?.setAttribute("tabindex", "-1");
    next?.focus({ preventScroll: true });
    opener = null;
  },
  /** Desde «Preferencias de cookies»: vuelve a mostrar el aviso. */
  ask(from: HTMLElement) {
    asking = true;
    opener = from;
    emit();
  },
};

/** `undefined` en el servidor: el aviso no parpadea para quien ya respondió. */
export const useChoice = () => useSyncExternalStore(consent.subscribe, read, () => undefined);
export const useAsking = () => useSyncExternalStore(consent.subscribe, () => asking, () => false);

const off = (id: string, value: boolean) => ((window as unknown as Record<string, boolean>)[`ga-disable-${id}`] = value);

export function startAnalytics(id: string) {
  off(id, false);
  if (window.gtag) return;
  window.dataLayer = [];
  // gtag.js solo entiende el objeto «arguments», no una lista
  window.gtag = function () {
    // eslint-disable-next-line prefer-rest-params
    window.dataLayer!.push(arguments);
  };
  window.gtag("consent", "default", { ad_storage: "denied", ad_user_data: "denied", ad_personalization: "denied", analytics_storage: "granted" });
  window.gtag("js", new Date());
  window.gtag("config", id, { allow_google_signals: false, allow_ad_personalization_signals: false });
  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`;
  document.head.append(script);
}

/** Deja de medir y borra lo que Google guardó en este navegador. */
export function stopAnalytics(id: string) {
  off(id, true);
  const host = location.hostname.split(".");
  for (const name of document.cookie.split("; ").map((c) => c.split("=")[0])) {
    if (!/^_ga(_|$)/.test(name)) continue;
    for (let i = 0; i < host.length; i++) document.cookie = `${name}=; Max-Age=0; path=/; domain=.${host.slice(i).join(".")}`;
    document.cookie = `${name}=; Max-Age=0; path=/`;
  }
}

/** Una acción que importa al negocio. Nunca lleva lo que la persona escribió. */
export function track(event: string, params: Record<string, string | number> = {}) {
  window.gtag?.("event", event, params);
}

/** Abre WhatsApp en otra pestaña y lo cuenta como contacto. */
export function openWhatsApp(url: string, form: string) {
  track("generate_lead", { formulario: form });
  window.open(url, "_blank", "noopener,noreferrer");
}
