/**
 * Estado local en `.traza-state/` (fuera de Git). Escritura atómica (tmp + rename) y
 * candado por caso para serializar mutaciones dentro del proceso del servidor.
 * shortcut: candado en memoria de un solo proceso; con varias instancias haría falta un lock de archivo/BD.
 */
import { appendFile, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { CasePacketSchema, type CasePacket } from "@/types/contracts";

export const stateDir = () => process.env.TRAZA_STATE_DIR ?? path.join(process.cwd(), ".traza-state");

export interface CaseState {
  fingerprint: string;
  packet: CasePacket;
}

const safe = (id: string) => {
  if (!/^[A-Za-z0-9-]{1,32}$/.test(id)) throw new Error("id inválido");
  return id;
};

async function atomicWrite(file: string, data: string) {
  await mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${randomUUID()}.tmp`;
  await writeFile(tmp, data, "utf8");
  await rename(tmp, file);
}

async function readJson(file: string): Promise<unknown> {
  try {
    return JSON.parse(await readFile(file, "utf8"));
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}

export async function loadCase(caseId: string): Promise<CaseState | null> {
  const raw = (await readJson(path.join(stateDir(), "cases", `${safe(caseId)}.json`))) as { fingerprint?: unknown; packet?: unknown } | null;
  if (!raw) return null;
  // El estado guardado también se valida: nunca servir algo que viole el contrato.
  return { fingerprint: String(raw.fingerprint ?? ""), packet: CasePacketSchema.parse(raw.packet) };
}

export async function saveCase(state: CaseState, event: string, actor?: string) {
  const caseId = safe(state.packet.caseId);
  CasePacketSchema.parse(state.packet);
  await atomicWrite(path.join(stateDir(), "cases", `${caseId}.json`), JSON.stringify(state, null, 2));
  // Historial inmutable de revisiones (solo se añade).
  await appendFile(
    path.join(stateDir(), "cases", `${caseId}.history.jsonl`),
    JSON.stringify({ at: new Date().toISOString(), event, actor, revisionId: state.packet.revisionId, packet: state.packet }) + "\n",
  );
}

export async function loadOcrCache<T>(caseId: string): Promise<T | null> {
  return (await readJson(path.join(stateDir(), "ocr", `${safe(caseId)}.json`))) as T | null;
}

export async function saveOcrCache(caseId: string, data: unknown) {
  await atomicWrite(path.join(stateDir(), "ocr", `${safe(caseId)}.json`), JSON.stringify(data));
}

const g = globalThis as unknown as { __trazaLocks?: Map<string, Promise<unknown>> };
const locks = (g.__trazaLocks ??= new Map());

/** Ejecuta `fn` en serie por caso: dos revisiones simultáneas no se pisan. */
export function withCaseLock<T>(caseId: string, fn: () => Promise<T>): Promise<T> {
  const prev = locks.get(caseId) ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(fn);
  locks.set(caseId, next.catch(() => undefined));
  return next;
}
