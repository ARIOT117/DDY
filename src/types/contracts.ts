/**
 * TRAZA — contrato compartido CONGELADO (fuente única de verdad de tipos).
 * Cambios: Dev A propone,
 * commit en main y Dev B hace pull/rebase. Nunca cambios silenciosos.
 *
 * API fija (Dev A implementa, Dev B consume):
 *   1. GET  /api/cases?name=&folio=      → 200 CaseSearchResponse (cases:[] si el par no coincide)
 *   2. POST /api/cases/[id]/prepare      PrepareBody  → 200 CasePacket | 404 | 409 CONFIRM_REQUIRED
 *   3. GET  /api/cases/[id]/scan         → image/png sintético | 404
 *   4. POST /api/cases/[id]/review       ReviewBody   → 200 CasePacket | 409 STALE_REVISION | 422
 *   5. POST /api/cases/[id]/approve      ApproveBody  → 200 CasePacket | 409 (bloqueo/obsoleta/faltante)
 *   6. POST /api/cases/[id]/export       ExportBody   → bytes DOCX | 409 NOT_APPROVED/STALE_REVISION
 * Errores: ApiError {error:{code,message}} sin detalles sensibles.
 *
 * Regla: `verified`, `status`, `blocking`, `approval` los calcula SOLO el servidor.
 * Los cuerpos HTTP son `.strict()`: un navegador que mande `verified` o `status` recibe 400.
 */
import { z } from "zod";

// ───────────────────────── Primitivas ─────────────────────────

const NonEmpty = z.string().trim().min(1);
const IsoDate = z.string().datetime({ offset: true });
/** Folio de entrada: permisivo para poder responder 404 a EXP-999, pero sin rutas ni espacios. */
export const FolioInputSchema = z.string().trim().min(1).max(32).regex(/^[A-Za-z0-9-]+$/, "folio inválido");
export const PersonNameInputSchema = z.string().trim().min(1).max(120);
const ReviewerSchema = z.string().trim().min(1).max(80);

// ───────────────────────── Fuentes ─────────────────────────

export const SourceKindSchema = z.enum(["crm", "expedientes", "catastro", "pagos", "registro", "scan", "manual"]);
export type SourceKind = z.infer<typeof SourceKindSchema>;

export const SourceFormatSchema = z.enum(["JSON", "CSV", "XML", "PNG+OCR"]);
export type SourceFormat = z.infer<typeof SourceFormatSchema>;

export const OcrOriginSchema = z.enum(["ocr_live", "ocr_cached"]);
export type OcrOrigin = z.infer<typeof OcrOriginSchema>;

export const SourceSummarySchema = z
  .object({
    id: NonEmpty,
    kind: SourceKindSchema,
    name: NonEmpty,
    format: SourceFormatSchema,
    /** Toda fuente del MVP es sintética; nunca aparentar conexión real. */
    simulated: z.literal(true),
    /** p.ej. "fixtures/catastro.csv" */
    locator: NonEmpty,
    status: z.enum(["ok", "failed"]),
    readMs: z.number().nonnegative(),
    origin: OcrOriginSchema.optional(),
  })
  .strict()
  .refine((s) => (s.kind === "scan") === (s.origin !== undefined), {
    message: "origin es obligatorio en fuentes scan y prohibido en las demás",
    path: ["origin"],
  });
export type SourceSummary = z.infer<typeof SourceSummarySchema>;

// ───────────────────────── Evidencia y candidatos ─────────────────────────

export const BBoxSchema = z
  .object({ x: z.number().nonnegative(), y: z.number().nonnegative(), w: z.number().positive(), h: z.number().positive() })
  .strict();
export type BBox = z.infer<typeof BBoxSchema>;

export const EvidenceSchema = z
  .object({
    sourceId: NonEmpty,
    sourceKind: SourceKindSchema,
    /** Procedencia canónica, p.ej. "catastro.csv#fila=2#columna=superficie_terreno_m2" */
    locator: NonEmpty,
    /** Hash o versión del snapshot de la fuente leída; cambia si cambia el fixture. */
    sourceVersion: NonEmpty,
    /** Cita reconstruida por el servidor desde la fuente original, no texto del modelo. */
    quote: NonEmpty,
    fieldKey: NonEmpty,
    /** Entidad a la que pertenece el dato (p.ej. clave de predio); evita citas de otro predio. */
    sameEntityKey: NonEmpty,
    fieldLabel: NonEmpty,
    /** Solo el servidor lo calcula. Cita literal ≠ verdad jurídica. */
    verified: z.boolean(),
    verificationNote: z.string().optional(),
    lineId: z.string().optional(),
    page: z.number().int().positive().optional(),
    bbox: BBoxSchema.optional(),
    /** Confianza OCR 0–100 (escala nativa de Tesseract). */
    ocrConfidence: z.number().min(0).max(100).optional(),
  })
  .strict();
export type Evidence = z.infer<typeof EvidenceSchema>;

