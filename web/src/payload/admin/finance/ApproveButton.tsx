"use client";

import { toast } from "@payloadcms/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { postMovement } from "./client";
import styles from "./finance.module.css";

export function ApproveButton({ id, concept }: { id: number; concept: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  return (
    <button
      type="button"
      className={styles.approve}
      disabled={busy}
      aria-label={`Aprobar ${concept}`}
      onClick={async () => {
        setBusy(true);
        try {
          const { message } = await postMovement<{ message: string }>(`${id}/aprobar`, {});
          toast.success(message);
          router.refresh();
        } catch (e) {
          toast.error(e instanceof Error ? e.message : "No se pudo aprobar.");
          setBusy(false);
        }
      }}
    >
      {busy ? "…" : "Aprobar"}
    </button>
  );
}
