import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { isTestEnvironment } from "@/payload/environment";
import { cms } from "./payload";

export type LegalInfo = { responsible: string; address: string | null; email: string | null; analyticsId: string | null };

/** Quién responde por el sitio y si se miden las visitas (panel → Legal y medición). */
export async function getLegal(): Promise<LegalInfo> {
  "use cache";
  cacheLife("max");
  cacheTag("legal");

  const info = await (await cms()).findGlobal({ slug: "legal", depth: 0 });
  return {
    responsible: info.responsible?.trim() || "Grupo Arpad",
    address: info.address?.trim() || null,
    email: info.email?.trim() || null,
    // Las visitas al entorno de pruebas no son visitas
    analyticsId: isTestEnvironment() ? null : info.analyticsId || null,
  };
}