export const CandidateSchema = z
  .object({
    id: NonEmpty,
    fieldKey: NonEmpty,
    value: z.string(),
    normalizedValue: z.string(),
    evidence: EvidenceSchema,
  })
  .strict()
  .refine((c) => c.evidence.fieldKey === c.fieldKey, {
    message: "la evidencia debe pertenecer al mismo campo que el candidato",
    path: ["evidence", "fieldKey"],
  });
export type Candidate = z.infer<typeof CandidateSchema>;

// ───────────────────────── Campos y resolución ─────────────────────────

export const FieldKindSchema = z.enum(["number", "code", "text", "date"]);
export type FieldKind = z.infer<typeof FieldKindSchema>;

export const FieldStatusSchema = z.enum(["supported", "conflict", "missing", "unverified", "human_selected", "human_entered"]);
export type FieldStatus = z.infer<typeof FieldStatusSchema>;

export const ResolutionSchema = z
  .object({
    selectedCandidateId: NonEmpty.optional(),
    /** Valor manual sin evidencia documental (P1). Se distingue de human_selected. */
    enteredValue: NonEmpty.optional(),
    previousValue: z.string().nullable().optional(),
    finalValue: NonEmpty,
    reason: NonEmpty,
    reviewer: ReviewerSchema,
    at: IsoDate,
  })
  .strict()
  .refine((r) => (r.selectedCandidateId === undefined) !== (r.enteredValue === undefined), {
    message: "exactamente uno de selectedCandidateId o enteredValue",
  });
export type Resolution = z.infer<typeof ResolutionSchema>;

export const FieldLedgerSchema = z
  .object({
    fieldKey: NonEmpty,
    label: NonEmpty,
    kind: FieldKindSchema,
    selectedValue: z.string().nullable(),
    status: FieldStatusSchema,
    blocking: z.boolean(),
    candidates: z.array(CandidateSchema),
    resolution: ResolutionSchema.optional(),
  })
  .strict()
  .superRefine((f, ctx) => {
    const human = f.status === "human_selected" || f.status === "human_entered";
    if (human !== (f.resolution !== undefined)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "resolution existe si y solo si el estado es human_*", path: ["resolution"] });
    }
    if (f.status === "human_selected" && !f.candidates.some((c) => c.id === f.resolution?.selectedCandidateId)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "human_selected debe apuntar a un candidato existente", path: ["resolution"] });
    }
    if (f.status === "conflict" && (f.selectedValue !== null || f.candidates.length < 2)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "conflicto: sin valor elegido y con ≥2 candidatos", path: ["status"] });
    }
    if (f.status === "missing" && f.selectedValue !== null) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "missing no lleva valor", path: ["selectedValue"] });
    }
    if (f.candidates.some((c) => c.fieldKey !== f.fieldKey)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "candidato de otro campo", path: ["candidates"] });
    }
  });
export type FieldLedger = z.infer<typeof FieldLedgerSchema>;

// ───────────────────────── Alertas ─────────────────────────

export const AlertSchema = z
  .object({
    id: NonEmpty,
    kind: z.enum(["conflict", "missing", "source_invalid", "ocr_uncertain", "business_warning"]),
    severity: z.enum(["blocking", "warning"]),
    fieldKey: NonEmpty.optional(),
    message: NonEmpty,
    resolved: z.boolean(),
  })
  .strict();
export type Alert = z.infer<typeof AlertSchema>;

// ───────────────────────── Ejecución SI / OCR ─────────────────────────

export const SiModeSchema = z.enum(["live_si", "local_si", "deterministic_fallback"]);
export type SiMode = z.infer<typeof SiModeSchema>;

export const SiExecutionSchema = z
  .object({
    mode: SiModeSchema,
    /** true solo si la respuesta real del proveedor se usó para proponer candidatos. */
    usedForExtraction: z.boolean(),
    responseStatus: z.enum(["used", "rejected", "not_executed"]),
    modelName: z.string().optional(),
    latencyMs: z.number().nonnegative().optional(),
    note: NonEmpty,
  })
  .strict()
  .superRefine((s, ctx) => {
    if (s.usedForExtraction !== (s.responseStatus === "used")) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "usedForExtraction ⇔ responseStatus=used", path: ["usedForExtraction"] });
    }
    // Honestidad: el fallback nunca se presenta como SI efectiva.
    if (s.mode === "deterministic_fallback" && (s.usedForExtraction || s.responseStatus !== "not_executed" || s.modelName)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "deterministic_fallback no ejecuta ni usa modelo", path: ["mode"] });
    }
    if (s.mode !== "deterministic_fallback" && s.responseStatus !== "not_executed" && !s.modelName) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "una ejecución SI real declara modelName", path: ["modelName"] });
    }
  });
export type SiExecution = z.infer<typeof SiExecutionSchema>;

export const OcrExecutionSchema = z
  .object({
    /** live = OCR corrido en esta preparación; cached = resultado previo de OCR real reutilizado. */
    mode: z.enum(["live", "cached"]),
    engine: NonEmpty,
    language: z.string().optional(),
    latencyMs: z.number().nonnegative().optional(),
    meanConfidence: z.number().min(0).max(100).optional(),
    note: NonEmpty,
  })
  .strict();
export type OcrExecution = z.infer<typeof OcrExecutionSchema>;

