/**
 * Verificador determinista. La SI (o el lector) solo PROPONE {fieldKey, sourceId, lineId, value}.
 * Aquí el servidor reconstruye la cita desde su propio snapshot y comprueba rótulo, entidad (predio),
 * unidad y valor. Solo este módulo asigna `verified`. Cita literal ≠ verdad jurídica.
 */
import type { Candidate, Evidence, SourceKind } from "@/types/contracts";
import type { Snapshot, SourceRecord } from "@/lib/connectors";
import type { CaseRef } from "./cases";
import { fieldDef, type FieldKey } from "./fields";
import { normCode, normNumber, normText } from "./normalize";

export interface Proposal {
  fieldKey: string;
  sourceId: string;
  lineId: string;
  value: string;
}

export type Verdict = { ok: true; candidate: Candidate } | { ok: false; reason: string };

type Scope = "cliente" | "expediente" | "predio";
const expected = (scope: Scope, ref: CaseRef) => (scope === "cliente" ? ref.clienteId : scope === "expediente" ? ref.folio : ref.clavePredio);

/** Fuentes tabulares: qué columna respalda cada campo y a qué entidad debe pertenecer el registro. */
const STRUCT_RULES: Partial<Record<SourceKind, Partial<Record<FieldKey, { column: string; scope: Scope }>>>> = {
  crm: { titular: { column: "nombre", scope: "cliente" } },
  expedientes: { clave_predio: { column: "clavePredio", scope: "expediente" } },
  catastro: {
    clave_predio: { column: "clave_predio", scope: "predio" },
    superficie_terreno_m2: { column: "superficie_terreno_m2", scope: "predio" },
  },
  pagos: { estado_pago: { column: "estado", scope: "predio" } },
  registro: { folio_registral: { column: "folio", scope: "predio" } },
};

/** Escritura OCR: el rótulo de la línea decide el campo; el predio debe aparecer en la línea cuando aplica. */
const SCAN_RULES: Partial<Record<FieldKey, (text: string) => { value: string; entity: string | null } | null>> = {
  titular: (t) => {
    const m = t.match(/comparece\s+(?:la\s+señora|el\s+señor)\s+(.+?)[,.]?\s*$/i);
    return m ? { value: m[1], entity: null } : null;
  },
  clave_predio: (t) => {
    const m = t.match(/^clave\s+del\s+predio\s*:\s*([A-Z0-9-]+)/i);
    return m ? { value: m[1], entity: m[1] } : null;
  },
  superficie_terreno_m2: (t) => {
    // Exige "terreno" + predio + unidad. "Superficie construida" o un 125 en el domicilio no califican.
    const m = t.match(/superficie\s+del\s+terreno\s+del\s+predio\s+([A-Z0-9-]+)\s*:\s*(\d+(?:[.,]\d+)?)\s*(?:m²|m2|metros\s+cuadrados)\b/i);
    return m ? { value: `${m[2]} m²`, entity: m[1] } : null;
  },
  folio_registral: (t) => {
    const m = t.match(/folio\s+registral\s+del\s+predio\s+([A-Z0-9-]+)\s*:\s*(FR-[A-Z0-9-]+)/i);
    return m ? { value: m[2], entity: m[1] } : null;
  },
};

export function normalizeFor(fieldKey: string, value: string): string | null {
  const kind = fieldDef(fieldKey)?.kind;
  if (kind === "number") return normNumber(value);
  if (kind === "code") return normCode(value);
  return normText(value);
}

