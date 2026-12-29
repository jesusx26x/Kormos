"use client";

import { useStepNav } from "@payloadcms/ui";
import { useEffect } from "react";

/** Estas pantallas no ponen su ruta arriba: sin esto se queda la de la pantalla anterior. */
export function ClearTrail() {
  const { setStepNav } = useStepNav();
  useEffect(() => setStepNav([]), [setStepNav]);
  return null;
}
