/** Lógica pura de la interfaz (sin React), testeable en Node. */
import type { BBox, Candidate, CasePacket, FieldLedger, FieldStatus } from "@/types/contracts";
import type { ApiClientError } from "@/lib/apiClient";

/** Resultado de una mutación (revisar / aprobar): `discarded` = la hoja cambió mientras se enviaba. */
export type MutationResult = { kind: "ok" } | { kind: "discarded" } | { kind: "error"; error: ApiClientError };

export type Tone = "pino" | "ambar";

/** Única tabla de estados: rótulo, símbolo, tono y resumen (fila, Rayos X y leyenda salen de aquí). */
export const STATUS: Record<FieldStatus, { label: string; symbol: string; tone: Tone; summary: string }> = {
  supported: { label: "Respaldado", symbol: "✓", tone: "pino", summary: "Las fuentes citadas respaldan este valor y el servidor verificó cada cita." },
  human_selected: { label: "Selección humana", symbol: "✓", tone: "pino", summary: "Un revisor eligió este valor entre las propuestas verificadas." },
  human_entered: { label: "Captura humana", symbol: "✎", tone: "pino", summary: "Un revisor capturó este valor a mano." },
  conflict: { label: "Conflicto", symbol: "△", tone: "ambar", summary: "Las fuentes registran valores distintos para el mismo predio." },
  unverified: { label: "No verificado", symbol: "?", tone: "ambar", summary: "Hay propuestas, pero ninguna pasó la verificación contra la fuente." },
  missing: { label: "Sin dato", symbol: "○", tone: "ambar", summary: "Ninguna fuente aporta este dato." },
};

export type BlockerTarget = { fieldKey?: string; text: string; conflict?: boolean };

/** Bloqueos de aprobación con el campo al que apuntan (si lo hay). */
export function blockerTargets(packet: CasePacket): BlockerTarget[] {
  const out: BlockerTarget[] = [];
  for (const f of packet.fields) {
    const noValue = f.selectedValue === null || f.selectedValue.trim() === "";
    if (f.fieldKey === "folio_registral" && noValue && f.status !== "conflict") {
      out.push({ fieldKey: f.fieldKey, text: "Falta el folio registral para aprobar" });
      continue;
    }
    if (!f.blocking) continue;
    if (f.status === "conflict") out.push({ fieldKey: f.fieldKey, text: `Resolver el conflicto de ${f.label}`, conflict: true });
    else if (f.status === "missing") out.push({ fieldKey: f.fieldKey, text: `Falta ${f.label}` });
    else if (f.status === "unverified") out.push({ fieldKey: f.fieldKey, text: `Falta ${f.label} verificado (ninguna propuesta pasó la verificación)` });
    else out.push({ fieldKey: f.fieldKey, text: `Revisar ${f.label}` });
  }
  for (const a of packet.alerts) {
    if (a.severity !== "blocking" || a.resolved) continue;
    if (!a.fieldKey) out.push({ text: a.message });
    else if (!out.some((b) => b.fieldKey === a.fieldKey)) out.push({ fieldKey: a.fieldKey, text: a.message });
  }
  // El servidor manda: si no marca la hoja como lista, el cliente no la da por lista.
  if (out.length === 0 && packet.status === "needs_review") out.push({ text: "El servidor aún no marca la hoja como lista para aprobar" });
  return out;
}

/** Avisos que no repiten un bloqueo ya listado en «Qué impide aprobar». */
export function visibleAlerts(packet: CasePacket): CasePacket["alerts"] {
  const targets = blockerTargets(packet);
  return packet.alerts.filter((a) => {
    if (a.severity !== "blocking" || a.resolved) return true;
    return !targets.some((t) => t.text === a.message || (a.fieldKey !== undefined && t.fieldKey === a.fieldKey));
  });
}

/** Texto de «sin propuestas elegibles», derivado de la evidencia rechazada. */
export function sinOpcionesText(packet: CasePacket, field: FieldLedger): string {
  const ev = rejectedCandidates(field)[0]?.evidence;
  const cierre = "Corrige la fuente y reprocesa.";
  if (!ev) return `Ninguna propuesta está verificada; no hay valor que elegir. ${cierre}`;
  const nombre = sourceName(packet, ev.sourceId).replace(/\s*\([^()]*\)\s*$/, "");
  const donde = ev.lineId ? `${nombre} (línea ${ev.lineId})` : nombre;
  const nota = (ev.verificationNote ?? "la cita no pasó la verificación").replace(/\.\s*$/, "");
  return `${donde}: ${nota}. ${cierre}`;
}

/** Compara folios sin distinguir mayúsculas. */
export const sameFolio = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export type Reciente = { personName: string; folio: string };
export const MAX_RECIENTES = 5;

