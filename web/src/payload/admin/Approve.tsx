import { MinimalTemplate } from "@payloadcms/next/templates";
import { Logo } from "./Brand";
import { ApproveFromLink } from "./ApproveCard";

/** Lo que se abre al tocar el aviso del celular. No pide sesión: la clave del aviso es la que da permiso. */
export function Approve() {
  return (
    <MinimalTemplate className="login">
      <Logo />
      <ApproveFromLink />
    </MinimalTemplate>
  );
}
