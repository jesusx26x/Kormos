// Antes de subir cambios a GitHub corre «npm run verificar». Si algo falla, no se sube.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const { tool_input: input = {} } = JSON.parse(fs.readFileSync(0, "utf8"));

// Solo cuenta si la orden se ejecuta: ni dentro de un texto que se escribe en un
// archivo («<<'E' … E») ni entre comillas
const command = (input.command ?? "")
  .replace(/<<-?\s*(['"]?)(\w+)\1[^\n]*\n[\s\S]*?\n\s*\2(?=\s|$)/g, "")
  .replace(/'[^']*'|"(?:\\.|[^"\\])*"/g, "''");
if (!/(?:^|[\n;&|(]|\b(?:then|do|else)\s)\s*(?:\w+=\S*\s+)*git\b(?:\s+-{1,2}\S+(?:\s+[^\s-]\S*)?)*\s+push\b/.test(command)) process.exit(0);

const web = path.join(process.env.CLAUDE_PROJECT_DIR ?? process.cwd(), "web");
// En la nube, preparar.sh deja aquí la versión de Node del proyecto
const node24 = path.join(os.homedir(), ".cache/node24/bin");
const env = fs.existsSync(node24) ? { ...process.env, PATH: `${node24}${path.delimiter}${process.env.PATH}` } : process.env;
const result = spawnSync("npm", ["run", "--silent", "verificar"], { cwd: web, env, encoding: "utf8", shell: process.platform === "win32" });
if (result.status !== 0) {
  console.error(`No se sube: la verificación falló.\n${result.stdout ?? ""}${result.stderr ?? ""}`);
  process.exit(2);
}
