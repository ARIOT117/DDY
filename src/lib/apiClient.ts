/**
 * Cliente HTTP de TRAZA. Construye cuerpos explícitos (solo las claves permitidas por el contrato)
 * y valida cada respuesta con los esquemas Zod del contrato.
 */
import {
  API_ROUTES,
  ApiErrorSchema,
  CasePacketSchema,
  CaseSearchResponseSchema,
  type ApiErrorCode,
  type ApproveBody,
  type CasePacket,
  type CaseSearchResponse,
  type ReviewBody,
} from "@/types/contracts";
import type { ZodTypeAny, z } from "zod";

/** El modo mock solo existe fuera de producción (NODE_ENV se inlinea y Next elimina el código muerto). */
export const USE_MOCK = process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_USE_MOCK === "true";

export type ClientErrorCode = ApiErrorCode | "NETWORK" | "INVALID_RESPONSE";

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: ClientErrorCode;
  constructor(code: ClientErrorCode, status: number, message: string) {
    super(message);
    this.name = "ApiClientError";
    this.code = code;
    this.status = status;
  }
}

const FALLBACK_MESSAGES: Record<ClientErrorCode, string> = {
  INVALID_INPUT: "Los datos enviados no son válidos. Revisa el nombre, el folio y los campos del formulario.",
  NOT_FOUND: "No hay un expediente con ese nombre y folio.",
  IDENTITY_MISMATCH: "No hay un expediente con ese nombre y folio.",
  STALE_REVISION: "Otra persona o pestaña cambió este expediente. Carga la versión vigente antes de continuar.",
  BLOCKED: "No se puede aprobar: aún hay pendientes en el expediente.",
  NOT_APPROVED: "La revisión vigente no está aprobada; no se puede descargar.",
  CONFIRM_REQUIRED: "Este expediente ya tiene trabajo del revisor. Confirma antes de reprocesar.",
  INVALID_CANDIDATE: "La propuesta elegida no se puede usar para este campo.",
  RATE_LIMITED: "Se alcanzó el límite de preparaciones. Espera unos minutos e intenta de nuevo.",
  INTERNAL: "Ocurrió un error inesperado en el servidor. Intenta de nuevo.",
  NETWORK: "No hay conexión con el servidor de TRAZA. Revisa que esté en ejecución e intenta de nuevo.",
  INVALID_RESPONSE: "El servidor respondió con un formato inesperado. Intenta de nuevo o avisa al equipo técnico.",
};

/** Texto en español para mostrar al usuario. */
export function messageFor(err: unknown): string {
  if (err instanceof ApiClientError) return err.message.trim() || FALLBACK_MESSAGES[err.code];
  return FALLBACK_MESSAGES.INTERNAL;
}

export function isAbortError(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { name?: string }).name === "AbortError";
}

// ───────────────────────── internos ─────────────────────────

async function send(url: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(url, init);
  } catch (err) {
    if (isAbortError(err)) throw err;
    throw new ApiClientError("NETWORK", 0, FALLBACK_MESSAGES.NETWORK);
  }
}

async function readJson(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return undefined;
  }
}

function errorFrom(res: Response, body: unknown): ApiClientError {
  const parsed = ApiErrorSchema.safeParse(body);
  if (parsed.success) return new ApiClientError(parsed.data.error.code, res.status, parsed.data.error.message);
  return new ApiClientError("INTERNAL", res.status, FALLBACK_MESSAGES.INTERNAL);
}

async function parseOk<S extends ZodTypeAny>(res: Response, schema: S): Promise<z.infer<S>> {
  const body = await readJson(res);
  if (!res.ok) throw errorFrom(res, body);
  const parsed = schema.safeParse(body);
  if (!parsed.success) {
    console.warn("TRAZA: la respuesta no cumple el contrato", parsed.error.issues);
    throw new ApiClientError("INVALID_RESPONSE", res.status, FALLBACK_MESSAGES.INVALID_RESPONSE);
  }
  return parsed.data;
}

