// Fotos, archivos y documentos: de los almacenes de Vercel a la copia
import { get, list } from "@vercel/blob";
import { OVERHEAD, type cipherFor } from "./cifrado.mjs";
import type { Destination, StoredFile } from "./destino.mjs";

export type SourceFile = { pathname: string; size: number; uploadedAt: Date };
export type Source = { folder: "publico" | "privado"; files(): AsyncIterable<SourceFile>; read(pathname: string): Promise<Buffer> };

export function vercelStore(folder: Source["folder"], token: string): Source {
  const access = folder === "privado" ? "private" : "public";
  return {
    folder,
    async *files() {
      let cursor: string | undefined;
      do {
        const page = await list({ token, cursor, limit: 1000 });
        yield* page.blobs;
        cursor = page.hasMore ? page.cursor : undefined;
      } while (cursor);
    },
    async read(pathname) {
      const file = await get(pathname, { access, token, useCache: false });
      if (!file || file.statusCode !== 200) throw new Error("Un archivo no se pudo leer del almacén.");
      return Buffer.from(await new Response(file.stream).arrayBuffer());
    },
  };
}

/** Copia solo lo nuevo. Lo que se borre del sitio se queda en la copia. */
export async function copyFiles(sources: Source[], store: Destination, cipher: ReturnType<typeof cipherFor>) {
  const saved = new Map<string, StoredFile>((await store.list("archivos/")).map((f) => [f.key, f]));
  let copied = 0;
  for (const source of sources) {
    for await (const file of source.files()) {
      const key = `archivos/${source.folder}/${file.pathname}`;
      const previous = saved.get(key);
      if (previous && previous.size === file.size + OVERHEAD && previous.modified >= file.uploadedAt) continue;
      const body = await source.read(file.pathname);
      if (body.length !== file.size) throw new Error("Un archivo llegó incompleto.");
      await store.put(key, cipher.encrypt(body));
      saved.set(key, { key, size: body.length + OVERHEAD, modified: new Date() });
      copied++;
    }
  }
  return { copied, saved };
}
