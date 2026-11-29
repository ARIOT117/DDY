"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Candidate, CasePacket, FieldLedger, ReviewBody } from "@/types/contracts";
import { scanUrl } from "@/lib/apiClient";
import { STATUS, canReviewField, formatResolutionTime, rejectedCandidates, selectableCandidates, sinOpcionesText, sourceFormat, sourceName, splitNumber, unitFromLabel, type MutationResult } from "./logic";
import { ReviewDialog } from "./ReviewDialog";
import { ScanViewer } from "./ScanViewer";
import { Valor } from "./Valor";

function Cifra({ value, numeric, fallbackUnit }: { value: string; numeric: boolean; fallbackUnit: string }) {
  const parts = numeric ? splitNumber(value) : null;
  if (parts) return <div className="valor"><Valor parts={[{ num: parts.num, unit: parts.unit || fallbackUnit }]} /></div>;
  return <div className="valor texto">{value}</div>;
}

function Evidencia({ c, packet, field, onScan, onPick }: { c: Candidate; packet: CasePacket; field: FieldLedger; onScan: (c: Candidate) => void; onPick?: (c: Candidate) => void }) {
  const ev = c.evidence;
  const format = sourceFormat(packet, ev.sourceId);
  const isScan = ev.sourceKind === "scan";
  const extra = [
    ev.page ? `pág. ${ev.page}` : null,
    ev.lineId ? `línea ${ev.lineId}` : null,
    ev.ocrConfidence !== undefined ? `OCR ${ev.ocrConfidence}` : null,
  ].filter(Boolean);
  const hora = field.resolution ? formatResolutionTime(field.resolution.at) : "";
  return (
    <article>
      <div className="fuente-meta">
        <span className="fuente-nombre" title={sourceName(packet, ev.sourceId)}>{sourceName(packet, ev.sourceId)}</span>
        {format ? <span className="chip-formato">{format}</span> : null}
        {field.resolution?.selectedCandidateId === c.id ? (
          <span className="elegido">✓ Elegido · {field.resolution.reviewer}{hora ? ` · ${hora}` : ""}</span>
        ) : null}
      </div>
      <Cifra value={c.value} numeric={field.kind === "number"} fallbackUnit={unitFromLabel(field.label)} />
      {isScan ? <blockquote>{ev.quote}</blockquote> : <code>{ev.quote}</code>}
      <details className="ubicacion">
        <summary>Ubicación exacta</summary>
        <p className="localizador mono"><span className="loc-code">{ev.locator}</span>{extra.length ? ` · ${extra.join(" · ")}` : ""}</p>
        {ev.verificationNote ? <p className="nota">{ev.verificationNote}</p> : null}
      </details>
      <div className="acciones-evidencia">
        {isScan ? (
          <button type="button" className="enlace" onClick={() => onScan(c)}>Ver escritura →</button>
        ) : null}
        {onPick ? (
          <button type="button" className="secundario" onClick={() => onPick(c)}>
            Elegir este valor<span className="sr-only"> de {sourceName(packet, ev.sourceId)}</span>
          </button>
        ) : null}
      </div>
    </article>
  );
}

type Props = {
  packet: CasePacket;
  field: FieldLedger | null;
  /** true en móvil: el panel es un overlay a pantalla completa (diálogo modal). */
  overlay: boolean;
  /** true si se abrió solo (sin acción del usuario): no se mueve el foco. */
  quiet: boolean;
  onClose: () => void;
  onReview: (body: ReviewBody) => Promise<MutationResult>;
  onReprocess?: () => void;
};

