// Cambia el rol de un usuario del panel desde la computadora. Hace falta si
// nadie de Dirección puede entrar; lo normal es hacerlo en Ajustes → Usuarios.
//
// Uso:   npm run usuarios:rol -- correo@ejemplo.com direccion
//        npm run usuarios:rol -- correo@ejemplo.com direccion --quitar-dos-pasos
import { getPayload } from "payload";
import configModule from "../src/payload.config";
import { ROLES, type Role } from "../src/payload/roles";

const [email, role, option] = process.argv.slice(2);
if (!email || !role || !Object.hasOwn(ROLES, role) || (option && option !== "--quitar-dos-pasos")) {
  console.error(`Uso: npm run usuarios:rol -- correo rol [--quitar-dos-pasos]\nRoles: ${Object.keys(ROLES).join(", ")}`);
  process.exit(1);
}

const config = (configModule as unknown as { default?: typeof configModule }).default ?? configModule;
const payload = await getPayload({ config });
const { docs } = await payload.find({ collection: "usuarios", where: { email: { equals: email.toLowerCase() } }, limit: 1, depth: 0 });
if (!docs[0]) {
  console.error("No hay ningún usuario con ese correo.");
  process.exit(1);
}
await payload.update({
  collection: "usuarios",
  id: docs[0].id,
  data: {
    role: role as Role,
    ...(option ? { twoStepEnabled: false, twoStepSecret: null, twoStepPending: null, twoStepRecovery: null, twoStepLastStep: null } : {}),
  },
});
console.log(`Listo: ahora es ${ROLES[role as Role].label}.${option ? " Se quitó la verificación en dos pasos." : ""}`);
process.exit(0);
