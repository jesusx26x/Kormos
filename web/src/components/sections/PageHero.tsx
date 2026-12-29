import { heroPics, type Brand } from "@/lib/brands";
import { BrandCta } from "../BrandCta";
import { Slideshow } from "../Slideshow";
import styles from "./Sections.module.css";

type PageHeroProps = {
  brand: Brand;
  eyebrow: string;
  title: string;
  lead?: string;
  titleLang?: "en";
  /** Enlace para seguir mirando; la acción principal es siempre la de la marca */
  more: { label: string; href: string };
};

/** Hero a pantalla completa con fotos protagonistas (patrón Minotti / Entre Dos). */
export function PageHero({ brand, eyebrow, title, titleLang, lead, more }: PageHeroProps) {
  return (
    <section className={styles.hero} aria-labelledby="hero-title" data-wa-hide={brand.cta.href ? undefined : ""}>
      <Slideshow slides={heroPics(brand)} sizes="100vw" eager controls label={`Fotos de ${brand.name}`} />
      <div className={styles.heroShade} aria-hidden="true" />
      <div className={`container ${styles.heroContent}`}>
        <p className={styles.heroEyebrow}>{eyebrow}</p>
        <h1 id="hero-title" lang={titleLang} className={`display ${styles.heroTitle}`}>
          {title}
        </h1>
        {lead ? <p className={styles.heroLead}>{lead}</p> : null}
        <div className={styles.heroActions}>
          <BrandCta brand={brand} className="btn btn--light" />
          <a className="btn btn--outline-light" href={more.href}>
            {more.label}
          </a>
        </div>
      </div>
    </section>
  );
}
