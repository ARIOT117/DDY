import type { Alert, Candidate, CasePacket, CaseStatus, FieldLedger } from "@/types/contracts";
import type { Snapshot } from "@/lib/connectors";
import { FIELDS, fieldDef } from "./fields";
import { normText } from "./normalize";

const sourceName = (snaps: Snapshot[], id: string) => snaps.find((s) => s.summary.id === id)?.summary.name.replace(/\s*\(.*\)$/, "") ?? id;

/** Agrupa candidatos por campo y decide estado. Nunca elige entre valores verificados distintos. */
export function buildLedger(candidates: Candidate[], snaps: Snapshot[], clavePredio: string): { fields: FieldLedger[]; alerts: Alert[] } {
  const fields: FieldLedger[] = [];
  const alerts: Alert[] = [];
  for (const def of FIELDS) {
    const cands = candidates.filter((c) => c.fieldKey === def.key);
    const ok = cands.filter((c) => c.evidence.verified);
    const distinct = [...new Set(ok.map((c) => c.normalizedValue))];
    let f: FieldLedger;
    if (distinct.length === 1) {
      f = { fieldKey: def.key, label: def.label, kind: def.kind, selectedValue: ok[0].value, status: "supported", blocking: false, candidates: cands };
    } else if (distinct.length > 1) {
      f = { fieldKey: def.key, label: def.label, kind: def.kind, selectedValue: null, status: "conflict", blocking: true, candidates: cands };
      const detail = ok.map((c) => `${sourceName(snaps, c.evidence.sourceId)} ${c.value}`).join(" vs ");
      alerts.push({
        id: `conflict:${def.key}`, kind: "conflict", severity: "blocking", fieldKey: def.key, resolved: false,
        message: `${def.label} del predio ${clavePredio}: ${detail}. Requiere decisión humana.`,
      });
    } else {
      const status = cands.length ? "unverified" : "missing";
      f = { fieldKey: def.key, label: def.label, kind: def.kind, selectedValue: null, status, blocking: def.required, candidates: cands };
      alerts.push({
        id: `${status}:${def.key}`, kind: status === "missing" ? "missing" : "ocr_uncertain", severity: def.required ? "blocking" : "warning",
        fieldKey: def.key, resolved: false,
        message: status === "missing"
          ? `${def.label}: ninguna fuente lo respalda${def.required ? "; es obligatorio" : ""}.`
          : `${def.label}: hay propuestas pero ninguna pasó la verificación de cita.`,
      });
    }
    fields.push(f);
    // Propuestas rechazadas junto a un valor respaldado: se avisa, no bloquea.
    if (f.status === "supported" && cands.some((c) => !c.evidence.verified)) {
      alerts.push({ id: `rejected:${def.key}`, kind: "ocr_uncertain", severity: "warning", fieldKey: def.key, resolved: false,
        message: `${def.label}: el verificador rechazó ${cands.filter((c) => !c.evidence.verified).length} propuesta(s) sin respaldo.` });
    }
    const lowOcr = ok.find((c) => c.evidence.sourceKind === "scan" && (c.evidence.ocrConfidence ?? 100) < 70);
    if (lowOcr) {
      alerts.push({ id: `lowocr:${def.key}`, kind: "ocr_uncertain", severity: "warning", fieldKey: def.key, resolved: false,
        message: `${def.label}: lectura OCR con confianza baja (${lowOcr.evidence.ocrConfidence}).` });
    }
  }
  for (const s of snaps.filter((x) => x.summary.status === "failed")) {
    // Bloqueante: sin esta fuente un conflicto podría desaparecer en silencio. Se corrige reprocesando.
    alerts.push({ id: `source:${s.summary.id}`, kind: "source_invalid", severity: "blocking", resolved: false,
      message: `No se pudo leer la fuente ${s.summary.name}; reprocesa el expediente antes de aprobar.` });
  }
  const pago = fields.find((f) => f.fieldKey === "estado_pago")?.selectedValue;
  if (pago && normText(pago).includes("ADEUDO")) {
    alerts.push({ id: "business:pago", kind: "business_warning", severity: "warning", fieldKey: "estado_pago", resolved: false,
      message: `Pago predial: «${pago}» (aviso no bloqueante).` });
  }
  return { fields, alerts };
}

export const blockers = (p: Pick<CasePacket, "fields" | "alerts">) => [
  ...p.fields.filter((f) => f.blocking || (fieldDef(f.fieldKey)?.required && f.selectedValue === null)).map((f) => f.label),
  ...p.alerts.filter((a) => a.severity === "blocking" && !a.resolved && !a.fieldKey).map((a) => a.message),
];

export const statusOf = (p: Pick<CasePacket, "fields" | "alerts" | "approval">): CaseStatus =>
  p.approval ? "approved" : blockers(p).length || p.alerts.some((a) => a.severity === "blocking" && !a.resolved) ? "needs_review" : "ready_to_approve";
