import Link from "next/link";
import { CookieSettings } from "@/components/CookieSettings";
import { getLegal } from "@/data/legal";
import { BRAND_ORDER, BRANDS } from "@/lib/brands";
import { LEGAL } from "@/lib/legal";
import styles from "./legal.module.css";

export default async function LegalLayout({ children }: LayoutProps<"/legal">) {
  const { analyticsId } = await getLegal();
  return (
    <div className={styles.page}>
      <header className={styles.top}>
        <Link href="/" className="link-arrow">
          Portada
        </Link>
        <nav aria-label="Marcas">
          <ul className={styles.links}>
            {BRAND_ORDER.map((slug) => (
              <li key={slug}>
                <Link href={`/${slug}`}>{BRANDS[slug].name}</Link>
              </li>
            ))}
          </ul>
        </nav>
      </header>
      <main id="contenido" className={styles.main}>
        {children}
      </main>
      <footer className={styles.bottom}>
        <nav aria-label="Páginas legales">
          <ul className={styles.links}>
            {Object.values(LEGAL).map(({ path, label }) => (
              <li key={path}>
                <Link href={path}>{label}</Link>
              </li>
            ))}
            {analyticsId ? (
              <li>
                <CookieSettings />
              </li>
            ) : null}
          </ul>
        </nav>
      </footer>
    </div>
  );
}
