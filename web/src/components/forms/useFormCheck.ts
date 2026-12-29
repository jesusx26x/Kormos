"use client";

import { useId, useState } from "react";

export type FormCheck = ReturnType<typeof useFormCheck>;

/**
 * Revisa un formulario con las reglas que ya declara el HTML (required, pattern,
 * type) y muestra los errores en español junto a cada campo. El foco va al
 * primero que falle: quien usa lector de pantalla sabe a dónde ir.
 */
export function useFormCheck(messages: Record<string, string>) {
  const id = useId();
  const [errors, setErrors] = useState<Record<string, string>>({});

  return {
    errors,
    id,
    /** Lo que lleva cada campo para enlazarse con su etiqueta y su error. */
    field: (name: string) => ({
      id: `${id}-${name}`,
      name,
      "aria-invalid": errors[name] ? true : undefined,
      "aria-describedby": errors[name] ? `${id}-${name}-error` : undefined,
    }),
    check(form: HTMLFormElement) {
      const found: Record<string, string> = {};
      let first: HTMLInputElement | null = null;
      for (const el of form.elements as unknown as Iterable<HTMLInputElement>) {
        if (!el.name || !el.willValidate || el.validity.valid) continue;
        found[el.name] ??= messages[el.name] ?? el.validationMessage;
        first ??= el;
      }
      setErrors(found);
      first?.focus();
      return !first;
    },
    /** Al corregir un campo, su error desaparece. */
    clear(e: React.FormEvent<HTMLFormElement>) {
      const { name } = e.target as HTMLInputElement;
      if (errors[name]) setErrors((all) => Object.fromEntries(Object.entries(all).filter(([key]) => key !== name)));
    },
  };
}
