"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { consent, startAnalytics, stopAnalytics, track, useAsking, useChoice } from "@/lib/analytics";
import { LEGAL } from "@/lib/legal";
import styles from "./Analytics.module.css";

/** Sus direcciones llevan la clave personal de cada suscriptor: nunca se miden. */
const NEVER = ["/confirmar", "/baja"];

/** Aviso de cookies y medición. Sin identificador de Google en el panel, no existe. */
export function Analytics({ id }: { id: string }) {
  const pathname = usePathname();
  const choice = useChoice();
  const asking = useAsking();
  const banner = useRef<HTMLElement>(null);
  const excluded = NEVER.includes(pathname);

  useEffect(() => {
    if (excluded) return;
    if (choice === "si") startAnalytics(id);
    if (choice === "no") stopAnalytics(id);
  }, [id, choice, excluded]);

  useEffect(() => {
    if (asking) banner.current?.focus();
  }, [asking]);

  // Los botones de WhatsApp son el contacto del sitio: se cuenta cuál página los provoca
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.target instanceof Element && e.target.closest('a[href^="https://wa.me/"]')) track("generate_lead", { formulario: "boton_whatsapp" });
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  if (excluded || choice === undefined || (choice !== null && !asking)) return null;
  return (
    <section ref={banner} tabIndex={-1} data-cookie-notice className={styles.banner} aria-label="Aviso de cookies">
      <p>
        ¿Nos dejas medir las visitas con cookies de Google Analytics?{" "}
        <Link href={LEGAL.cookies.path}>Política de cookies</Link>
      </p>
      {/* Mismo tamaño y mismo peso: rechazar es tan fácil como aceptar */}
      <div className={styles.actions}>
        <button type="button" onClick={() => consent.choose("no")}>
          Rechazar
        </button>
        <button type="button" onClick={() => consent.choose("si")}>
          Aceptar
        </button>
      </div>
    </section>
  );
}
