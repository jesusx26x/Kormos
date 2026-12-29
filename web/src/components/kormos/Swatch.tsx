import Image from "next/image";
import styles from "./Swatch.module.css";

/**
 * Muestra redonda de una tela, una madera o un color. La textura pasa por el
 * optimizador: como fondo CSS se descargaba entera para verse a 14 píxeles.
 */
export function Swatch({ src, hex, size, className = "" }: { src?: string; hex?: string; size: number; className?: string }) {
  return (
    <span className={`${styles.swatch} ${className}`} style={{ width: size, height: size, background: src ? undefined : hex }} aria-hidden="true">
      {src ? <Image src={src} alt="" width={size} height={size} /> : null}
    </span>
  );
}
