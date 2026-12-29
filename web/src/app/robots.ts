import type { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  return {
    // Las fotos del sitio salen de /api/fotos cuando no hay almacén de Vercel.
    // /baja y /confirmar no se nombran: ya piden no salir en los buscadores, y
    // para leer eso tienen que poder entrar
    rules: { userAgent: "*", allow: ["/", "/api/fotos/file/"], disallow: ["/admin", "/api"] },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
