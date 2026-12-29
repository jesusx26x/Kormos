import { WHATSAPP_DISPLAY } from "@/lib/brands";
import type { LegalInfo } from "@/data/legal";
import { LEGAL_UPDATED } from "@/lib/legal";
import { whatsappUrl } from "@/lib/whatsapp";
import styles from "./legal.module.css";

export function LegalPage({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <article>
      <h1 className={styles.title}>{title}</h1>
      <p className={styles.updated}>Última actualización: {LEGAL_UPDATED}</p>
      <div className={styles.body}>{children}</div>
    </article>
  );
}

/** Una tabla con encabezados de fila; en el teléfono se lee como fichas. */
export function Table({ heads, rows }: { heads: string[]; rows: string[][] }) {
  return (
    <div className={styles.tableWrap}>
      <table>
        <thead>
          <tr>
            {heads.map((h) => (
              <th key={h} scope="col">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([name, ...cells]) => (
            <tr key={name}>
              <th scope="row">{name}</th>
              {cells.map((cell, i) => (
                <td key={heads[i + 1]}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Cómo escribirnos: el correo del panel, si está, y siempre el WhatsApp. */
export function Contact({ info }: { info: LegalInfo }) {
  return (
    <>
      {info.email ? (
        <>
          al correo <a href={`mailto:${info.email}`}>{info.email}</a> o{" "}
        </>
      ) : null}
      por{" "}
      <a href={whatsappUrl(null)} target="_blank" rel="noopener noreferrer">
        WhatsApp al {WHATSAPP_DISPLAY}
      </a>
    </>
  );
}
