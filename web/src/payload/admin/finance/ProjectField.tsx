"use client";

import type { ReactNode } from "react";
import styles from "./finance.module.css";

/** Lo escogido en la lista cuando el proyecto todavía no existe: se crea al guardar. */
export const NEW_PROJECT = "nuevo";
type Project = { id: number; name: string; client?: number | null };
type Props = {
  label?: string;
  projects: Project[];
  /** Los de este cliente van primero */
  client?: number | null;
  value: string;
  onChange: (value: string) => void;
  /** Nombre del proyecto nuevo */
  name: string;
  onName: (name: string) => void;
  /** Quien solo registra gastos escoge, pero no crea */
  canCreate: boolean;
  disabled?: boolean;
  hint?: ReactNode;
};

/** Escoger un proyecto o crearlo en el momento, sin salir de lo que se está llenando. */
export function ProjectField({ label = "Proyecto", projects, client, value, onChange, name, onName, canCreate, disabled, hint }: Props) {
  const own = client ? projects.filter((p) => p.client === client) : [];
  const rest = projects.filter((p) => !own.includes(p));
  const options = (list: Project[]) =>
    list.map((p) => (
      <option key={p.id} value={p.id}>
        {p.name}
      </option>
    ));
  return (
    <div className={styles.stackedFields}>
      <label className={styles.field}>
        <span>{label}</span>
        <select disabled={disabled} value={value} onChange={(e) => onChange(e.currentTarget.value)}>
          <option value="">Sin proyecto</option>
          {canCreate ? <option value={NEW_PROJECT}>+ Crear un proyecto nuevo</option> : null}
          {own.length > 0 ? (
            <>
              <optgroup label="De este cliente">{options(own)}</optgroup>
              {rest.length > 0 ? <optgroup label="Otros">{options(rest)}</optgroup> : null}
            </>
          ) : (
            options(rest)
          )}
        </select>
        {hint ? <small>{hint}</small> : null}
      </label>
      {value === NEW_PROJECT ? (
        <label className={styles.field}>
          <span>Nombre del proyecto nuevo</span>
          <input type="text" maxLength={120} autoComplete="off" value={name} onChange={(e) => onName(e.currentTarget.value)} />
          <small>Se crea al guardar. No hace falta ir a otra pantalla.</small>
        </label>
      ) : null}
    </div>
  );
}

/** Lo que se manda al servidor: el proyecto escogido, o el nombre del nuevo. */
export const projectInput = (value: string, name: string) => (value === NEW_PROJECT ? { project: null, projectName: name } : { project: value ? Number(value) : null });
