"use client";
import { useState } from "react";
import type { CasePacket } from "@/types/contracts";
import type { ApiClientError } from "@/lib/apiClient";
import { ErrorNotice } from "./ErrorNotice";

export function ExportButton({ packet, onExport }: { packet: CasePacket; onExport: () => Promise<ApiClientError | null> }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<ApiClientError | null>(null);
  if (packet.status !== "approved") return null;
  return (
    <section className="descarga" aria-label="Descarga">
      <button
        type="button"
        className="primario"
        disabled={busy}
        aria-busy={busy}
        onClick={async () => {
          setBusy(true);
          setErr(null);
          const e = await onExport();
          setBusy(false);
          if (e && e.code !== "STALE_REVISION") setErr(e);
        }}
      >
        {busy ? "Descargando…" : "Descargar Word"}
      </button>
      {err ? <ErrorNotice error={{ code: err.code, message: err.message }} /> : null}
    </section>
  );
}
