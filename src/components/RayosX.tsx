"use client";
import { useEffect, useRef, useState } from "react";
import type { Candidate, CasePacket, FieldLedger, ReviewBody } from "@/types/contracts";
import type { ApiClientError } from "@/lib/apiClient";
import { scanUrl } from "@/lib/apiClient";
import { fieldSummary, rejectedCandidates, selectableCandidates, sourceFormat, sourceName, splitNumber, statusInfo, unitFromLabel } from "./logic";
import { ReviewDialog } from "./ReviewDialog";
import { ScanViewer } from "./ScanViewer";

function Cifra({ value, numeric, fallbackUnit }: { value: string; numeric: boolean; fallbackUnit: string }) {
  const parts = numeric ? splitNumber(value) : null;
  if (parts) {
    return (
      <div className="valor">
        {parts.num}
        {parts.unit || fallbackUnit ? <em> {parts.unit || fallbackUnit}</em> : null}
      </div>
    );
  }
  return <div className="valor texto">{value}</div>;
}

function Evidencia({ c, packet, field, onScan }: { c: Candidate; packet: CasePacket; field: FieldLedger; onScan: (c: Candidate) => void }) {
  const ev = c.evidence;
  const format = sourceFormat(packet, ev.sourceId);
  const isScan = ev.sourceKind === "scan";
  const extra = [
    ev.page ? `pág. ${ev.page}` : null,
    ev.lineId ? `línea ${ev.lineId}` : null,
    ev.ocrConfidence !== undefined ? `OCR ${ev.ocrConfidence}` : null,
  ].filter(Boolean);
  return (
    <article>
      <div className="meta meta-fuente">
        <span className="meta-nombre" title={sourceName(packet, ev.sourceId)}>{sourceName(packet, ev.sourceId).toUpperCase()}</span>
        <span> · {format}</span>
      </div>
      <Cifra value={c.value} numeric={field.kind === "number"} fallbackUnit={unitFromLabel(field.label)} />
      <p className="localizador mono"><span className="loc-code">{ev.locator}</span>{extra.length ? ` · ${extra.join(" · ")}` : ""}</p>
      {isScan ? <blockquote>{ev.quote}</blockquote> : <code>{ev.quote}</code>}
      <div>
        {ev.verificationNote ? <p className="nota">{ev.verificationNote}</p> : null}
        {isScan ? (
          <button type="button" className="enlace" onClick={() => onScan(c)}>Ver escritura ↗</button>
        ) : null}
      </div>
    </article>
  );
}

type Props = {
  packet: CasePacket;
  field: FieldLedger | null;
  onClose: () => void;
  onReview: (body: ReviewBody) => Promise<ApiClientError | null>;
};

export function RayosX({ packet, field, onClose, onReview }: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [scan, setScan] = useState<Candidate | null>(null);
  const key = field?.fieldKey ?? null;

  useEffect(() => {
    if (key) heading.current?.focus({ preventScroll: true });
    setReviewOpen(false);
    setScan(null);
  }, [key]);

  if (!field) {
    return (
      <aside id="panel-rayosx" className="rayosx vacio" aria-label="Rayos X">
        <div className="meta">EVIDENCIA DEL CAMPO</div>
        <h2>Rayos X</h2>
        <p className="fino">Elige un campo de la hoja para ver de dónde sale su valor.</p>
      </aside>
    );
  }

  const options = selectableCandidates(field);
  const rejected = rejectedCandidates(field);
  const info = statusInfo(field.status);
  const canReview = options.length >= 1 && (options.length >= 2 || field.status !== "supported");
  const cols = Math.min(Math.max(options.length, 1), 2);

  return (
    <aside id="panel-rayosx" className="rayosx abierto" aria-label={`Rayos X: ${field.label}`}>
      <div className="rayosx-top">
        <span className="meta">EVIDENCIA DEL CAMPO</span>
        <button type="button" className="cerrar" onClick={onClose}>Cerrar ×</button>
      </div>
      <h2 ref={heading} tabIndex={-1}>Rayos X</h2>
      <p className="campo-nombre">
        {field.label} · <span className={`chip tono-${info.tone}`}><span aria-hidden="true">{info.symbol}</span> {info.label}</span>
      </p>
      <p className="resumen-campo">{fieldSummary(field.status)}</p>

      {options.length > 0 ? (
        <div className="cols" style={{ ["--n" as string]: cols }}>
          {options.map((c) => <Evidencia key={c.id} c={c} packet={packet} field={field} onScan={setScan} />)}
        </div>
      ) : null}

      {options.length === 0 && (field.blocking || field.status === "unverified") ? (
        <p className="sin-opciones">Ningún candidato está verificado; no hay valor que elegir. Corrige la fuente y reprocesa.</p>
      ) : null}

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
          <button type="button" className="primario" onClick={() => setReviewOpen(true)}>Revisar {field.label}</button>
          <p className="fino">La selección requiere nombre y motivo.{packet.status === "approved" ? " Cambiarla invalida la aprobación." : ""}</p>
        </div>
      ) : null}

      <ReviewDialog
        key={field.fieldKey}
        packet={packet}
        field={field}
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        onSubmit={async (body) => {
          const e = await onReview(body);
          if (!e) setReviewOpen(false);
          return e;
        }}
      />
      {scan ? <ScanViewer src={scanUrl(packet.caseId)} bbox={scan.evidence.bbox} onClose={() => setScan(null)} /> : null}
    </aside>
  );
}
