// Dónde se guardan las copias: cualquier almacén compatible con S3 (Cloudflare
// R2, Backblaze B2…) o una carpeta, para probar. Tiene que ser de una empresa
// distinta de Vercel y Neon: si se pierde esa cuenta, la copia sigue ahí.
import fs from "node:fs";
import path from "node:path";
import { DeleteObjectCommand, GetObjectCommand, ListObjectsV2Command, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";

export type StoredFile = { key: string; size: number; modified: Date };
export type Destination = {
  put(key: string, body: Buffer): Promise<void>;
  get(key: string): Promise<Buffer>;
  list(prefix: string): Promise<StoredFile[]>;
  remove(key: string): Promise<void>;
};

export const need = (name: string) => {
  const value = process.env[name];
  if (!value) throw new Error(`Falta ${name} (ver «Respaldo diario» en GUIA-DE-PUBLICACION.md).`);
  return value;
};

const KEEP_DAYS = 35;

/** Copias de la base que ya sobran: se guardan las de los últimos 35 días y la primera de cada mes, para siempre. */
export function expired(keys: string[], now: Date) {
  const sorted = keys.toSorted();
  const firstOfMonth = new Set(new Map(sorted.toReversed().map((k) => [k.slice(0, "base/2027-01".length), k])).values());
  const oldest = `base/${new Date(now.getTime() - KEEP_DAYS * 86_400_000).toISOString().slice(0, 10)}`;
  return sorted.filter((k) => k < oldest && !firstOfMonth.has(k));
}

export const destination = (): Destination => (process.env.RESPALDO_CARPETA ? folder(process.env.RESPALDO_CARPETA) : s3());

function folder(root: string): Destination {
  const base = path.resolve(root);
  const full = (key: string) => {
    const file = path.resolve(base, key);
    if (!file.startsWith(base + path.sep)) throw new Error(`Nombre de archivo no válido: ${key}`);
    return file;
  };
  return {
    async put(key, body) {
      fs.mkdirSync(path.dirname(full(key)), { recursive: true });
      fs.writeFileSync(full(key), body);
    },
    get: async (key) => fs.readFileSync(full(key)),
    async list(prefix) {
      if (!fs.existsSync(base)) return [];
      return fs
        .readdirSync(base, { recursive: true, withFileTypes: true })
        .filter((e) => e.isFile())
        .map((e) => {
          const file = path.join(e.parentPath, e.name);
          const stat = fs.statSync(file);
          return { key: path.relative(base, file).split(path.sep).join("/"), size: stat.size, modified: stat.mtime };
        })
        .filter((f) => f.key.startsWith(prefix));
    },
    remove: async (key) => fs.rmSync(full(key)),
  };
}

function s3(): Destination {
  const Bucket = need("RESPALDO_S3_BUCKET");
  const client = new S3Client({
    endpoint: need("RESPALDO_S3_ENDPOINT"),
    region: process.env.RESPALDO_S3_REGION || "auto",
    forcePathStyle: true,
    credentials: { accessKeyId: need("RESPALDO_S3_KEY_ID"), secretAccessKey: need("RESPALDO_S3_SECRET") },
    // R2 y B2 no aceptan todas las sumas de comprobación que el SDK agrega por su cuenta
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
  return {
    async put(Key, Body) {
      await client.send(new PutObjectCommand({ Bucket, Key, Body }));
    },
    async get(Key) {
      const { Body } = await client.send(new GetObjectCommand({ Bucket, Key }));
      return Buffer.from(await Body!.transformToByteArray());
    },
    async list(Prefix) {
      const files: StoredFile[] = [];
      let ContinuationToken: string | undefined;
      do {
        const page = await client.send(new ListObjectsV2Command({ Bucket, Prefix, ContinuationToken }));
        for (const o of page.Contents ?? []) files.push({ key: o.Key!, size: o.Size ?? 0, modified: o.LastModified ?? new Date(0) });
        ContinuationToken = page.IsTruncated ? page.NextContinuationToken : undefined;
      } while (ContinuationToken);
      return files;
    },
    async remove(Key) {
      await client.send(new DeleteObjectCommand({ Bucket, Key }));
    },
  };
}
