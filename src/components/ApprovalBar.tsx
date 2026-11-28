"use client";
import { useRef, useState } from "react";
import type { CasePacket } from "@/types/contracts";
import type { ApiClientError } from "@/lib/apiClient";
import { blockerTargets, validateReviewer, type MutationResult } from "./logic";
import { readReviewer, saveReviewer } from "./reviewer";
import { ErrorNotice } from "./ErrorNotice";

export function ApprovalBar({
  packet,
  onApprove,
  onBlocked,
}: {
  packet: CasePacket;
  onApprove: (reviewer: string) => Promise<MutationResult>;
  /** Se intentó aprobar con bloqueos: el foco va a «Qué impide aprobar». */
  onBlocked: () => void;
}) {
  const [reviewer, setReviewer] = useState(readReviewer);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<ApiClientError | null>(null);
  const [invalid, setInvalid] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  // Montada por expediente: el nombre escrito se conserva entre revisiones; solo el error viejo se descarta.
  const [seenRevision, setSeenRevision] = useState(packet.revisionId);
  if (seenRevision !== packet.revisionId) {
    setSeenRevision(packet.revisionId);
    setFailure(null);
    setInvalid(null);
  }
  const blockers = blockerTargets(packet);
  const approved = packet.status === "approved";

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (sending) return;
    if (blockers.length > 0) {
      onBlocked();
      return;
    }
    const bad = validateReviewer(reviewer);
    if (bad) {
      setInvalid(bad);
      input.current?.focus();
      return;
    }
    setInvalid(null);
    setSending(true);
    setFailure(null);
    const r = await onApprove(reviewer.trim());
    setSending(false);
    if (r.kind === "ok") saveReviewer(reviewer);
    else if (r.kind === "error") setFailure(r.error);
  }

  if (approved) return null;

  const err = failure && failure.code !== "STALE_REVISION" ? failure : null;

  return (
    <section className="aprobacion" id="aprobacion" aria-labelledby="aprob-titulo">
      <h2 className="seccion" id="aprob-titulo">Aprobación</h2>
      <form onSubmit={submit} noValidate aria-busy={sending}>
        <label>
          Revisor que aprueba
          <input
            ref={input}
            id="aprob-revisor"
            value={reviewer}
            onChange={(e) => { setReviewer(e.target.value); setInvalid(null); }}
            maxLength={80}
            autoComplete="name"
            aria-invalid={invalid !== null}
            aria-describedby={invalid ? "aprob-error aprob-ayuda" : "aprob-ayuda"}
          />
        </label>
        {invalid ? <p className="campo-error" id="aprob-error">{invalid}</p> : null}
        <button type="submit" className="primario" aria-disabled={blockers.length > 0 || sending} aria-describedby="aprob-ayuda">
          {sending ? "Aprobando…" : "Aprobar revisión"}
        </button>
      </form>
      <div id="aprob-ayuda" className="bloqueos">
        {blockers.length > 0 ? (
          <p className="fino">No se puede aprobar todavía: {blockers.length === 1 ? "queda 1 bloqueo" : `quedan ${blockers.length} bloqueos`} (ver «Qué impide aprobar», arriba).</p>
        ) : (
          <p className="fino">Sin bloqueos abiertos. El servidor confirma la aprobación.</p>
        )}
      </div>
      {err ? <ErrorNotice error={err} /> : null}
    </section>
  );
}
