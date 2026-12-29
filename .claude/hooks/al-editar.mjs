// Después de cada edición: el archivo pasa por el revisor de estilo y por la
// búsqueda de claves. Un fallo se corrige en el momento, no al final.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const { tool_input: input = {} } = JSON.parse(fs.readFileSync(0, "utf8"));
const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
const web = path.join(root, "web");
const file = input.file_path && path.resolve(input.file_path);
if (!file || !file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.existsSync(path.join(web, "node_modules"))) process.exit(0);

const run = (...args) => spawnSync(process.execPath, args, { cwd: web, encoding: "utf8" });
const checks = [run("--import", "tsx/esm", "scripts/buscar-secretos.mts", file)];
if (file.startsWith(web + path.sep) && /\.(ts|tsx|mts|mjs)$/.test(file)) checks.push(run("node_modules/eslint/bin/eslint.js", "--no-warn-ignored", file));

const failed = checks.filter((c) => c.status !== 0);
if (failed.length) {
  console.error(failed.map((c) => (c.stdout + c.stderr).trim()).join("\n"));
  process.exit(2);
}
