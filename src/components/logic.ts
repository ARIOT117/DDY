/** Lógica pura de la interfaz (sin React), testeable en Node. */
import type { BBox, Candidate, CasePacket, FieldLedger, FieldStatus } from "@/types/contracts";

export type Tone = "pino" | "ambar";

export function statusInfo(status: FieldStatus): { label: string; symbol: string; tone: Tone } {
  switch (status) {
    case "supported": return { label: "Respaldado", symbol: "✓", tone: "pino" };
    case "conflict": return { label: "Conflicto", symbol: "△", tone: "ambar" };
    case "missing": return { label: "Sin dato", symbol: "○", tone: "ambar" };
    case "unverified": return { label: "No verificado", symbol: "?", tone: "ambar" };
    case "human_selected": return { label: "Selección humana", symbol: "✓", tone: "pino" };
    case "human_entered": return { label: "Captura humana", symbol: "✎", tone: "pino" };
  }
}

export function approvalBlockers(packet: CasePacket): string[] {
  const out: string[] = [];
  for (const f of packet.fields) {
    const noValue = f.selectedValue === null || f.selectedValue.trim() === "";
    if (f.fieldKey === "folio_registral" && noValue && f.status !== "conflict") {
      out.push("Falta el folio registral para aprobar");
      continue;
    }
    if (!f.blocking) continue;
    if (f.status === "conflict") out.push(`Resolver el conflicto de ${f.label}`);
    else if (f.status === "missing") out.push(`Falta ${f.label}`);
    else if (f.status === "unverified") out.push(`Falta ${f.label} verificado (ninguna propuesta pasó la verificación)`);
    else out.push(`Revisar ${f.label}`);
  }
  for (const a of packet.alerts) {
    if (a.severity === "blocking" && !a.resolved && !a.fieldKey) out.push(a.message);
  }
  return out;
}

export function isValidReviewer(v: string): boolean {
  return v.trim().length >= 2;
}

export function validateReview(input: { reviewer: string; reason: string }): { reviewer?: string; reason?: string } {
  const errors: { reviewer?: string; reason?: string } = {};
  if (input.reviewer.trim().length < 2) errors.reviewer = "Escribe el nombre del revisor (mínimo 2 caracteres).";
  if (input.reason.trim().length < 3) errors.reason = "Escribe el motivo de la decisión (mínimo 3 caracteres).";
  return errors;
}

export function selectableCandidates(field: FieldLedger): Candidate[] {
  return field.candidates.filter((c) => c.evidence.verified === true && c.fieldKey === field.fieldKey);
}

export function rejectedCandidates(field: FieldLedger): Candidate[] {
  return field.candidates.filter((c) => c.evidence.verified === false);
}

export function scaleBBox(
  bbox: BBox,
  naturalW: number,
  naturalH: number,
  renderedW: number,
  renderedH: number,
): { left: number; top: number; width: number; height: number } {
  if (naturalW <= 0 || naturalH <= 0) return { left: 0, top: 0, width: 0, height: 0 };
  const sx = renderedW / naturalW;
  const sy = renderedH / naturalH;
  return { left: bbox.x * sx, top: bbox.y * sy, width: bbox.w * sx, height: bbox.h * sy };
}

export function sourceName(packet: CasePacket, sourceId: string): string {
  return packet.sources.find((s) => s.id === sourceId)?.name ?? sourceId;
}

export function sourceFormat(packet: CasePacket, sourceId: string): string {
  return packet.sources.find((s) => s.id === sourceId)?.format ?? "";
}

/** Separa «125.00 m²» en número y unidad. */
export function splitNumber(value: string): { num: string; unit: string } | null {
  const m = /^\s*(-?\d[\d.,]*)\s*(.*?)\s*$/.exec(value);
  return m ? { num: m[1], unit: m[2] } : null;
}

/** Unidad entre paréntesis al final del rótulo, p. ej. «Superficie (m²)» → «m²». Solo presentación. */
export function unitFromLabel(label: string): string {
  const m = /\(([^()]+)\)\s*$/.exec(label);
  return m ? m[1].trim() : "";
}

/** Valor para mostrar: en campos numéricos sin unidad, agrega la del rótulo (no cambia el valor real). */
export function displayValue(field: FieldLedger, value: string): string {
  if (field.kind !== "number") return value;
  const parts = splitNumber(value);
  if (!parts || parts.unit) return value;
  const unit = unitFromLabel(field.label);
  return unit ? `${value.trim()} ${unit}` : value;
}

export function uniqueValues(candidates: Candidate[]): string[] {
  return [...new Set(candidates.map((c) => c.value))];
}

/** Valor para mostrar en la fila del campo. */
export function formatValue(field: FieldLedger): string {
  if (field.selectedValue !== null && field.selectedValue.trim() !== "") return displayValue(field, field.selectedValue);
  if (field.status === "conflict") {
    const vals = uniqueValues(selectableCandidates(field));
    if (vals.length > 0) {
      const parts = vals.map((v) => splitNumber(v));
      if (field.kind === "number" && parts.every(Boolean)) {
        const unit = parts.map((p) => p!.unit).find((u) => u) ?? unitFromLabel(field.label);
        return `${parts.map((p) => p!.num).join(" o ")}${unit ? ` ${unit}` : ""}`;
      }
      return vals.join(" o ");
    }
  }
  return "—";
}

export function caseStatusText(packet: CasePacket): string {
  switch (packet.status) {
    case "needs_review": return "Requiere revisión";
    case "ready_to_approve": return "Lista para aprobar";
    case "approved": {
      const a = packet.approval;
      if (!a) return "Aprobada";
      return `Aprobada por ${a.reviewer} · ${formatDate(a.approvedAt)}`;
    }
  }
}

export function formatDate(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" });
}

export function shortRevision(revisionId: string): string {
  return revisionId.replace(/^rev-/, "").slice(0, 8);
}

export function fieldSummary(status: FieldStatus): string {
  switch (status) {
    case "conflict": return "Las fuentes registran valores distintos para el mismo predio.";
    case "supported": return "Las fuentes citadas respaldan este valor y el servidor verificó cada cita.";
    case "missing": return "Ninguna fuente aporta este dato.";
    case "unverified": return "Hay propuestas, pero ninguna pasó la verificación contra la fuente.";
    case "human_selected": return "Un revisor eligió este valor entre las propuestas verificadas.";
    case "human_entered": return "Un revisor capturó este valor a mano.";
  }
}
