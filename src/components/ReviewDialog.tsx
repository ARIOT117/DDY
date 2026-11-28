"use client";
import { useEffect, useRef, useState } from "react";
import type { CasePacket, FieldLedger, ReviewBody } from "@/types/contracts";
import type { ApiClientError } from "@/lib/apiClient";
import { displayValue, selectableCandidates, sourceName, validateReview } from "./logic";
import { ErrorNotice } from "./ErrorNotice";

type Props = {
  packet: CasePacket;
  field: FieldLedger;
  open: boolean;
  onClose: () => void;
  onSubmit: (body: ReviewBody) => Promise<ApiClientError | null>;
};

/** Se monta con key=fieldKey: al cambiar de campo se limpia lo escrito. */
export function ReviewDialog({ packet, field, open, onClose, onSubmit }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const options = selectableCandidates(field);
  const [candidateId, setCandidateId] = useState("");
  const [reviewer, setReviewer] = useState("");
  const [reason, setReason] = useState("");
  const [sending, setSending] = useState(false);
  const [errors, setErrors] = useState<{ reviewer?: string; reason?: string; candidate?: string }>({});
  const [err, setErr] = useState<ApiClientError | null>(null);

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  const chosen = options.find((c) => c.id === candidateId);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (sending) return;
    const v = validateReview({ reviewer, reason });
    const candidate = chosen ? undefined : "Elige una de las propuestas verificadas.";
    if (v.reviewer || v.reason || candidate) {
      setErrors({ ...v, candidate });
      return;
    }
    setErrors({});
    setErr(null);
    setSending(true);
    const result = await onSubmit({
      revisionId: packet.revisionId,
      fieldKey: field.fieldKey,
      selectedCandidateId: chosen!.id,
      reason: reason.trim(),
      reviewer: reviewer.trim(),
    });
    setSending(false);
    if (!result) {
      setCandidateId("");
      setReviewer("");
      setReason("");
      setErrors({});
      setErr(null);
      return;
    }
    if (result.code === "STALE_REVISION") {
      onClose();
      return;
    }
    setErr(result);
  }

  return (
    <dialog ref={ref} aria-labelledby={`rev-titulo-${field.fieldKey}`} onClose={onClose}>
      <form onSubmit={submit} noValidate>
        <div className="folio"><span>DECISIÓN DEL REVISOR</span></div>
        <h2 id={`rev-titulo-${field.fieldKey}`}>Revisar {field.label}</h2>
        <fieldset>
          <legend>Valor para el borrador</legend>
          {options.map((c) => (
            <label key={c.id} className="opcion">
              <input
                type="radio"
                name="candidato"
                value={c.id}
                checked={candidateId === c.id}
                onChange={() => {
                  if (c.id !== candidateId) {
                    setReason("");
                    setErr(null);
                  }
                  setCandidateId(c.id);
                  setErrors((x) => ({ ...x, candidate: undefined }));
                }}
              />
              {displayValue(field, c.value)} · {sourceName(packet, c.evidence.sourceId)}
            </label>
          ))}
          {errors.candidate ? <p className="campo-error">{errors.candidate}</p> : null}
        </fieldset>
        <label>
          Nombre del revisor
          <input value={reviewer} onChange={(e) => { setReviewer(e.target.value); setErrors((x) => ({ ...x, reviewer: undefined })); }} maxLength={80} autoComplete="off" aria-invalid={!!errors.reviewer} />
        </label>
        {errors.reviewer ? <p className="campo-error">{errors.reviewer}</p> : null}
        <label>
          Motivo
          <textarea value={reason} onChange={(e) => { setReason(e.target.value); setErrors((x) => ({ ...x, reason: undefined })); }} maxLength={500} rows={3} aria-invalid={!!errors.reason} />
        </label>
        {errors.reason ? <p className="campo-error">{errors.reason}</p> : null}
        <p className="resumen" aria-live="polite">
          {chosen
            ? `Se guardará ${displayValue(field, chosen.value)} de ${sourceName(packet, chosen.evidence.sourceId)} (${chosen.evidence.locator}) en ${field.label}.`
            : "Elige una propuesta para ver qué se guardará."}
        </p>
        {err ? <ErrorNotice error={{ code: err.code, message: err.message }} /> : null}
        <div className="acciones">
          <button type="button" className="secundario" onClick={onClose}>Cancelar</button>
          <button type="submit" className="primario" disabled={sending}>{sending ? "Guardando…" : "Confirmar selección"}</button>
        </div>
      </form>
    </dialog>
  );
}
