import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import {
  API_ROUTES,
  type ApiErrorCode,
  type ApproveBody,
  type CasePacket,
  type OcrExecution,
  type PrepareBody,
  type ReviewBody,
  type SourceSummary,
} from "@/types/contracts";
import { hash, readStructured, STRUCTURED, type Snapshot, type SourceRecord } from "@/lib/connectors";
import { ocrPng, type OcrLine, type OcrResult } from "@/lib/ocr/tesseract";
import { extractFromScan } from "@/lib/si";
import { loadCase, loadOcrCache, saveCase, saveOcrCache, withCaseLock } from "@/lib/store";
import { buildDocx } from "@/lib/docx/build";
import { resolveCase, scanPath, type CaseRef } from "./cases";
import { blockers, buildLedger, statusOf } from "./reconcile";
import { structuredProposals, verify } from "./verify";

export class ApiFail extends Error {
  constructor(readonly status: number, readonly code: ApiErrorCode, message: string) {
    super(message);
  }
}

const NOT_FOUND = () => new ApiFail(404, "NOT_FOUND", "No existe un expediente con ese nombre y folio.");
const newRevision = () => `rev-${randomUUID()}`;

interface ScanRead {
  snapshot: Snapshot;
  ocr: OcrExecution;
}

/** Lee el PNG permitido y le corre OCR real; si Tesseract falla, reutiliza un OCR real previo rotulado «cached». */
async function readScan(ref: CaseRef): Promise<ScanRead> {
  const file = scanPath(ref);
  const t0 = Date.now();
  const summary = (status: "ok" | "failed", origin: "ocr_live" | "ocr_cached"): SourceSummary => ({
    id: "scan", kind: "scan", name: "Escritura ficticia escaneada (documento sintético)", format: "PNG+OCR", simulated: true,
    locator: `fixtures/scans/${ref.scanFile ?? "—"}`, status, readMs: Date.now() - t0, origin,
  });
  const failed = (note: string): ScanRead => ({
    snapshot: { summary: summary("failed", "ocr_live"), version: "unavailable", records: [] },
    ocr: { mode: "live", engine: "tesseract", note },
  });
  if (!file) return failed("El expediente no tiene escritura escaneada.");
  let bytes: Buffer;
  try {
    bytes = await readFile(file);
  } catch {
    return failed("No se pudo leer la escritura escaneada.");
  }
  const version = hash(bytes);
  const toRecords = (lines: OcrLine[]): SourceRecord[] =>
    lines.map((l) => ({
      lineId: l.lineId, entity: "", page: 1, bbox: l.bbox, confidence: l.confidence,
      cells: { text: { value: l.text, quote: l.text, locator: `scans/${ref.scanFile}#pag=1#linea=${l.lineId}` } },
    }));
  try {
    const r = await ocrPng(file);
    await saveOcrCache(ref.caseId, { version, result: r, at: new Date().toISOString() });
    return {
      snapshot: { summary: summary("ok", "ocr_live"), version, records: toRecords(r.lines) },
      ocr: { mode: "live", engine: r.engine, language: r.language, latencyMs: r.latencyMs, meanConfidence: r.meanConfidence,
        note: "OCR ejecutado en esta preparación sobre el PNG sintético." },
    };
  } catch {
    const cache = await loadOcrCache<{ version: string; result: OcrResult; at: string }>(ref.caseId);
    if (!cache || cache.version !== version) return failed("OCR no disponible y no hay resultado previo de esta imagen.");
    return {
      snapshot: { summary: summary("ok", "ocr_cached"), version, records: toRecords(cache.result.lines) },
      ocr: { mode: "cached", engine: cache.result.engine, language: cache.result.language, meanConfidence: cache.result.meanConfidence,
        note: `OCR no disponible ahora; se reutiliza el OCR real del ${cache.at}.` },
    };
  }
}

export async function readAll(ref: CaseRef) {
  const [structured, scan] = await Promise.all([Promise.all(STRUCTURED.map(readStructured)), readScan(ref)]);
  const snapshots = [...structured, scan.snapshot];
  const fingerprint = hash(snapshots.map((s) => `${s.summary.id}:${s.version}`).join("|"));
  return { snapshots, scan, fingerprint };
}

/** Construye un CasePacket nuevo desde las fuentes. Sin respuestas codificadas: todo sale de los fixtures. */
export async function buildPacket(ref: CaseRef, pre?: Awaited<ReturnType<typeof readAll>>): Promise<{ packet: CasePacket; fingerprint: string }> {
  const { snapshots, scan, fingerprint } = pre ?? (await readAll(ref));
  const si = await extractFromScan(scan.snapshot.records);
  const proposals = [...snapshots.filter((s) => s.summary.kind !== "scan").flatMap((s) => structuredProposals(s, ref)), ...si.proposals];
  const verdicts = proposals.map((p) => verify(p, snapshots, ref));
  const rejected = verdicts.filter((v) => !v.ok).length;
  // Una propuesta repetida (misma fuente/línea/campo) cuenta una vez.
  const candidates = [...new Map(verdicts.flatMap((v) => (v.ok ? [[v.candidate.id, v.candidate] as const] : []))).values()];
  const { fields, alerts } = buildLedger(candidates, snapshots, ref.clavePredio);
  const siExecution = rejected ? { ...si.execution, note: `${si.execution.note} ${rejected} propuesta(s) apuntaban a líneas o fuentes inexistentes y se descartaron.` } : si.execution;
  const base = { fields, alerts, approval: undefined };
  const packet: CasePacket = {
    caseId: ref.caseId, folio: ref.folio, personName: ref.personName, templateName: ref.templateName,
    revisionId: newRevision(), status: statusOf(base), siExecution, ocrExecution: scan.ocr,
    scanImageUrl: API_ROUTES.scan(ref.caseId), sources: snapshots.map((s) => s.summary), fields, alerts,
  };
  return { packet, fingerprint };
}

