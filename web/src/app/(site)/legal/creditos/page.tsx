import type { Metadata } from "next";
import Link from "next/link";
import { getPhotoCredits } from "@/data/credits";
import { getLegal } from "@/data/legal";
import { getProjects } from "@/data/projects";
import { BRANDS } from "@/lib/brands";
import { LEGAL } from "@/lib/legal";
import { pageMeta } from "@/lib/seo";
import { Contact, LegalPage } from "../LegalPage";

export const metadata: Metadata = pageMeta({
  title: "Créditos de las imágenes · Grupo Arpad",
  description: "Autores del diseño, los renders y las fotos que aparecen en el sitio de Arpad Studio, Kormós y Aracena Studio, y cómo pedir una corrección.",
  path: LEGAL.creditos.path,
});

export default async function Creditos() {
  const [info, arpad, aracena, photos] = await Promise.all([getLegal(), getProjects("arpad"), getProjects("aracena"), getPhotoCredits()]);
  return (
    <LegalPage title="Créditos de las imágenes">
      <p>Cada proyecto lleva el nombre de quien lo diseñó, lo visualizó o lo ejecutó. Aquí están todos juntos.</p>
      {[...arpad, ...aracena].length ? (
        <>
          <h2>Proyectos</h2>
          <ul>
            {[...arpad, ...aracena].map((p) => (
              <li key={`${p.brand}/${p.slug}`}>
                <Link href={`/${p.brand}/proyectos/${p.slug}`}>{p.title}</Link>: {p.credits.map((c) => `${c.role.toLowerCase()}, ${c.name}`).join("; ") || BRANDS[p.brand].name}.
              </li>
            ))}
          </ul>
        </>
      ) : null}
      {photos.length ? (
        <>
          <h2>Fotos</h2>
          <ul>
            {photos.map(({ credit, subjects }) => (
              <li key={credit}>
                {credit}: {subjects.join("; ")}.
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <h2>Tipografías</h2>
      <p>Jost, Cormorant Garamond, Marcellus y Montserrat, con licencia libre SIL Open Font License.</p>
      <h2>¿Falta tu nombre?</h2>
      <p>
        Si eres autor de una imagen que aparece aquí sin tu crédito, o no quieres que la mostremos, escríbenos <Contact info={info} /> con el enlace de la página. La corregimos o la retiramos.
      </p>
    </LegalPage>
  );
}
