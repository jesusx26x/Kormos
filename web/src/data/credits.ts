import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { cms } from "./payload";

/** Fotos con autor escrito en el panel, agrupadas por autor. */
export async function getPhotoCredits(): Promise<{ credit: string; subjects: string[] }[]> {
  "use cache";
  cacheLife("max");
  cacheTag("fotos");

  const { docs } = await (await cms()).find({ collection: "fotos", where: { credit: { exists: true } }, pagination: false, depth: 0, sort: "credit", select: { credit: true, alt: true } });
  const byAuthor = new Map<string, string[]>();
  for (const { credit, alt } of docs) {
    const name = credit?.trim();
    if (name) byAuthor.set(name, [...(byAuthor.get(name) ?? []), ...(alt ? [alt.replace(/\.$/, "")] : [])]);
  }
  return [...byAuthor].map(([credit, subjects]) => ({ credit, subjects: [...new Set(subjects)] }));
}