const hasHumanWork = (p: CasePacket) => !!p.approval || p.fields.some((f) => f.resolution);

export async function search(name: string, folio: string) {
  const ref = await resolveCase(name, folio);
  return { cases: ref ? [{ caseId: ref.caseId, folio: ref.folio, personName: ref.personName, templateName: ref.templateName }] : [] };
}

export async function prepare(caseId: string, body: PrepareBody): Promise<CasePacket> {
  const ref = await resolveCase(body.personName, body.folio);
  if (!ref || ref.caseId !== caseId) throw NOT_FOUND();
  return withCaseLock(ref.caseId, async () => {
    const existing = await loadCase(ref.caseId);
    // Sin `force`, nunca se pisa el trabajo del revisor (doble clic / recarga devuelven lo guardado).
    if (existing && !body.force && hasHumanWork(existing.packet)) return existing.packet;
    const pre = await readAll(ref);
    if (existing && !body.force && existing.fingerprint === pre.fingerprint) return existing.packet;
    const next = await buildPacket(ref, pre);
    await saveCase(next, existing ? (body.force ? "reprocess_forced" : "reprocess_sources_changed") : "prepare");
    return next.packet;
  });
}

async function mutate(caseId: string, revisionId: string, fn: (p: CasePacket) => { packet: CasePacket; event: string; actor?: string }) {
  return withCaseLock(caseId, async () => {
    const state = await loadCase(caseId);
    if (!state) throw new ApiFail(404, "NOT_FOUND", "Expediente no preparado.");
    if (state.packet.revisionId !== revisionId) throw new ApiFail(409, "STALE_REVISION", "La revisión cambió; recarga el expediente antes de continuar.");
    const r = fn(structuredClone(state.packet));
    if (r.event !== "noop") await saveCase({ fingerprint: state.fingerprint, packet: r.packet }, r.event, r.actor);
    return r.packet;
  });
}

export async function review(caseId: string, body: ReviewBody): Promise<CasePacket> {
  if (body.reason.trim().length < 3) throw new ApiFail(400, "INVALID_INPUT", "El motivo debe tener al menos 3 caracteres.");
  if (body.reviewer.trim().length < 2) throw new ApiFail(400, "INVALID_INPUT", "El nombre del revisor debe tener al menos 2 caracteres.");
  return mutate(caseId, body.revisionId, (p) => {
    const field = p.fields.find((f) => f.fieldKey === body.fieldKey);
    const cand = field?.candidates.find((c) => c.id === body.selectedCandidateId);
    if (!field || !cand || cand.fieldKey !== field.fieldKey || !cand.evidence.verified) {
      throw new ApiFail(422, "INVALID_CANDIDATE", "Solo se puede elegir un candidato verificado de ese mismo campo.");
    }
    field.resolution = {
      selectedCandidateId: cand.id, previousValue: field.selectedValue, finalValue: cand.value,
      reason: body.reason.trim(), reviewer: body.reviewer.trim(), at: new Date().toISOString(),
    };
    field.status = "human_selected";
    field.selectedValue = cand.value;
    field.blocking = false;
    for (const a of p.alerts) if (a.fieldKey === field.fieldKey && a.severity === "blocking") a.resolved = true;
    // Cualquier edición crea revisión nueva e invalida la aprobación previa.
    p.revisionId = newRevision();
    p.approval = undefined;
    p.status = statusOf(p);
    return { packet: p, event: "review", actor: body.reviewer.trim() };
  });
}

export async function approve(caseId: string, body: ApproveBody): Promise<CasePacket> {
  if (body.reviewer.trim().length < 2) throw new ApiFail(400, "INVALID_INPUT", "El nombre del revisor debe tener al menos 2 caracteres.");
  return mutate(caseId, body.revisionId, (p) => {
    if (p.approval) return { packet: p, event: "noop" };
    const b = blockers(p);
    if (b.length || statusOf(p) !== "ready_to_approve") throw new ApiFail(409, "BLOCKED", `No se puede aprobar: pendiente ${b.join("; ") || "revisión"}.`);
    p.approval = { reviewer: body.reviewer.trim(), approvedAt: new Date().toISOString(), revisionId: p.revisionId };
    p.status = "approved";
    return { packet: p, event: "approve", actor: body.reviewer.trim() };
  });
}

export async function exportDocx(caseId: string, revisionId: string): Promise<{ bytes: Buffer; filename: string }> {
  const state = await loadCase(caseId);
  if (!state) throw new ApiFail(404, "NOT_FOUND", "Expediente no preparado.");
  const p = state.packet;
  if (p.revisionId !== revisionId) throw new ApiFail(409, "STALE_REVISION", "La revisión cambió; recarga el expediente antes de exportar.");
  if (p.status !== "approved" || p.approval?.revisionId !== p.revisionId) throw new ApiFail(409, "NOT_APPROVED", "La revisión vigente no está aprobada.");
  const filename = `TRAZA_${p.caseId}_${p.revisionId.slice(4, 12)}.docx`.replace(/[^A-Za-z0-9_.-]/g, "_");
  return { bytes: await buildDocx(p), filename };
}
