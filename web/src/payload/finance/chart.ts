import { formatAmount } from "./money";

// Lo común al gráfico de la pantalla y al del PDF. Los dos colores se distinguen
// con daltonismo y contrastan con el fondo claro; el oscuro va en finance.module.css.
export const SERIES_COLORS = { income: "#1a78a8", expense: "#c9772f" } as const;

/** Marcas redondas del eje, de 0 a un poco más que el mayor: 0, 50 mil, 100 mil… */
export function ticksFor(max: number): number[] {
  if (max <= 0) return [0];
  const rough = max / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((s) => s >= rough)!;
  return Array.from({ length: Math.ceil(max / step - 1e-9) + 1 }, (_, i) => Math.round(i * step));
}

/** 125000000 → "1.25 M"; 5000000 → "50 mil" */
export function shortMoney(cents: number): string {
  const pesos = cents / 100;
  const short = (n: number) => String(Math.round(n * 100) / 100);
  if (pesos >= 1_000_000) return `${short(pesos / 1_000_000)} M`;
  if (pesos >= 1000) return `${short(pesos / 1000)} mil`;
  return pesos === 0 ? "0" : formatAmount(cents);
}

/** Cada cuántas columnas va una etiqueta para que no se encimen. */
export const labelStep = (count: number, room: number) => Math.max(1, Math.ceil(count / room));
