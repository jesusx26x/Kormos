/* Plantilla de Payload, con las fuentes del sitio para el panel. */
import config from "@payload-config";
import "@payloadcms/next/css";
import type { ServerFunctionClient } from "payload";
import { handleServerFunctions, RootLayout } from "@payloadcms/next/layouts";
import { FONT_VARIABLES } from "../fonts";
import { connection } from "next/server";
import type React from "react";
import { importMap } from "./admin/importMap.js";
import "./custom.css";

type Args = { children: React.ReactNode };

const serverFunction: ServerFunctionClient = async function (args) {
  "use server";
  return handleServerFunctions({ ...args, config, importMap });
};

// La sesión se comprueba en cada petición, nunca por adelantado: Payload lee la
// hora para ver si venció, y Next no lo admite al preparar una página.
const Layout = async ({ children }: Args) => {
  await connection();
  return (
    <RootLayout config={config} importMap={importMap} serverFunction={serverFunction} htmlProps={{ className: FONT_VARIABLES }}>
      {children}
    </RootLayout>
  );
};

export default Layout;
