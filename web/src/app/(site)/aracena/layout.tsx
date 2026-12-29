import type { Metadata } from "next";
import { BrandShell } from "@/components/BrandShell";
import { JsonLd } from "@/components/JsonLd";
import { getBrand } from "@/data/studio";
import { brandJsonLd } from "@/lib/seo";
import { marcellus } from "./font";

export const metadata: Metadata = {
  title: "Aracena Studio · Rendering Projects",
  description: "Estudio de visualización arquitectónica: renders hiperrealistas de interiores y exteriores, recorridos virtuales y material para ventas.",
};

export default async function AracenaLayout({ children }: LayoutProps<"/aracena">) {
  return (
    <div className={marcellus.variable}>
      <BrandShell slug="aracena">
        <JsonLd data={brandJsonLd(await getBrand("aracena"))} />
        {children}
      </BrandShell>
    </div>
  );
}
