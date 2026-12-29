import { QuickFilters } from "../QuickFilters";
import { RegisterLinks } from "./RegisterLinks";

/** Encima de la lista de movimientos: registrar y filtrar en un toque. */
export function MovementsToolbar() {
  return (
    <>
      <RegisterLinks />
      <QuickFilters
        filters={[
          { label: "Todos" },
          { label: "Gastos", where: { kind: "gasto" } },
          { label: "Ingresos", where: { kind: "ingreso" } },
          { label: "Por aprobar", where: { state: "por-aprobar" } },
          { label: "Gastos sin recibo", where: { kind: "gasto", hasDocument: "false" } },
          { label: "Anulados", where: { state: "anulado" } },
        ]}
      />
    </>
  );
}
