// Respaldo diario: base de datos y archivos, cifrados y fuera de Vercel y Neon.
// Lo ejecuta GitHub (.github/workflows/respaldo.yml). Una copia que no se ha
// recuperado no cuenta: antes de darla por buena se descarga, se recupera en
// una base vacía y se compara tabla por tabla con la original.
//
// Variables: ver «Respaldo diario» en GUIA-DE-PUBLICACION.md.
// El registro del repositorio puede verlo otra gente: aquí no se escriben datos.
import { copyFiles, vercelStore } from "./respaldos/archivos.mjs";
import { assertEmpty, assertSame, connect, dump, restore, type Inventory } from "./respaldos/base.mjs";
import { cipherFor } from "./respaldos/cifrado.mjs";
import { destination, expired, need } from "./respaldos/destino.mjs";

const source = need("RESPALDO_BASE_URL");
const checkUrl = need("RESPALDO_VERIFICAR_URL");
const cipher = cipherFor(need("RESPALDO_CLAVE"));
const store = destination();
await assertEmpty(checkUrl);

// ---------------------------------------------------------------- base de datos
const now = new Date();
const name = now.toISOString().slice(0, 19).replaceAll(":", "-");
const { data, contents, files } = await dump(source);
await store.put(`base/${name}.dump`, cipher.encrypt(data));
await store.put(`base/${name}.json`, cipher.encrypt(Buffer.from(JSON.stringify(contents))));

const expected = JSON.parse(cipher.decrypt(await store.get(`base/${name}.json`)).toString()) as Inventory;
await restore(checkUrl, cipher.decrypt(await store.get(`base/${name}.dump`)));
await assertSame(checkUrl, expected);
console.log(`Base de datos: copiada, recuperada y comprobada (${Object.keys(contents.tables).length} tablas).`);

// ---------------------------------------------------------------- fotos, archivos y documentos
const publicToken = process.env.BLOB_READ_WRITE_TOKEN;
const privateToken = process.env.DOCUMENTOS_READ_WRITE_TOKEN;
const sources = [...(publicToken ? [vercelStore("publico", publicToken)] : []), ...(privateToken ? [vercelStore("privado", privateToken)] : [])];
const { copied, saved } = await copyFiles(sources, store, cipher);

// Cada documento registrado en la base tiene que estar en la copia
const missing = (collection: string, folder: string) =>
  files.filter((f) => f.collection === collection && !saved.has(`archivos/${folder}/${f.filename}`)).length;
const lostDocuments = missing("documentos", "privado");
const lostPublic = missing("fotos", "publico") + missing("archivos", "publico");
if (lostDocuments > 0) throw new Error(`Faltan ${lostDocuments} documentos en la copia (¿falta DOCUMENTOS_READ_WRITE_TOKEN?).`);
if (lostPublic > 0) console.warn(`Aviso: ${lostPublic} fotos o archivos del sitio no están en la copia (¿falta BLOB_READ_WRITE_TOKEN?).`);
console.log(`Archivos: ${copied} nuevos, ${saved.size} en total.`);

// ---------------------------------------------------------------- copias viejas
// Se guardan las de los últimos 35 días y la primera de cada mes, para siempre
const dumps = (await store.list("base/")).map((f) => f.key).filter((k) => k.endsWith(".dump"));
for (const key of expired(dumps, now)) {
  await store.remove(key);
  await store.remove(key.replace(/\.dump$/, ".json"));
}

// ---------------------------------------------------------------- apunte para el panel
const db = await connect(source);
await db.query("INSERT INTO respaldos (name, size, files) VALUES ($1, $2, $3)", [name, data.length, saved.size]);
await db.end();
console.log("Respaldo terminado.");
