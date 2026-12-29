"use client";

import { useState } from "react";
import { openWhatsApp } from "@/lib/analytics";
import { waBlock, whatsappUrl } from "@/lib/whatsapp";
import { Consent, CONSENT_MESSAGES, FieldError } from "./forms/Consent";
import { SentNotice } from "./forms/SentNotice";
import { useFormCheck } from "./forms/useFormCheck";
import { IconWhatsApp } from "./Icons";
import styles from "./BriefForm.module.css";

const TIPOS = ["Residencial", "Comercial", "Hotelero / turístico", "Desarrollo inmobiliario", "Otro"];
const PLAZOS = ["Sin prisa", "En 2 a 4 semanas", "Lo antes posible"];
const MESSAGES = { ...CONSENT_MESSAGES, paquete: "Elige un paquete (o «Aún no lo sé»)." };

/**
 * Arma la solicitud de render y la envía por WhatsApp (sin servidor).
 * Pide lo que Aracena necesita para cotizar: tipo, escala y plazo
 * ("no manejamos presupuestos genéricos").
 */
export function BriefForm({ packages }: { packages: string[] }) {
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
      "aracena",
      waBlock("Solicitud de render", [
        ["Paquete", get("paquete")],
        ["Tipo de proyecto", get("tipo")],
        ["Escala", get("escala")],
        ["Plazo", get("plazo")],
        ["Detalle", get("detalle")],
      ]),
      waBlock("Mis datos", [
        ["Nombre", get("nombre")],
        ["Empresa o estudio", get("empresa")],
      ]),
    );
    openWhatsApp(url, "solicitud_render");
    setSent(url);
  }

  const paquete = form.field("paquete");
  const tipo = form.field("tipo");
  const escala = form.field("escala");
  const detalle = form.field("detalle");
  const nombre = form.field("nombre");
  const empresa = form.field("empresa");
  return (
    <form className={styles.form} onSubmit={onSubmit} onChange={onChange} noValidate>
      <p className={`${styles.note} ${styles.wide}`}>Los campos con * son obligatorios.</p>
      <div className={styles.field}>
        <label htmlFor={paquete.id}>Paquete *</label>
        <select {...paquete} defaultValue="" required>
          <option value="" disabled>
            Elige un paquete
          </option>
          {packages.map((p) => (
            <option key={p}>{p}</option>
          ))}
          <option>Aún no lo sé</option>
        </select>
        <FieldError form={form} name="paquete" />
      </div>

      <div className={styles.field}>
        <label htmlFor={tipo.id}>Tipo de proyecto</label>
        <select {...tipo} defaultValue={TIPOS[0]}>
          {TIPOS.map((t) => (
            <option key={t}>{t}</option>
          ))}
        </select>
      </div>

      <div className={styles.field}>
        <label htmlFor={escala.id}>Escala</label>
        <input {...escala} type="text" maxLength={120} placeholder="Ej.: 3 ambientes, una fachada, 250 m²" autoComplete="off" />
      </div>

      <fieldset className={styles.field}>
        <legend>Plazo</legend>
        <div className={styles.options}>
          {PLAZOS.map((p, i) => (
            <label key={p} className={styles.option}>
              <input type="radio" name="plazo" value={p} defaultChecked={i === 0} />
              <span>{p}</span>
            </label>
          ))}
        </div>
      </fieldset>

      <div className={`${styles.field} ${styles.wide}`}>
        <label htmlFor={detalle.id}>Cuéntanos del proyecto</label>
        <textarea {...detalle} rows={3} maxLength={700} placeholder="Qué quieres comunicar, estilo, referencias…" />
      </div>

      <div className={styles.field}>
        <label htmlFor={nombre.id}>Nombre</label>
        <input {...nombre} type="text" maxLength={80} autoComplete="name" />
      </div>

      <div className={styles.field}>
        <label htmlFor={empresa.id}>Empresa o estudio</label>
        <input {...empresa} type="text" maxLength={80} autoComplete="organization" />
      </div>

      <div className={`${styles.wide} ${styles.actions}`} data-wa-hide>
        <Consent form={form} />
        <button type="submit" className="btn">
          <IconWhatsApp size={16} /> Enviar solicitud por WhatsApp
        </button>
        <SentNotice url={sent} />
        <p className={styles.note}>Se abrirá WhatsApp con tu solicitud ya escrita. Puedes adjuntar planos o referencias en el chat.</p>
      </div>
    </form>
  );
}
