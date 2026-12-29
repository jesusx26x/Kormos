"use client";

import { consent } from "@/lib/analytics";

/** Para cambiar de opinión sobre las cookies en cualquier momento. */
export function CookieSettings({ className }: { className?: string }) {
  return (
    <button type="button" className={className} onClick={(e) => consent.ask(e.currentTarget)}>
      Preferencias de cookies
    </button>
  );
}
