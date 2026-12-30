"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import styles from "./nav.module.css";

export function HouseIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m3 11 9-7.5L21 11" />
      <path d="M5.5 9.5V20h13V9.5" />
      <path d="M10 20v-6h4v6" />
    </svg>
  );
}

/** «Inicio», arriba a la izquierda en todas las pantallas menos en el propio inicio. */
export function HomeButton() {
  if (usePathname() === "/admin") return null;
  return (
    <Link className={styles.homeButton} href="/admin" prefetch={false}>
      <HouseIcon />
      Inicio
    </Link>
  );
}
