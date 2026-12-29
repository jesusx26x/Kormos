// Todo lo que debe cumplirse antes de subir un cambio, en una sola orden. Es lo
// mismo que revisa GitHub: si aquí pasa, allí también.
//
//   npm run verificar             (rápido: antes de cada subida)
//   npm run verificar -- --todo   (además compila y recorre el sitio)
import { spawn } from "node:child_process";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const WEB = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const all = process.argv.includes("--todo");

type Step = { name: string; run: string[]; env?: Record<string, string | undefined> };
const npm = (script: string, ...rest: string[]) => ["npm", "run", "--silent", script, ...(rest.length ? ["--", ...rest] : [])];

const step = ({ name, run, env }: Step) =>
  new Promise<boolean>((resolve) => {
    const start = Date.now();
    const child = spawn(run[0], run.slice(1), { cwd: WEB, env: { ...process.env, ...env } as NodeJS.ProcessEnv, shell: os.platform() === "win32" });
    let output = "";
    child.stdout.on("data", (d) => (output += d));
    child.stderr.on("data", (d) => (output += d));
    child.on("close", (code) => {
      console.log(`${code === 0 ? "✔" : "✘"} ${name} (${Math.round((Date.now() - start) / 1000)} s)`);
      if (code !== 0) console.error(output.trim().split("\n").slice(-60).join("\n"));
      resolve(code === 0);
    });
  });

const listening = (port: number) =>
  new Promise<boolean>((resolve) => {
    const socket = net.connect(port, "127.0.0.1");
    socket.once("connect", () => (socket.destroy(), resolve(true)));
    socket.once("error", () => resolve(false));
  });

// Con otra versión, las pruebas y la consola de Payload fallan sin decir por qué
if (!process.versions.node.startsWith("24.")) {
  console.error(`Hace falta Node 24 (esta sesión usa la ${process.versions.node}).`);
  process.exit(1);
}

// Estas no se estorban: van a la vez
const first: Step[] = [
  { name: "Sin claves en el código", run: npm("secretos") },
  { name: "Estilo y errores comunes", run: npm("lint") },
  { name: "Tipos", run: npm("typecheck") },
  { name: "Dependencias sin fallos graves conocidos", run: ["npm", "audit", "--omit=dev", "--audit-level=high"] },
];
const url = process.env.PRUEBAS_DATABASE_URL ?? ((await listening(5432)) ? "postgres://finanzas:finanzas@127.0.0.1:5432/postgres" : null);
if (url) first.push({ name: "Pruebas", run: npm("test"), env: { PRUEBAS_DATABASE_URL: url, DATABASE_URI: undefined, PAYLOAD_SECRET: process.env.PAYLOAD_SECRET ?? "solo-para-las-pruebas" } });
else console.warn("– Pruebas: no hay PostgreSQL en esta máquina. Las corre GitHub al subir el cambio.");

let ok = (await Promise.all(first.map(step))).every(Boolean);
if (ok && all) {
  ok = (await step({ name: "Sitio compilado y abierto", run: npm("entorno") })) && (await step({ name: "Recorrido del sitio", run: npm("sitio:comprobar") }));
  await step({ name: "Sitio cerrado", run: npm("entorno", "--cerrar") });
}

console.log(ok ? "\nTodo en orden." : "\nHay algo que corregir antes de subir el cambio.");
process.exit(ok ? 0 : 1);