export function RayosX({ packet, field, overlay, quiet, onClose, onReview, onReprocess }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [scan, setScan] = useState<Candidate | null>(null);
  const [preselect, setPreselect] = useState<string | null>(null);
  const key = field?.fieldKey ?? null;

  useEffect(() => {
    if (key) {
      if (panel.current) panel.current.scrollTop = 0;
      if (!quiet) heading.current?.focus({ preventScroll: true });
    }
    setReviewOpen(false);
    setScan(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  // Al pasar a overlay (móvil) con el foco fuera del panel, el foco entra al panel.
  useEffect(() => {
    if (overlay && key && !panel.current?.contains(document.activeElement)) heading.current?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [overlay]);

  if (!field) {
    return (
      <aside id="panel-rayosx" className="rayosx vacio" aria-label="Rayos X">
        <h2>Rayos X</h2>
        <p className="fino">Elige un campo de la hoja para ver la cita exacta y la fuente de la que sale su valor. Con <kbd>]</kbd> y <kbd>[</kbd> pasas de un campo a otro.</p>
      </aside>
    );
  }

  const options = selectableCandidates(field);
  const rejected = rejectedCandidates(field);
  const info = STATUS[field.status];
  const canReview = canReviewField(field, options);
  const cols = Math.min(Math.max(options.length, 1), 2);
  const sinOpciones = options.length === 0 && (field.blocking || field.status === "unverified");
  const pick = (c: Candidate) => {
    setPreselect(c.id);
    setReviewOpen(true);
  };

  const body: ReactNode = (
    <>
      <div className="rayosx-top">
        <span className="meta">Evidencia del campo</span>
        <button type="button" className="cerrar" onClick={onClose}>Cerrar ×</button>
      </div>
      <h2 id="rx-titulo" ref={heading} tabIndex={-1}>Rayos X<span className="sr-only">: {field.label}</span></h2>
      <p className="campo-nombre">
        {field.label} · <span className={`chip tono-${info.tone}`}><span aria-hidden="true">{info.symbol}</span> {info.label}</span>
      </p>
      <p className="resumen-campo">{info.summary}</p>

      {options.length > 0 ? (
        <div className="cols" style={{ ["--n" as string]: cols }}>
          {options.map((c) => <Evidencia key={c.id} c={c} packet={packet} field={field} onScan={setScan} onPick={canReview ? pick : undefined} />)}
        </div>
      ) : null}

      {sinOpciones ? (
        <div className="sin-opciones">
          <p>{sinOpcionesText(packet, field)}</p>
          {onReprocess ? <button type="button" className="secundario" onClick={onReprocess}>Reprocesar</button> : null}
        </div>
      ) : null}

      {options.length === 0 && rejected.length === 0 && !sinOpciones ? <p className="fino">No hay propuestas ni evidencia para este campo.</p> : null}

      {rejected.length > 0 ? (
        <section className="rechazadas" aria-label="Propuestas rechazadas">
          <h3>Propuestas rechazadas</h3>
          <ul>
            {rejected.map((c) => (
              <li key={c.id}>
                <p><strong>{c.value}</strong> · {sourceName(packet, c.evidence.sourceId)}</p>
                <p className="fino">{c.evidence.quote}</p>
                <p className="fino">No se puede elegir: {c.evidence.verificationNote ?? "la cita no pasó la verificación."}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {canReview ? (
        <div className="revisar">
          <button type="button" className="primario" onClick={() => { setPreselect(null); setReviewOpen(true); }}>Revisar {field.label}</button>
          <p className="fino">La selección requiere nombre y motivo.{packet.status === "approved" ? " Cambiarla invalida la aprobación." : ""}</p>
        </div>
      ) : null}

      <ReviewDialog
        key={field.fieldKey}
        packet={packet}
        field={field}
        open={reviewOpen}
        initialCandidateId={preselect}
        onClose={() => setReviewOpen(false)}
        onSubmit={async (body) => {
          const r = await onReview(body);
          if (r.kind === "ok") setReviewOpen(false);
          return r;
        }}
      />
      {scan ? <ScanViewer src={scanUrl(packet.caseId)} bbox={scan.evidence.bbox} quote={scan.evidence.quote} locator={scan.evidence.locator} onClose={() => setScan(null)} /> : null}
    </>
  );

  return overlay ? (
    <div id="panel-rayosx" ref={panel} className="rayosx abierto" role="dialog" aria-modal="true" aria-labelledby="rx-titulo">{body}</div>
  ) : (
    <aside id="panel-rayosx" ref={panel} className="rayosx abierto" aria-labelledby="rx-titulo">{body}</aside>
  );
}
