import { redirect } from "next/navigation";
import type { AdminViewServerProps } from "payload";
import { getSafeRedirect } from "payload/shared";
import { Logo } from "./Brand";
import { LoginForm } from "./LoginForm";

/** Entrada al panel. Sustituye a la de Payload, que no sabe pedir el código de dos pasos. */
export function Login({ initPageResult, searchParams }: AdminViewServerProps) {
  const next = getSafeRedirect({ fallbackTo: "/admin", redirectTo: searchParams?.redirect ?? "" });
  if (initPageResult.req.user) redirect(next);
  return (
    <>
      <Logo />
      <LoginForm next={next} />
    </>
  );
}
