// Prueba del almacén privado de recibos y facturas, con las claves de la propia
// publicación: guarda un archivo mínimo, lo lee, comprueba que sin permiso no se
// abre y lo borra. No se apunta en la base: el panel no lo ve nunca.
import crypto from "node:crypto";
import { del, get, put } from "@vercel/blob";
import { privateBlobAuth } from "../src/payload/privateStorage";

const TIMEOUT = 20_000;

export type Probe = {
  save(name: string, body: string): Promise<{ url: string }>;
  read(name: string): Promise<string | null>;
  remove(name: string): Promise<void>;
  /** Pide la dirección como lo haría un extraño, sin clave. */
  open(url: string): Promise<{ ok: boolean }>;
};

const store = (): Probe => {
  const auth = privateBlobAuth()!;
  const abortSignal = () => AbortSignal.timeout(TIMEOUT);
  return {
    save: (name, body) => put(name, body, { access: "private", addRandomSuffix: false, contentType: "text/plain", abortSignal: abortSignal(), ...auth }),
    read: async (name) => {
      const file = await get(name, { access: "private", useCache: false, abortSignal: abortSignal(), ...auth });
      return file?.statusCode === 200 ? new Response(file.stream).text() : null;
    },
    remove: (name) => del(name, { abortSignal: abortSignal(), ...auth }),
    open: (url) => fetch(url, { signal: abortSignal() }),
  };
};

/**
 * `expuesto` es lo único que debe detener una publicación: los recibos quedarían
 * a la vista. Si solo falla, el panel ya avisa al guardar y el sitio sigue.
 */
export async function checkPrivateStore(probe: Probe | null = privateBlobAuth() ? store() : null) {
  if (!probe) return { state: "sin conectar" as const };
  const name = `comprobacion/${crypto.randomUUID()}.txt`;
  const body = crypto.randomUUID();
  let saved = false;
  try {
    const { url } = await probe.save(name, body);
    saved = true;
    if ((await probe.open(url)).ok) return { state: "expuesto" as const };
    if ((await probe.read(name)) !== body) throw new Error("lo guardado no es lo que se lee");
    return { state: "correcto" as const };
  } catch (err) {
    return { state: "falla" as const, reason: err instanceof Error ? err.message : String(err) };
  } finally {
    if (saved) await probe.remove(name).catch(() => console.warn(`Aviso: quedó sin borrar ${name} en el almacén privado.`));
  }
}
