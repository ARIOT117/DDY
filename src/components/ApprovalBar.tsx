"use client";
import { useState } from "react";
import type { CasePacket } from "@/types/contracts";
import type { ApiClientError } from "@/lib/apiClient";
import { approvalBlockers, isValidReviewer } from "./logic";
import { ErrorNotice } from "./ErrorNotice";

export function ApprovalBar({
  packet,
  onApprove,
}: {
  packet: CasePacket;
  onApprove: (reviewer: string) => Promise<ApiClientError | null>;
}) {
  const [reviewer, setReviewer] = useState("");
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState<ApiClientError | null>(null);
  const [invalid, setInvalid] = useState(false);
  // El nombre se conserva entre revisiones del mismo expediente; solo el error viejo se descarta.
  const [seenRevision, setSeenRevision] = useState(packet.revisionId);
  if (seenRevision !== packet.revisionId) {
    setSeenRevision(packet.revisionId);
    setErr(null);
    setInvalid(false);
  }
  const blockers = approvalBlockers(packet);
  const approved = packet.status === "approved";

  async function submit() {
    if (blockers.length > 0 || sending) return;
    if (!isValidReviewer(reviewer)) {
      setInvalid(true);
      return;
    }
    setInvalid(false);
    setSending(true);
    setErr(null);
    const e = await onApprove(reviewer.trim());
    setSending(false);
    if (e && e.code !== "STALE_REVISION") setErr(e);
  }

  if (approved) return null;

  return (
    <section className="aprobacion" aria-label="Aprobación">
      <div className="seccion">Aprobación</div>
      <label>
        Revisor que aprueba
        <input
          value={reviewer}
          onChange={(e) => { setReviewer(e.target.value); setInvalid(false); }}
          maxLength={80}
          autoComplete="off"
          aria-invalid={invalid}
          aria-describedby="aprob-ayuda"
        />
      </label>
      {invalid ? <p className="campo-error">Escribe el nombre del revisor (mínimo 2 caracteres).</p> : null}
      <button type="button" className="primario" aria-disabled={blockers.length > 0 || sending} aria-describedby="aprob-ayuda" onClick={submit}>
        {sending ? "Aprobando…" : "Aprobar revisión"}
      </button>
      <div id="aprob-ayuda" className="bloqueos">
        {blockers.length > 0 ? (
          <>
            <p>No se puede aprobar todavía:</p>
            <ul>
              {blockers.map((b) => <li key={b}>{b}</li>)}
            </ul>
          </>
        ) : (
          <p className="fino">Sin bloqueos abiertos. El servidor confirma la aprobación.</p>
        )}
      </div>
      {err ? <ErrorNotice error={{ code: err.code, message: err.message }} /> : null}
    </section>
  );
}
