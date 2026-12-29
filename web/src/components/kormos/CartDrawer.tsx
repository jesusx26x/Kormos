"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { cart, cartDrawer, useCart, useCartDrawer } from "@/lib/cart";
import { openWhatsApp } from "@/lib/analytics";
import { ORDER_TERMS_PATH } from "@/lib/legal";
import { NOTE_MAX_LENGTH, quoteMessage } from "@/lib/quote";
import { SITE_URL } from "@/lib/seo";
import { whatsappUrl } from "@/lib/whatsapp";
import { Consent, CONSENT_MESSAGES } from "../forms/Consent";
import { SentNotice } from "../forms/SentNotice";
import { useFormCheck } from "../forms/useFormCheck";
import { IconClose, IconMinus, IconPlus, IconWhatsApp } from "../Icons";
import type { CartProductInfo } from "./catalogData";
import styles from "./Kormos.module.css";

/**
 * Cajón lateral "Mi selección" sobre <dialog> nativo (foco atrapado, Escape
 * cierra, el foco vuelve al botón que lo abrió). Entra desde la derecha con
 * transform y sale un poco más rápido de lo que entra.
 */
export function CartDrawer({ products }: { products: CartProductInfo[] }) {
  const open = useCartDrawer();
  const items = useCart();
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<Element | null>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const [closing, setClosing] = useState(false);
  const [sent, setSent] = useState<{ url: string; items: typeof items } | null>(null);
  const form = useFormCheck(CONSENT_MESSAGES);
  const id = useId();
  const bySlug = useMemo(() => new Map(products.map((p) => [p.slug, p])), [products]);

  const lines = items
    .map((i) => {
      const p = bySlug.get(i.slug);
      if (!p) return null;
      const variant = p.variants.find((v) => v.id === i.variantId);
      return { ...i, p, variant };
    })
    .filter((l): l is NonNullable<typeof l> => l !== null);
  const count = lines.reduce((n, l) => n + l.qty, 0);

  // Una pieza que se ocultó después de agregarla seguiría contando en el botón
  // de la cabecera sin poder quitarse: se descarta
  useEffect(() => {
    for (const i of items) if (!bySlug.has(i.slug)) cart.remove(i.slug, i.variantId);
  }, [items, bySlug]);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    if (open && !el.open) {
      opener.current = document.activeElement;
      setClosing(false);
      el.showModal();
    } else if (!open && el.open) {
      // Animación de salida y luego se cierra de verdad
      setClosing(true);
      const t = window.setTimeout(() => {
        el.close();
        setClosing(false);
      }, 260);
      return () => window.clearTimeout(t);
    }
  }, [open]);

  useEffect(() => {
    const el = dialog.current;
    if (!el) return;
    const onCancel = (e: Event) => {
      e.preventDefault();
      cartDrawer.set(false);
    };
    const onClose = () => {
      cartDrawer.set(false);
      if (opener.current instanceof HTMLElement) opener.current.focus();
    };
    el.addEventListener("cancel", onCancel);
    el.addEventListener("close", onClose);
    return () => {
      el.removeEventListener("cancel", onCancel);
      el.removeEventListener("close", onClose);
    };
  }, []);

  const quoteOf = (data?: FormData) => {
    const get = (k: string) => String(data?.get(k) ?? "").trim();
    return quoteMessage(
      lines.map((l) => ({ slug: l.slug, code: l.p.code, name: l.p.name, dims: l.p.dims, variantLabel: l.p.variantLabel, variant: l.variant?.name, qty: l.qty })),
      { name: get("nombre"), note: get("nota") },
      SITE_URL,
    );
  };

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!form.check(e.currentTarget)) return;
    const url = whatsappUrl("kormos", ...quoteOf(new FormData(e.currentTarget)).paragraphs);
    openWhatsApp(url, "mi_seleccion");
    setSent({ url, items });
  }

  function remove(slug: string, variantId?: string) {
    cart.remove(slug, variantId);
    // La fila desaparece con su botón: sin esto, el foco se pierde
    title.current?.focus();
  }

  const { missing } = quoteOf();

  return (
    <dialog
      ref={dialog}
      className={styles.drawer}
      data-closing={closing || undefined}
      aria-labelledby={`${id}-title`}
      onClick={(e) => {
        if (e.target === e.currentTarget) cartDrawer.set(false);
      }}
    >
      <div className={styles.drawerPanel}>
        <header className={styles.drawerHead}>
          <h2 ref={title} tabIndex={-1} id={`${id}-title`} className={styles.drawerTitle}>
            Mi selección {count ? <span>({count})</span> : null}
          </h2>
          <button type="button" className={styles.iconButton} onClick={() => cartDrawer.set(false)} aria-label="Cerrar mi selección">
            <IconClose size={22} />
          </button>
        </header>

        {lines.length === 0 ? (
          <div className={styles.drawerEmpty}>
            <p>Aún no has agregado piezas.</p>
            <p className={styles.muted}>Explora la Colección Origen y arma tu selección para cotizarla por WhatsApp.</p>
            <Link href="/kormos/catalogo" className="btn" onClick={() => cartDrawer.set(false)}>
              Ver el catálogo
            </Link>
          </div>
        ) : (
          <>
            <ul className={styles.lines}>
              {lines.map((l) => (
                <li key={`${l.slug}-${l.variantId ?? ""}`} className={styles.line}>
                  <Link href={`/kormos/catalogo/${l.slug}`} className={styles.lineMedia} onClick={() => cartDrawer.set(false)} tabIndex={-1} aria-hidden="true">
                    <Image src={l.p.image.src} alt="" fill sizes="88px" className={l.p.image.cutout ? styles.contain : styles.cover} />
                  </Link>
                  <div className={styles.lineBody}>
                    <Link href={`/kormos/catalogo/${l.slug}`} className={styles.lineName} onClick={() => cartDrawer.set(false)}>
                      {l.p.name}
                    </Link>
                    <p className={styles.lineMeta}>
                      {l.variant ? `${l.p.variantLabel}: ${l.variant.name} · ` : ""}
                      {l.p.code}
                    </p>
                    <p className={styles.linePrice}>{l.p.price}</p>
                    <div className={styles.lineActions}>
                      <div className={styles.stepper} role="group" aria-label={`Cantidad de ${l.p.name}`}>
                        <button type="button" onClick={() => (l.qty > 1 ? cart.setQty(l.slug, l.variantId, l.qty - 1) : remove(l.slug, l.variantId))} aria-label="Quitar una">
                          <IconMinus size={16} />
                        </button>
                        <output aria-live="polite">{l.qty}</output>
                        <button type="button" onClick={() => cart.setQty(l.slug, l.variantId, l.qty + 1)} aria-label="Agregar una">
                          <IconPlus size={16} />
                        </button>
                      </div>
                      <button type="button" className={styles.remove} onClick={() => remove(l.slug, l.variantId)} aria-label={`Quitar ${l.p.name}`}>
                        Quitar
                      </button>
                    </div>
                  </div>
                </li>
              ))}
            </ul>

            <form
              className={styles.drawerFoot}
              onSubmit={onSubmit}
              onChange={(e) => {
                form.clear(e);
                setSent(null);
              }}
              noValidate
            >
              {/* Plegado: en pantallas bajas deja espacio a la lista */}
              <details className={styles.extras}>
                <summary>Agregar nombre o nota (opcional)</summary>
                <div className={styles.drawerFields}>
                  <label>
                    <span>Tu nombre</span>
                    <input name="nombre" type="text" maxLength={80} autoComplete="name" />
                  </label>
                  <label>
                    <span>Nota</span>
                    <textarea name="nota" rows={2} maxLength={NOTE_MAX_LENGTH} placeholder="Medidas, acabados, fecha deseada…" />
                  </label>
                </div>
              </details>
              {missing ? (
                <p className={styles.muted} role="status">
                  Son muchas piezas para un solo mensaje: {missing === 1 ? "la última no cabe" : `las últimas ${missing} no caben`}. Envíanoslas después en el mismo chat.
                </p>
              ) : null}
              <Consent form={form} terms={{ label: "condiciones de las cotizaciones", href: ORDER_TERMS_PATH }} />
              <button type="submit" className="btn">
                <IconWhatsApp size={16} /> Solicitar cotización
              </button>
              {/* Si la selección cambió, ese mensaje ya no vale */}
              <SentNotice url={sent?.items === items ? sent.url : null} />
              <p className={styles.muted}>Se abrirá WhatsApp con tu selección ya escrita. Sin pagos en línea: te respondemos con la cotización.</p>
            </form>
          </>
        )}
      </div>
    </dialog>
  );
}
