/* Plantilla oficial de Payload, adaptada a cacheComponents. */
import type { Metadata } from "next";
import { connection } from "next/server";
import config from "@payload-config";
import { generatePageMetadata, NotFoundPage } from "@payloadcms/next/views";
import { importMap } from "../importMap";

type Args = {
  params: Promise<{ segments: string[] }>;
  searchParams: Promise<{ [key: string]: string | string[] }>;
};

// Comprueba la sesión: nunca se prepara por adelantado (ver layout.tsx)
export const generateMetadata = async ({ params, searchParams }: Args): Promise<Metadata> => {
  await connection();
  return generatePageMetadata({ config, params, searchParams });
};

const NotFound = async ({ params, searchParams }: Args) => {
  await connection();
  return NotFoundPage({ config, params, searchParams, importMap });
};

export default NotFound;
