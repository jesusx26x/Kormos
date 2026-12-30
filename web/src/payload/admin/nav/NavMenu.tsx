"use client";

import { useNav } from "@payloadcms/ui";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { BRAND_COLORS, BRAND_NAMES, GroupMark, Monogram, type AdminBrand } from "../Brand";
import { BRANDS, COOKIE, financeMenu, isCurrent, isGroup, placeOf, RECORD_EXPENSE, SETTINGS, switchTo, WEB_ACTION, webHome, webMenu, type Company, type Entry, type Item } from "./menu";
import { HouseIcon } from "./HomeButton";
import styles from "./nav.module.css";

type Props = { companies: Company[]; remembered: AdminBrand | null; can: { site: boolean; finance: boolean; record: boolean; settings: boolean }; name: string };

const SHORT: Record<AdminBrand, string> = { kormos: "Kormós", arpad: "Arpad", aracena: "Aracena" };

// Payload vuelve a montar el menú en cada pantalla: la última empresa vive fuera de él
let lastBrand: AdminBrand | null | undefined;

export function NavMenu({ companies, remembered, can, name }: Props) {
  const pathname = usePathname();
  const query = useSearchParams();
  const { navOpen, setNavOpen } = useNav();
  const menuId = useId();
  const closeButton = useRef<HTMLButtonElement>(null);
  const [initial] = useState(() => (lastBrand === undefined ? remembered : lastBrand));
  const place = placeOf(pathname, query, companies, initial);
  const { area, brand } = place;
  const atHome = pathname === "/admin";

  // Solo se recuerda donde se trabaja en una: el inicio, los ajustes o la cuenta no la cambian
  useEffect(() => {
    if (!area) return;
    lastBrand = brand;
    document.cookie = `${COOKIE}=${brand ?? ""}; path=/; max-age=${60 * 60 * 24 * 30}; samesite=lax`;
  }, [area, brand]);
  useEffect(() => {
    if (!navOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setNavOpen(false);
    window.addEventListener("keydown", onKey);
    // Abierto por encima, el teclado entra al menú y al cerrarlo vuelve al botón que lo abrió.
    // En pantallas anchas la ✕ no se ve y enfocarla no hace nada
    const opener = document.activeElement as HTMLElement | null;
    closeButton.current?.focus();
    return () => {
      window.removeEventListener("keydown", onKey);
      if (opener?.isConnected) requestAnimationFrame(() => opener.focus());
    };
  }, [navOpen, setNavOpen]);

  const company = companies.find((c) => c.brand === brand) ?? null;
  const menu: Entry[] = area === "finanzas" && can.finance ? financeMenu(company?.id ?? null) : area === "web" && brand && can.site ? webMenu(brand) : [];
  const action = area === "web" && brand && can.site ? WEB_ACTION[brand] : can.record ? RECORD_EXPENSE : null;
  const close = () => setNavOpen(false);
  // Quien solo registra gastos no tiene empresas que escoger
  const chooses = can.site || can.finance;
  const target = (b: AdminBrand) => {
    const c = companies.find((x) => x.brand === b) ?? null;
    if (area === "finanzas" || !can.site) return switchTo({ area: "finanzas", brand: b }, pathname, c);
    return webHome(b);
  };

  const link = (item: Item) => (
    <Link key={item.label} className={styles.link} href={item.href} prefetch={false} aria-current={isCurrent(item, pathname) ? "page" : undefined}>
      {item.label}
    </Link>
  );
  const group = (label: string, items: Item[]) => (
    // El mismo «name» hace que al abrir uno se cierre el otro. Next deja escondidas las
    // pantallas anteriores, con su menú: cada una necesita el suyo
    <details key={`${label}-${area}-${pathname}`} className={styles.group} name={menuId} open={items.some((i) => isCurrent(i, pathname))}>
      <summary>{label}</summary>
      <div>{items.map(link)}</div>
    </details>
  );

  return (
    <>
      <button type="button" className={styles.backdrop} data-open={navOpen || undefined} tabIndex={-1} aria-hidden="true" onClick={close} />
      <aside
        className={styles.side}
        data-open={navOpen || undefined}
        style={{ ["--side" as string]: brand ? BRAND_COLORS[brand] : undefined }}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("a")) close();
        }}
      >
        <div className={styles.top}>
          <Link className={styles.home} href="/admin" prefetch={false} aria-current={atHome ? "page" : undefined}>
            <HouseIcon />
            Inicio
            <GroupMark />
          </Link>
          <button ref={closeButton} type="button" className={styles.close} onClick={close} aria-label="Cerrar el menú">
            ✕
          </button>
        </div>

        {chooses ? (
          <nav className={styles.brands} aria-label="Empresa">
            {BRANDS.map((b) => (
              <Link key={b} href={target(b)} prefetch={false} aria-current={brand === b ? "true" : undefined} aria-label={BRAND_NAMES[b]}>
                <Monogram brand={b} size={26} color="currentColor" />
                {SHORT[b]}
              </Link>
            ))}
          </nav>
        ) : null}

        {brand && can.site && can.finance && company ? (
          <nav className={styles.areas} aria-label="Parte">
            <Link href={webHome(brand)} prefetch={false} aria-current={area === "web" ? "true" : undefined}>
              Página web
            </Link>
            <Link href={`/admin/finanzas?empresa=${company.id}`} prefetch={false} aria-current={area === "finanzas" ? "true" : undefined}>
              Finanzas
            </Link>
          </nav>
        ) : null}

        <nav className={styles.menu} aria-label={area === "finanzas" ? "Finanzas" : area === "web" ? "Página web" : "Menú"}>
          {area === "finanzas" && !brand && can.finance ? <p className={styles.title}>Finanzas de las tres</p> : null}
          {action ? (
            <Link className={styles.action} href={action.href} prefetch={false}>
              <span aria-hidden="true">+</span> {action.label}
            </Link>
          ) : null}
          {menu.map((e) => (isGroup(e) ? group(e.label, e.items) : link(e)))}
          {menu.length === 0 && chooses ? <p className={styles.hint}>Escoge una empresa para ver sus funciones.</p> : null}
          {can.finance && (brand || area !== "finanzas") ? (
            <Link className={styles.quiet} href="/admin/finanzas" prefetch={false}>
              Finanzas de las tres
            </Link>
          ) : null}
        </nav>

        <div className={styles.bottom}>
          {can.settings ? group(SETTINGS.label, SETTINGS.items) : null}
          <a className={styles.link} href="/" target="_blank" rel="noopener noreferrer">
            Ver el sitio ↗
          </a>
          <div className={styles.person}>
            <Link className={styles.link} href="/admin/account" prefetch={false} title={name} aria-current={pathname === "/admin/account" ? "page" : undefined}>
              <span>{name}</span>
              <small>Tu cuenta</small>
            </Link>
            <Link className={styles.quiet} href="/admin/logout" prefetch={false}>
              Salir
            </Link>
          </div>
        </div>
      </aside>
    </>
  );
}
