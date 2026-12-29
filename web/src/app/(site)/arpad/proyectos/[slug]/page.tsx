import { describe, NOT_FOUND_META, pageMeta } from "@/lib/seo";
import type { Metadata } from "next";
import { ProjectPage } from "@/components/projects/ProjectPage";
import { getProject, getProjects } from "@/data/projects";
import { atLeastOne } from "@/data/payload";

// Los proyectos se prerenderizan: se permite que la navegación espere a la
// página completa (HTML en línea, sin contenido oculto tras un armazón).
// Los que se publiquen después desde el panel se generan en la primera visita.
export const instant = false;

export async function generateStaticParams() {
  return atLeastOne((await getProjects("arpad")).map((p) => ({ slug: p.slug })));
}

export async function generateMetadata({ params }: PageProps<"/arpad/proyectos/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const found = await getProject("arpad", slug);
  if (!found) return NOT_FOUND_META;
  const { project } = found;
  return pageMeta({
    title: `${project.title} · Arpad Studio`,
    description: describe(project.summary, `Proyecto de Arpad Studio${project.location ? ` en ${project.location}` : " en República Dominicana"}`, project.categories.join(", ")),
    path: `/arpad/proyectos/${project.slug}`,
    brand: "arpad",
    image: project.cover.og ?? undefined,
    type: "article",
  });
}

export default function ArpadProyecto({ params }: PageProps<"/arpad/proyectos/[slug]">) {
  return <ProjectPage brand="arpad" params={params} />;
}