/** Añade un expediente al frente de «Recientes»: sin duplicados (por folio) y con máximo 5. */
export function addRecent(list: Reciente[], item: Reciente, max = MAX_RECIENTES): Reciente[] {
  return [item, ...list.filter((r) => !sameFolio(r.folio, item.folio))].slice(0, max);
}

/** Lee la lista guardada ignorando lo que no tenga la forma esperada. */
export function parseRecents(raw: string | null): Reciente[] {
  try {
    const v: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(v)) return [];
    return v
      .filter((r): r is Reciente => typeof r?.personName === "string" && typeof r?.folio === "string" && r.personName !== "" && r.folio !== "")
      .slice(0, MAX_RECIENTES);
  } catch {
    return [];
  }
}

/** Cifra de zoom del visor móvil: el recuadro entra entero (con 24 px de aire), entre 1× y 2×. */
export function visorZoom(lienzoW: number, bboxW: number, naturalW: number, pad = 5): number {
  if (lienzoW <= 0 || naturalW <= 0) return 2;
  const recuadro = bboxW * (lienzoW / naturalW) + 2 * pad;
  return Math.max(1, Math.min(2, lienzoW / (recuadro + 24)));
}

/** Formato de la fuente para personas («PNG+OCR» → «Imagen leída (OCR)»). */
export function formatLabel(format: string): string {
  if (format === "PNG+OCR") return "Imagen leída (OCR)";
  if (format === "CSV") return "Tabla";
  return format;
}

/** El sufijo «(borrador)» no aplica a una hoja aprobada. */
export function titleForStatus(name: string, status: CasePacket["status"]): string {
  return status === "approved" ? name.replace(/\(borrador\)/i, "(aprobada)") : name;
}

/** Qué hacer con un resultado de mutación que llegó tarde (otra búsqueda/preparación pasó entretanto). */
export function discardAction(
  shown: { caseId: string; revisionId: string } | null,
  started: { caseId: string; revisionId: string },
  busy: boolean,
): "reload" | "notice" | "none" {
  if (!shown || shown.caseId !== started.caseId) return "none";
  return busy || shown.revisionId !== started.revisionId ? "notice" : "reload";
}