function postJson(url: string, body: Record<string, unknown>, signal?: AbortSignal): Promise<Response> {
  return send(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal });
}

const mockError = () => new ApiClientError("INTERNAL", 0, "No disponible en modo mock.");

// ───────────────────────── API ─────────────────────────

export async function searchCases(name: string, folio: string, opts: { signal?: AbortSignal } = {}): Promise<CaseSearchResponse> {
  if (process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_USE_MOCK === "true") {
    const m = await import("@/mocks/mockCasePacket");
    const hit = name.trim() === "María Elena Torres" && folio.trim() === "EXP-2026-001";
    return hit ? m.mockSearchResponse : m.mockEmptySearch;
  }
  const qs = `?name=${encodeURIComponent(name.trim())}&folio=${encodeURIComponent(folio.trim())}`;
  const res = await send(`${API_ROUTES.search}${qs}`, { signal: opts.signal });
  return parseOk(res, CaseSearchResponseSchema);
}

export async function prepareCase(
  caseId: string,
  input: { personName: string; folio: string; force?: boolean },
  opts: { signal?: AbortSignal } = {},
): Promise<CasePacket> {
  if (process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_USE_MOCK === "true") {
    const m = await import("@/mocks/mockCasePacket");
    return structuredClone(m.mockCasePacket);
  }
  const body: Record<string, unknown> = { personName: input.personName, folio: input.folio };
  if (typeof input.force === "boolean") body.force = input.force;
  return parseOk(await postJson(API_ROUTES.prepare(caseId), body, opts.signal), CasePacketSchema);
}

export async function reviewField(caseId: string, input: ReviewBody): Promise<CasePacket> {
  if (USE_MOCK) throw mockError();
  const body = {
    revisionId: input.revisionId,
    fieldKey: input.fieldKey,
    selectedCandidateId: input.selectedCandidateId,
    reason: input.reason,
    reviewer: input.reviewer,
  };
  return parseOk(await postJson(API_ROUTES.review(caseId), body), CasePacketSchema);
}

export async function approveCase(caseId: string, input: ApproveBody): Promise<CasePacket> {
  if (USE_MOCK) throw mockError();
  const body = { revisionId: input.revisionId, reviewer: input.reviewer };
  return parseOk(await postJson(API_ROUTES.approve(caseId), body), CasePacketSchema);
}

function sanitizeFilename(raw: string): string {
  const base = raw.split(/[\\/]/).pop() ?? "";
  return base.replace(/[^A-Za-z0-9_.-]/g, "_").replace(/^\.+/, "");
}

export function filenameFrom(disposition: string | null, caseId: string): string {
  const fallback = `${sanitizeFilename(`TRAZA_${caseId}`) || "TRAZA"}.docx`;
  if (!disposition) return fallback;
  const m = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition);
  if (!m) return fallback;
  let decoded = m[1];
  try {
    decoded = decodeURIComponent(decoded);
  } catch {
    /* se usa tal cual */
  }
  const clean = sanitizeFilename(decoded);
  return clean.toLowerCase().endsWith(".docx") && clean.length > 5 ? clean : fallback;
}

export async function exportCase(caseId: string, revisionId: string): Promise<{ blob: Blob; filename: string }> {
  if (USE_MOCK) throw mockError();
  const res = await postJson(API_ROUTES.export(caseId), { revisionId });
  const type = res.headers.get("content-type") ?? "";
  if (!res.ok || type.toLowerCase().includes("json")) {
    const body = await readJson(res);
    if (res.ok) throw new ApiClientError("INVALID_RESPONSE", res.status, FALLBACK_MESSAGES.INVALID_RESPONSE);
    throw errorFrom(res, body);
  }
  const blob = await res.blob();
  return { blob, filename: filenameFrom(res.headers.get("content-disposition"), caseId) };
}

export function scanUrl(caseId: string): string {
  return API_ROUTES.scan(caseId);
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
