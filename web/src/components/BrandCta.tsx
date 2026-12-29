import Link from "next/link";
import type { Brand } from "@/lib/brands";
import { whatsappUrl } from "@/lib/whatsapp";
import { IconArrow, IconWhatsApp } from "./Icons";

/** El botón principal de la marca: mismo texto y mismo destino en toda la web. */
export function BrandCta({ brand, className = "btn", onClick }: { brand: Brand; className?: string; onClick?: () => void }) {
  const { label } = brand.cta;
  return brand.cta.href ? (
    <Link className={className} href={brand.cta.href} onClick={onClick}>
      {label} <IconArrow size={16} />
    </Link>
  ) : (
    <a className={className} href={whatsappUrl(brand.slug)} target="_blank" rel="noopener noreferrer" onClick={onClick}>
      <IconWhatsApp size={16} /> {label}
    </a>
  );
}