/** Segundos transcurridos como m:ss («0:07», «1:05»). */
export function formatElapsed(seconds: number): string {
  const s = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/** Hora local HH:MM de una fecha ISO (vacío si no es válida). */
export function formatClock(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** Hora de una resolución: «09:05» si es de hoy; «4 mar 09:05» si no (vacío si la fecha no es válida). */
export function formatResolutionTime(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const hora = formatClock(iso);
  const hoy = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  return hoy ? hora : `${d.getDate()} ${MESES[d.getMonth()]} ${hora}`;
}

export type CaseUrl = { name: string | null; folio: string | null; fieldKey: string | null; liso: boolean };

/** Lee el expediente de la URL: ?nombre=…&folio=…[&fondo=liso]#campo=<fieldKey>. */
export function readCaseUrl(search: string, hash: string): CaseUrl {
  const q = new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
  const name = (q.get("nombre") ?? "").trim();
  const folio = (q.get("folio") ?? "").trim();
  let fieldKey: string | null = null;
  const m = /^#?campo=(.*)$/.exec(hash);
  if (m && m[1]) {
    try { fieldKey = decodeURIComponent(m[1]) || null; } catch { fieldKey = null; }
  }
  return { name: name || null, folio: folio || null, fieldKey, liso: q.get("fondo") === "liso" };
}

/** URL de un expediente preparado; conserva ?fondo=liso si se pide. */
export function caseUrl(name: string, folio: string, fieldKey?: string | null, liso = false): string {
  const parts = [`nombre=${encodeURIComponent(name)}`, `folio=${encodeURIComponent(folio)}`];
  if (liso) parts.push("fondo=liso");
  return `/?${parts.join("&")}${fieldKey ? `#campo=${encodeURIComponent(fieldKey)}` : ""}`;
}

/** URL sin expediente: el Inicio («/») o, con `base`, el buscador («/buscar»). */
export function homeUrl(liso = false, base = "/"): string {
  return liso ? `${base}?fondo=liso` : base;
}

export function validateReviewer(v: string): string | undefined {
  return v.trim().length >= 2 ? undefined : "Escribe el nombre del revisor (mínimo 2 caracteres).";
}

export function validateReview(input: { reviewer: string; reason: string }): { reviewer?: string; reason?: string } {
  const errors: { reviewer?: string; reason?: string } = {};
  const reviewer = validateReviewer(input.reviewer);
  if (reviewer) errors.reviewer = reviewer;
  if (input.reason.trim().length < 3) errors.reason = "Escribe el motivo de la decisión (mínimo 3 caracteres).";
  return errors;
}

/** Validación de la búsqueda (solo espacios cuenta como vacío). */
export function validateSearch(name: string, folio: string): { name?: string; folio?: string } {
  const errors: { name?: string; folio?: string } = {};
  if (name.trim() === "") errors.name = "Escribe el nombre del titular.";
  if (folio.trim() === "") errors.folio = "Escribe el folio del expediente.";
  return errors;
}

/** Clave del campo siguiente (+1) o anterior (-1) con vuelta; sin campo activo: primero / último. */
export function adjacentFieldKey(keys: string[], current: string | null, dir: 1 | -1): string | null {
  if (keys.length === 0) return null;
  const i = current === null ? -1 : keys.indexOf(current);
  if (i === -1) return dir === 1 ? keys[0] : keys[keys.length - 1];
  return keys[(i + dir + keys.length) % keys.length];
}

export function selectableCandidates(field: FieldLedger): Candidate[] {
  return field.candidates.filter((c) => c.evidence.verified === true && c.fieldKey === field.fieldKey);
}

export function rejectedCandidates(field: FieldLedger): Candidate[] {
  return field.candidates.filter((c) => c.evidence.verified === false && c.fieldKey === field.fieldKey);
}

/** El botón «Revisar» solo tiene sentido si hay algo que decidir. */
export function canReviewField(field: FieldLedger, options: Candidate[]): boolean {
  if (new Set(options.map((c) => c.value)).size >= 2) return true;
  return options.length >= 1 && field.status !== "supported" && field.status !== "human_selected";
}

export function scaleBBox(
  bbox: BBox,
  naturalW: number,
  naturalH: number,
  renderedW: number,
  renderedH: number,
  pad = 0,
): { left: number; top: number; width: number; height: number } {
  if (naturalW <= 0 || naturalH <= 0) return { left: 0, top: 0, width: 0, height: 0 };
  const sx = renderedW / naturalW;
  const sy = renderedH / naturalH;
  return { left: bbox.x * sx - pad, top: bbox.y * sy - pad, width: bbox.w * sx + 2 * pad, height: bbox.h * sy + 2 * pad };
}

export function sourceName(packet: CasePacket, sourceId: string): string {
  return packet.sources.find((s) => s.id === sourceId)?.name ?? sourceId;
}

export function sourceFormat(packet: CasePacket, sourceId: string): string {
  return formatLabel(packet.sources.find((s) => s.id === sourceId)?.format ?? "");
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

/**
 * Valores de un campo numérico en conflicto, con su unidad. Si las unidades difieren
 * (120 m² / 0.0125 ha) cada valor lleva la suya; si no, una sola unidad compartida.
 */
export function conflictParts(field: FieldLedger): { parts: { num: string; unit: string }[]; sharedUnit: string } | null {
  if (field.selectedValue !== null || field.status !== "conflict" || field.kind !== "number") return null;
  const vals = uniqueValues(selectableCandidates(field));
  if (vals.length === 0) return null;
  const split = vals.flatMap((v) => splitNumber(v) ?? []);
  if (split.length !== vals.length) return null;
  // Unidad efectiva de cada propuesta: la suya o, si no la trae, la del rótulo.
  const labelUnit = unitFromLabel(field.label);
  const eff = split.map((p) => ({ num: p.num, unit: p.unit || labelUnit }));
  const units = new Set(eff.map((p) => p.unit).filter((u) => u));
  if (units.size > 1) return { parts: eff, sharedUnit: "" };
  return { parts: eff.map((p) => ({ num: p.num, unit: "" })), sharedUnit: [...units][0] ?? "" };
}

/** Valor para mostrar en la fila del campo. */
export function formatValue(field: FieldLedger): string {
  if (field.selectedValue !== null && field.selectedValue.trim() !== "") return displayValue(field, field.selectedValue);
  if (field.status === "conflict") {
    const cp = conflictParts(field);
    if (cp) {
      if (cp.sharedUnit === "") return cp.parts.map((p) => `${p.num}${p.unit ? ` ${p.unit}` : ""}`).join(" o ");
      return `${cp.parts.map((p) => p.num).join(" o ")} ${cp.sharedUnit}`;
    }
    const vals = uniqueValues(selectableCandidates(field));
    if (vals.length > 0) return vals.join(" o ");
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

/** «Ficha de trámite predial» → título con énfasis; cualquier otro nombre (p. ej. con «(borrador)») se muestra tal cual. */
export function splitTitle(name: string): { head: string; em: string; rest: string } | null {
  const m = /^(Ficha de trámite)\s+(predial)\.?(?:\s+(\([^()]+\)))?$/i.exec(name.trim());
  return m ? { head: m[1], em: m[2], rest: m[3] ?? "" } : null;
}