export function verify(p: Proposal, snapshots: Snapshot[], ref: CaseRef): Verdict {
  const def = fieldDef(p.fieldKey);
  if (!def) return { ok: false, reason: `campo desconocido ${p.fieldKey}` };
  const snap = snapshots.find((s) => s.summary.id === p.sourceId);
  if (!snap || snap.summary.status !== "ok") return { ok: false, reason: `fuente inexistente o fallida ${p.sourceId}` };
  const rec = snap.records.find((r) => r.lineId === p.lineId);
  if (!rec) return { ok: false, reason: `registro/línea inexistente ${p.sourceId}#${p.lineId}` };
  const proposed = normalizeFor(p.fieldKey, p.value);
  const kind = snap.summary.kind;

  let support: { value: string; entity: string } | null = null;
  let citeKey = "text";
  let failure = "";
  if (kind === "scan") {
    const r = SCAN_RULES[def.key]?.(rec.cells.text?.value ?? "");
    if (!r) failure = `la línea no tiene el rótulo de «${def.label}»`;
    else {
      const entity = r.entity ?? ref.folio; // titular: el documento pertenece al expediente por lista cerrada
      if (r.entity !== null && normCode(r.entity) !== normCode(ref.clavePredio)) failure = `la línea es de otro predio (${r.entity})`;
      else support = { value: r.value, entity };
    }
  } else {
    const rule = STRUCT_RULES[kind]?.[def.key];
    const cell = rule ? rec.cells[rule.column] : undefined;
    if (rule) citeKey = rule.column;
    if (!rule || !cell) failure = `la fuente ${p.sourceId} no respalda «${def.label}»`;
    else if (rec.entity !== expected(rule.scope, ref)) failure = `registro de otra entidad (${rec.entity})`;
    else support = { value: cell.value, entity: rec.entity };
  }

  const cell = rec.cells[citeKey] ?? Object.values(rec.cells)[0];
  if (!cell) return { ok: false, reason: "registro sin contenido citable" };
  const supported = support ? normalizeFor(def.key, support.value) : null;
  if (support && (proposed === null || supported === null || proposed !== supported)) {
    failure = `el valor propuesto «${p.value}» no coincide con la cita («${support.value}»)`;
  }
  const verified = failure === "";
  const evidence: Evidence = {
    sourceId: snap.summary.id,
    sourceKind: kind,
    locator: cell.locator,
    sourceVersion: snap.version,
    quote: cell.quote,
    fieldKey: def.key,
    sameEntityKey: support?.entity ?? (rec.entity || "desconocida"),
    fieldLabel: def.label,
    verified,
    verificationNote: verified ? "Cita reconstruida por el servidor; rótulo, entidad y valor coinciden." : failure,
    lineId: rec.lineId,
    ...(rec.page !== undefined && { page: rec.page }),
    ...(rec.bbox && { bbox: rec.bbox }),
    ...(rec.confidence !== undefined && { ocrConfidence: rec.confidence }),
  };
  return {
    ok: true,
    candidate: {
      id: `${snap.summary.id}:${rec.lineId}:${def.key}`,
      fieldKey: def.key,
      value: verified && support ? support.value : p.value,
      normalizedValue: (verified ? supported : proposed) ?? p.value,
      evidence,
    },
  };
}

/** Propuestas deterministas de las fuentes tabulares: los registros de la entidad del caso. */
export function structuredProposals(snap: Snapshot, ref: CaseRef): Proposal[] {
  const rules = STRUCT_RULES[snap.summary.kind] ?? {};
  const out: Proposal[] = [];
  for (const [fieldKey, rule] of Object.entries(rules)) {
    if (!rule) continue;
    for (const rec of snap.records) {
      const cell = rec.cells[rule.column];
      if (cell && rec.entity === expected(rule.scope, ref)) out.push({ fieldKey, sourceId: snap.summary.id, lineId: rec.lineId, value: cell.value });
    }
  }
  return out;
}

/** Extracción determinista de la escritura (respaldo cuando no hay SI). Pasa por el mismo verificador. */
export function ruleProposalsFromScan(records: SourceRecord[]): Proposal[] {
  const out: Proposal[] = [];
  for (const rec of records) {
    for (const [fieldKey, rule] of Object.entries(SCAN_RULES)) {
      const r = rule?.(rec.cells.text?.value ?? "");
      if (r) out.push({ fieldKey, sourceId: "scan", lineId: rec.lineId, value: r.value });
    }
  }
  return out;
}
