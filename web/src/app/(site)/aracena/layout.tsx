import type { Metadata } from "next";
import { preload } from "react-dom";
import { BrandShell } from "@/components/BrandShell";
import { JsonLd } from "@/components/JsonLd";
import { getBrand } from "@/data/studio";
import { brandJsonLd } from "@/lib/seo";
import marcellus from "../../fuentes/marcellus.woff2";

export const metadata: Metadata = {
  title: "Aracena Studio · Rendering Projects",
  description: "Estudio de visualización arquitectónica: renders hiperrealistas de interiores y exteriores, recorridos virtuales y material para ventas.",
};

export default async function AracenaLayout({ children }: LayoutProps<"/aracena">) {
  // La letra de los titulares: si llega tarde, el texto grande cambia de tamaño a la vista
  preload(marcellus, { as: "font", type: "font/woff2", crossOrigin: "anonymous" });
  return (
    <BrandShell slug="aracena">
      <JsonLd data={brandJsonLd(await getBrand("aracena"))} />
      {children}
    </BrandShell>
  );
}
