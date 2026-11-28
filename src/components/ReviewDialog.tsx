"use client";
import { useEffect, useRef, useState } from "react";
import type { CasePacket, FieldLedger, ReviewBody } from "@/types/contracts";
import type { ApiClientError } from "@/lib/apiClient";
import { displayValue, selectableCandidates, sourceName, validateReview, type MutationResult } from "./logic";
import { readReviewer, saveReviewer } from "./reviewer";
import { ErrorNotice } from "./ErrorNotice";
import { MOBILE_QUERY } from "./media";

type Props = {
  packet: CasePacket;
  field: FieldLedger;
  open: boolean;
  /** Propuesta preseleccionada al abrir («Elegir este valor»). */
  initialCandidateId?: string | null;
  onClose: () => void;
  onSubmit: (body: ReviewBody) => Promise<MutationResult>;
};

/** Se monta con key=fieldKey: al cambiar de campo se limpia lo escrito. */
export function ReviewDialog({ packet, field, open, initialCandidateId = null, onClose, onSubmit }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const foot = useRef<HTMLDivElement>(null);
  const options = selectableCandidates(field);
  const [candidateId, setCandidateId] = useState("");
  const [reviewer, setReviewer] = useState(readReviewer);
  const [reason, setReason] = useState("");
  const [sending, setSending] = useState(false);
  const [errors, setErrors] = useState<{ reviewer?: string; reason?: string; candidate?: string }>({});
  const [err, setErr] = useState<ApiClientError | null>(null);
  const firstRadio = useRef<HTMLInputElement>(null);
  const reviewerInput = useRef<HTMLInputElement>(null);
  const reasonInput = useRef<HTMLTextAreaElement>(null);
  const k = field.fieldKey;

  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  // Al abrir se parte de la propuesta elegida (o de ninguna); al cerrar se olvida todo menos el nombre del revisor.
  useEffect(() => {
    setCandidateId(open && initialCandidateId ? initialCandidateId : "");
    if (!open) {
      setReason("");
      setErrors({});
      setErr(null);
    }
  }, [open, initialCandidateId]);

  // En móvil el teclado achica el viewport visual: el diálogo se ajusta a su alto.
  useEffect(() => {
    const d = ref.current;
    const vv = window.visualViewport;
    if (!open || !d || !vv) return;
    const mq = window.matchMedia(MOBILE_QUERY);
    const apply = () => {
      if (mq.matches) d.style.maxHeight = `${vv.height}px`;
      else d.style.removeProperty("max-height");
    };
    apply();
    vv.addEventListener("resize", apply);
    return () => {
      vv.removeEventListener("resize", apply);
      d.style.removeProperty("max-height");
    };
  }, [open]);

  const chosen = options.find((c) => c.id === candidateId);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (sending) return;
    const v = validateReview({ reviewer, reason });
    if (!chosen || v.reviewer || v.reason) {
      setErrors({ ...v, candidate: chosen ? undefined : "Elige una de las propuestas verificadas." });
      (!chosen ? firstRadio : v.reviewer ? reviewerInput : reasonInput).current?.focus();
      return;
    }
    setErrors({});
    setErr(null);
    setSending(true);
    const result = await onSubmit({
      revisionId: packet.revisionId,
      fieldKey: field.fieldKey,
      selectedCandidateId: chosen.id,
      reason: reason.trim(),
      reviewer: reviewer.trim(),
    });
    setSending(false);
    if (result.kind === "ok") {
      saveReviewer(reviewer);
      return;
    }
    // El aviso (revisión obsoleta o decisión descartada) vive en la hoja, no en el diálogo.
    if (result.kind === "discarded" || result.error.code === "STALE_REVISION") {
      onClose();
      return;
    }
    setErr(result.error);
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby={`rev-titulo-${k}`}
      onClose={onClose}
      onCancel={(e) => {
        // Durante el envío no se puede cerrar (ni con Esc).
        if (sending) e.preventDefault();
      }}
    >
      <form
        onSubmit={submit}
        noValidate
        onFocus={(e) => {
          const t = e.target;
          if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement) {
            // el teclado móvil no debe tapar «Confirmar selección»
            setTimeout(() => foot.current?.scrollIntoView({ block: "nearest" }), 250);
          }
        }}
      >
        <div className="folio"><span>DECISIÓN DEL REVISOR</span></div>
        <h2 id={`rev-titulo-${k}`}>Revisar {field.label}</h2>
        <fieldset disabled={sending} aria-describedby={errors.candidate ? `rev-err-cand-${k}` : undefined}>
          <legend>Valor para el borrador</legend>
          {options.map((c, i) => (
            <div key={c.id} className="opcion-grupo">
              <label className="opcion">
                <input
                  ref={i === 0 ? firstRadio : undefined}
                  type="radio"
                  name="candidato"
                  value={c.id}
                  checked={candidateId === c.id}
                  aria-describedby={`rev-cita-${k}-${i}`}
                  onChange={() => {
                    if (c.id !== candidateId) setErr(null);
                    setCandidateId(c.id);
                    setErrors((x) => ({ ...x, candidate: undefined }));
                  }}
                />
                {displayValue(field, c.value)} · {sourceName(packet, c.evidence.sourceId)}
              </label>
              <p className="opcion-cita" id={`rev-cita-${k}-${i}`}>«{c.evidence.quote}»</p>
            </div>
          ))}
          {errors.candidate ? <p className="campo-error" id={`rev-err-cand-${k}`}>{errors.candidate}</p> : null}
        </fieldset>
        <label>
          Nombre del revisor
          <input
            ref={reviewerInput}
            value={reviewer}
            onChange={(e) => { setReviewer(e.target.value); setErrors((x) => ({ ...x, reviewer: undefined })); }}
            maxLength={80}
            autoComplete="name"
            disabled={sending}
            aria-invalid={!!errors.reviewer}
            aria-describedby={errors.reviewer ? `rev-err-nombre-${k}` : undefined}
          />
        </label>
        {errors.reviewer ? <p className="campo-error" id={`rev-err-nombre-${k}`}>{errors.reviewer}</p> : null}
        <label>
          Motivo
          <textarea
            ref={reasonInput}
            value={reason}
            onChange={(e) => { setReason(e.target.value); setErrors((x) => ({ ...x, reason: undefined })); }}
            maxLength={500}
            rows={3}
            disabled={sending}
            aria-invalid={!!errors.reason}
            aria-describedby={errors.reason ? `rev-err-motivo-${k}` : undefined}
          />
        </label>
        {errors.reason ? <p className="campo-error" id={`rev-err-motivo-${k}`}>{errors.reason}</p> : null}
        <div className="resumen-guardado" aria-live="polite">
          {chosen ? (
            <>
              <p className="meta">Se guardará en {field.label}</p>
              <p className={field.kind === "number" ? "resumen-valor" : "resumen-valor texto"}>{displayValue(field, chosen.value)}</p>
              <p className="resumen-fuente">{sourceName(packet, chosen.evidence.sourceId)}</p>
              <details className="ubicacion">
                <summary>Ubicación exacta</summary>
                <p className="localizador mono">{chosen.evidence.locator}</p>
              </details>
            </>
          ) : (
            <p className="resumen-vacio">Elige un valor para ver qué se guardará</p>
          )}
        </div>
        {err ? <ErrorNotice error={err} /> : null}
        <div className="acciones pie-dialogo" ref={foot}>
          <button type="button" className="secundario" onClick={onClose} disabled={sending}>Cancelar</button>
          <button type="submit" className="primario" disabled={sending}>{sending ? "Guardando…" : "Confirmar selección"}</button>
        </div>
      </form>
    </dialog>
  );
}
