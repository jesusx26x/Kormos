"use client";

import { useState } from "react";
import { openWhatsApp } from "@/lib/analytics";
import { waBlock, whatsappUrl } from "@/lib/whatsapp";
import { Consent, CONSENT_MESSAGES, FieldError } from "../forms/Consent";
import { SentNotice } from "../forms/SentNotice";
import { useFormCheck } from "../forms/useFormCheck";
import { IconWhatsApp } from "../Icons";
import styles from "../BriefForm.module.css";

// Lo que Kormós fabrica a medida (catálogo, pág. 19)
const PIEZAS = ["Mueble de TV", "Mesa de comedor", "Sillas", "Mobiliario de baño", "Cocina modular", "Mueble de bar", "Coffee bar", "Mesa de noche o auxiliar", "Otra pieza"];
const MADERAS = ["Aún no lo sé", "Nogal", "Roble", "Roble brasileño", "Teka", "Caoba", "Cedro", "Pino tratado", "Congona", "MDF Jequitibá", "MDF laminado", "Melamina", "MDF hidrófugo"];

const MEDIDAS = [
  ["alto", "Alto"],
  ["ancho", "Ancho"],
  ["fondo", "Fondo"],
] as const;
const SOLO_CM = "Escribe solo el número en centímetros, por ejemplo 180.";
const MESSAGES = { ...CONSENT_MESSAGES, pieza: "Cuéntanos qué tipo de pieza necesitas.", alto: SOLO_CM, ancho: SOLO_CM, fondo: SOLO_CM };

/** Brief de Atelier: arma la descripción de la pieza y la envía por WhatsApp. */
export function AtelierForm() {
  const form = useFormCheck(MESSAGES);
  const [sent, setSent] = useState<string | null>(null);

  function onChange(e: React.FormEvent<HTMLFormElement>) {
    form.clear(e);
    // El mensaje preparado ya no dice lo mismo que el formulario
    setSent(null);
  }

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!form.check(e.currentTarget)) return;
    const data = new FormData(e.currentTarget);
    const get = (k: string) => String(data.get(k) ?? "").trim();
    const url = whatsappUrl(
      "kormos",
      waBlock("Pieza a medida (Atelier)", [
        ["Pieza", get("pieza")],
        ["Medidas aproximadas", MEDIDAS.filter(([k]) => get(k)).map(([k]) => `${k} ${get(k)} cm`).join(", ")],
        ["Madera", get("madera")],
        ["Acabado o color", get("acabado")],
        ["Espacio", get("espacio")],
        ["Presupuesto aproximado", get("presupuesto")],
      ]),
      waBlock("Mis datos", [["Nombre", get("nombre")]]),
    );
    openWhatsApp(url, "pieza_a_medida");
    setSent(url);
  }

  const pieza = form.field("pieza");
  const madera = form.field("madera");
  const acabado = form.field("acabado");
  const presupuesto = form.field("presupuesto");
  const espacio = form.field("espacio");
  const nombre = form.field("nombre");
  // Las tres medidas comparten mensaje: se muestra una vez
  const badSize = MEDIDAS.find(([k]) => form.errors[k])?.[0];
  return (
    <form className={styles.form} onSubmit={onSubmit} onChange={onChange} noValidate>
      <p className={`${styles.note} ${styles.wide}`}>Los campos con * son obligatorios.</p>
      <div className={styles.field}>
        <label htmlFor={pieza.id}>¿Qué pieza imaginas? *</label>
        <select {...pieza} defaultValue="" required>
          <option value="" disabled>
            Elige un tipo de pieza
          </option>
          {PIEZAS.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
        <FieldError form={form} name="pieza" />
      </div>

      <div className={styles.field}>
        <label htmlFor={madera.id}>Madera</label>
        <select {...madera} defaultValue={MADERAS[0]}>
          {MADERAS.map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </div>

      <fieldset className={`${styles.field} ${styles.wide}`}>
        <legend>Medidas aproximadas (cm)</legend>
        <div className={styles.dims}>
          {MEDIDAS.map(([name, label]) => (
            <label key={name} className={styles.dim}>
              <span>{label}</span>
              <input {...form.field(name)} aria-describedby={form.errors[name] ? `${form.id}-${badSize}-error` : undefined} type="text" inputMode="decimal" pattern="\s*\d{1,4}([.,]\d{1,2})?\s*" maxLength={8} autoComplete="off" placeholder="—" />
            </label>
          ))}
          {badSize ? (
            <div className={styles.dimError}>
              <FieldError form={form} name={badSize} />
            </div>
          ) : null}
        </div>
      </fieldset>

      <div className={styles.field}>
        <label htmlFor={acabado.id}>Acabado o color</label>
        <input {...acabado} type="text" maxLength={120} placeholder="Ej.: nogal natural, laca verde olivo" />
      </div>

      <div className={styles.field}>
        <label htmlFor={presupuesto.id}>Presupuesto aproximado (opcional)</label>
        <input {...presupuesto} type="text" maxLength={60} placeholder="RD$ o US$" />
      </div>

      <div className={`${styles.field} ${styles.wide}`}>
        <label htmlFor={espacio.id}>Cuéntanos del espacio</label>
        <textarea {...espacio} rows={3} maxLength={700} placeholder="Dónde irá la pieza, estilo del espacio, referencias…" />
      </div>

      <div className={styles.field}>
        <label htmlFor={nombre.id}>Nombre</label>
        <input {...nombre} type="text" maxLength={80} autoComplete="name" />
      </div>

      <div className={`${styles.wide} ${styles.actions}`} data-wa-hide>
        <Consent form={form} />
        <button type="submit" className="btn">
          <IconWhatsApp size={16} /> Enviar mi idea por WhatsApp
        </button>
        <SentNotice url={sent} />
        <p className={styles.note}>Puedes adjuntar fotos del espacio o referencias directamente en el chat.</p>
      </div>
    </form>
  );
}
