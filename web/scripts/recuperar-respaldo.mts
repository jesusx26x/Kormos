// Recupera una copia del respaldo diario. Nunca escribe sobre una base con datos.
//
// Uso:   npm run respaldo:recuperar -- lista
//        npm run respaldo:recuperar -- base ultima           (en RECUPERAR_EN_URL, una base vacía)
//        npm run respaldo:recuperar -- base 2027-01-15T08-17-00
//        npm run respaldo:recuperar -- archivos ./recuperado  (descarga y descifra todo)
import fs from "node:fs";
import path from "node:path";
import { assertSame, restore, type Inventory } from "./respaldos/base.mjs";
import { cipherFor } from "./respaldos/cifrado.mjs";
import { destination, need } from "./respaldos/destino.mjs";

const [what, which] = process.argv.slice(2);
const store = destination();
const names = async () =>
  (await store.list("base/"))
    .map((f) => f.key)
    .filter((k) => k.endsWith(".dump"))
    .map((k) => k.slice(5, -5))
    .sort();

if (what === "lista") {
  console.log((await names()).join("\n") || "No hay copias.");
} else if (what === "base" && which) {
  const url = need("RECUPERAR_EN_URL");
  const cipher = cipherFor(need("RESPALDO_CLAVE"));
  const all = await names();
  const name = which === "ultima" ? all.at(-1) : which;
  if (!name || !all.includes(name)) throw new Error("No existe esa copia. Mira las que hay con «lista».");
  const expected = JSON.parse(cipher.decrypt(await store.get(`base/${name}.json`)).toString()) as Inventory;
  await restore(url, cipher.decrypt(await store.get(`base/${name}.dump`)));
  await assertSame(url, expected);
  console.log(`Copia ${name} recuperada y comprobada: ${Object.keys(expected.tables).length} tablas.`);
} else if (what === "archivos" && which) {
  const cipher = cipherFor(need("RESPALDO_CLAVE"));
  const root = path.resolve(which);
  const files = await store.list("archivos/");
  for (const { key } of files) {
    const target = path.resolve(root, key.slice("archivos/".length));
    if (!target.startsWith(root + path.sep)) throw new Error("Nombre de archivo no válido en la copia.");
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, cipher.decrypt(await store.get(key)));
  }
  console.log(`${files.length} archivos recuperados en ${root}`);
} else {
  console.error("Uso: npm run respaldo:recuperar -- lista | base <copia|ultima> | archivos <carpeta>");
  process.exit(1);
}