// ───────────────────────── Aprobación y expediente ─────────────────────────

export const ApprovalSchema = z
  .object({ reviewer: ReviewerSchema, approvedAt: IsoDate, revisionId: NonEmpty })
  .strict();
export type Approval = z.infer<typeof ApprovalSchema>;

export const CaseStatusSchema = z.enum(["needs_review", "ready_to_approve", "approved"]);
export type CaseStatus = z.infer<typeof CaseStatusSchema>;

export const CasePacketSchema = z
  .object({
    caseId: NonEmpty,
    folio: NonEmpty,
    personName: NonEmpty,
    templateName: NonEmpty,
    /** Inmutable por versión; cualquier edición genera uno nuevo e invalida la aprobación. */
    revisionId: NonEmpty,
    status: CaseStatusSchema,
    siExecution: SiExecutionSchema,
    ocrExecution: OcrExecutionSchema,
    scanImageUrl: NonEmpty,
    sources: z.array(SourceSummarySchema),
    fields: z.array(FieldLedgerSchema),
    alerts: z.array(AlertSchema),
    approval: ApprovalSchema.optional(),
  })
  .strict()
  .superRefine((p, ctx) => {
    if ((p.status === "approved") !== (p.approval !== undefined)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "approval existe si y solo si status=approved", path: ["approval"] });
    }
    if (p.approval && p.approval.revisionId !== p.revisionId) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "la aprobación debe ser de la revisión vigente", path: ["approval", "revisionId"] });
    }
    const blocked = p.fields.some((f) => f.blocking) || p.alerts.some((a) => a.severity === "blocking" && !a.resolved);
    if (blocked && p.status !== "needs_review") {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "con bloqueos abiertos el estado es needs_review", path: ["status"] });
    }
  });
export type CasePacket = z.infer<typeof CasePacketSchema>;

// ───────────────────────── Cuerpos HTTP (validadores de entrada) ─────────────────────────

export const CaseSearchQuerySchema = z.object({ name: PersonNameInputSchema, folio: FolioInputSchema }).strict();
export type CaseSearchQuery = z.infer<typeof CaseSearchQuerySchema>;

export const CaseSummarySchema = z
  .object({ caseId: NonEmpty, folio: NonEmpty, personName: NonEmpty, templateName: NonEmpty })
  .strict();
export type CaseSummary = z.infer<typeof CaseSummarySchema>;

export const CaseSearchResponseSchema = z.object({ cases: z.array(CaseSummarySchema) }).strict();
export type CaseSearchResponse = z.infer<typeof CaseSearchResponseSchema>;

export const PrepareBodySchema = z
  .object({ personName: PersonNameInputSchema, folio: FolioInputSchema, force: z.boolean().optional() })
  .strict();
export type PrepareBody = z.infer<typeof PrepareBodySchema>;

export const ReviewBodySchema = z
  .object({
    revisionId: NonEmpty,
    fieldKey: NonEmpty,
    selectedCandidateId: NonEmpty,
    reason: z.string().trim().min(1).max(500),
    reviewer: ReviewerSchema,
  })
  .strict();
export type ReviewBody = z.infer<typeof ReviewBodySchema>;

export const ApproveBodySchema = z.object({ revisionId: NonEmpty, reviewer: ReviewerSchema }).strict();
export type ApproveBody = z.infer<typeof ApproveBodySchema>;

export const ExportBodySchema = z.object({ revisionId: NonEmpty }).strict();
export type ExportBody = z.infer<typeof ExportBodySchema>;

// ───────────────────────── Errores ─────────────────────────

export const ApiErrorCodeSchema = z.enum([
  "INVALID_INPUT", // 400
  "NOT_FOUND", // 404
  "IDENTITY_MISMATCH", // 404: folio existe pero el titular no coincide (no revelar cuál)
  "STALE_REVISION", // 409
  "BLOCKED", // 409: conflictos o faltantes obligatorios
  "NOT_APPROVED", // 409
  "CONFIRM_REQUIRED", // 409: prepare sin force sobre trabajo del revisor
  "INVALID_CANDIDATE", // 422: candidato inexistente, de otro campo o sin respaldo
  "RATE_LIMITED", // 429: demasiadas preparaciones (protege la clave del proveedor de SI)
  "INTERNAL", // 500
]);
export type ApiErrorCode = z.infer<typeof ApiErrorCodeSchema>;

export const ApiErrorSchema = z
  .object({ error: z.object({ code: ApiErrorCodeSchema, message: NonEmpty }).strict() })
  .strict();
export type ApiError = z.infer<typeof ApiErrorSchema>;

// ───────────────────────── Rutas ─────────────────────────

export const API_ROUTES = {
  search: "/api/cases",
  prepare: (id: string) => `/api/cases/${encodeURIComponent(id)}/prepare`,
  scan: (id: string) => `/api/cases/${encodeURIComponent(id)}/scan`,
  review: (id: string) => `/api/cases/${encodeURIComponent(id)}/review`,
  approve: (id: string) => `/api/cases/${encodeURIComponent(id)}/approve`,
  export: (id: string) => `/api/cases/${encodeURIComponent(id)}/export`,
} as const;

export const DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
