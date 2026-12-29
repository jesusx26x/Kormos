import { DefaultTemplate } from "@payloadcms/next/templates";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { AdminViewServerProps } from "payload";
import type { ReactNode } from "react";
import { canManageFinance, canRecordExpenses, needsTwoStep } from "../../roles";
import shared from "../admin.module.css";
import { ClearTrail } from "./ClearTrail";

/**
 * Marco de las pantallas de finanzas. Payload no protege las pantallas propias:
 * aquí se comprueba quién entra, antes de consultar nada.
 */
export async function Screen({ props, need, render }: { props: AdminViewServerProps; need: "manage" | "record"; render: () => Promise<ReactNode> }) {
  const { initPageResult, params, searchParams } = props;
  const { req, permissions, locale, visibleEntities } = initPageResult;
  const { user } = req;
  if (!user) redirect(`/admin/login?redirect=${encodeURIComponent("/admin/finanzas")}`);
  const allowed = need === "manage" ? canManageFinance(user) : canRecordExpenses(user);
  return (
    <DefaultTemplate i18n={req.i18n} locale={locale} params={params} payload={req.payload} permissions={permissions} req={req} searchParams={searchParams} user={user} visibleEntities={{ collections: visibleEntities.collections, globals: visibleEntities.globals }}>
      <ClearTrail />
      <div className={shared.dashboard}>{allowed ? await render() : <Denied user={user} />}</div>
    </DefaultTemplate>
  );
}

function Denied({ user }: { user: object }) {
  return (
    <header className={shared.dashHead}>
      <div>
        <p className={shared.eyebrow}>Finanzas</p>
        <h1 className={shared.dashTitle}>{needsTwoStep(user) ? "Falta un paso" : "Esta pantalla no es para tu usuario"}</h1>
        <p className={shared.dashLead}>{needsTwoStep(user) ? "Para ver el dinero de las empresas, activa la verificación en dos pasos en tu cuenta." : "Si la necesitas, pídele a un propietario que cambie tu rol."}</p>
      </div>
      <div className={shared.headLinks}>
        <Link className={shared.siteLink} href={needsTwoStep(user) ? "/admin/account" : "/admin"}>
          {needsTwoStep(user) ? "Ir a tu cuenta" : "Volver al inicio"}
        </Link>
      </div>
    </header>
  );
}
