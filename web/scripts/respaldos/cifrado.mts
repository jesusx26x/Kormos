// Las copias salen cifradas: quien consiga entrar al almacén no puede leerlas.
// Sin la clave (RESPALDO_CLAVE) tampoco se recuperan: hay que guardarla en dos sitios.
import crypto from "node:crypto";

const MAGIC = Buffer.from("KRM1");
const IV = 12;
const TAG = 16;
/** Lo que crece cada archivo al cifrarlo */
export const OVERHEAD = MAGIC.length + IV + TAG;

export function cipherFor(passphrase: string) {
  if (passphrase.length < 32) throw new Error("RESPALDO_CLAVE debe tener al menos 32 caracteres al azar.");
  // La clave ya es larga y al azar: la sal fija no la debilita y permite derivarla una sola vez
  const key = crypto.scryptSync(passphrase, "kormos-respaldo-v1", 32);
  return {
    encrypt(data: Buffer) {
      const iv = crypto.randomBytes(IV);
      const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
      const body = Buffer.concat([cipher.update(data), cipher.final()]);
      return Buffer.concat([MAGIC, iv, cipher.getAuthTag(), body]);
    },
    decrypt(data: Buffer) {
      if (!data.subarray(0, MAGIC.length).equals(MAGIC)) throw new Error("El archivo no es un respaldo de este sistema.");
      const iv = data.subarray(MAGIC.length, MAGIC.length + IV);
      const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
      decipher.setAuthTag(data.subarray(MAGIC.length + IV, OVERHEAD));
      try {
        return Buffer.concat([decipher.update(data.subarray(OVERHEAD)), decipher.final()]);
      } catch {
        throw new Error("No se pudo abrir la copia: la clave no es la correcta o el archivo está dañado.");
      }
    },
  };
}
