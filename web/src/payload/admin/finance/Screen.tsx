import { DefaultTemplate } from "@payloadcms/next/templates";
import Link from "next/link";
import { redirect } from "next/navigation";
import type { AdminViewServerProps } from "payload";
import type { ReactNode } from "react";
import { canEditSite, canManageFinance, canRecordExpenses, needsTwoStep } from "../../roles";
import shared from "../admin.module.css";
import { ClearTrail } from "./ClearTrail";

const CAN = { manage: canManageFinance, record: canRecordExpenses, site: canEditSite };
type Need = keyof typeof CAN;

/**
 * Marco de las pantallas propias. Payload no protege las pantallas propias:
 * aquí se comprueba quién entra, antes de consultar nada.
 */
export async function Screen({ props, need, render }: { props: AdminViewServerProps; need: Need; render: () => Promise<ReactNode> }) {
  const { initPageResult, params, searchParams } = props;
  const { req, permissions, locale, visibleEntities } = initPageResult;
  const { user } = req;
  if (!user) redirect(`/admin/login?redirect=${encodeURIComponent(need === "site" ? "/admin" : "/admin/finanzas")}`);
  const allowed = CAN[need](user);
  return (
    <DefaultTemplate i18n={req.i18n} locale={locale} params={params} payload={req.payload} permissions={permissions} req={req} searchParams={searchParams} user={user} viewActions={req.payload.config.admin.components?.actions} visibleEntities={{ collections: visibleEntities.collections, globals: visibleEntities.globals }}>
      <ClearTrail />
      <div className={shared.dashboard}>{allowed ? await render() : <Denied twoStep={need !== "site" && needsTwoStep(user)} />}</div>
    </DefaultTemplate>
  );
}

function Denied({ twoStep }: { twoStep: boolean }) {
  return (
    <header className={shared.dashHead}>
      <div>
        <h1 className={shared.dashTitle}>{twoStep ? "Falta un paso" : "Esta pantalla no es para tu usuario"}</h1>
        <p className={shared.dashLead}>{twoStep ? "Para ver el dinero de las empresas, activa la verificación en dos pasos en tu cuenta." : "Si la necesitas, pídele a un propietario que cambie tu rol."}</p>
      </div>
      <div className={shared.headLinks}>
        <Link className={shared.siteLink} href={twoStep ? "/admin/account" : "/admin"}>
          {twoStep ? "Ir a tu cuenta" : "Volver al inicio"}
        </Link>
      </div>
    </header>
  );
}
