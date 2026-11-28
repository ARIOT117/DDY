import path from "node:path";
import type { CaseSummary } from "@/types/contracts";
import { fixturesDir, readStructured, STRUCTURED } from "@/lib/connectors";
import { TEMPLATE_NAME } from "./fields";
import { normCode, normText } from "./normalize";

/** Lista cerrada de escaneos: la ruta NUNCA se deriva del folio recibido. */
const SCAN_FILES: Record<string, string> = {
  "EXP-2026-001": "EXP-2026-001.png",
  "EXP-2026-002": "EXP-2026-002.png",
};

export interface CaseRef extends CaseSummary {
  clienteId: string;
  clavePredio: string;
  scanFile: string | null;
}

export const scanPath = (ref: CaseRef) => (ref.scanFile ? path.join(fixturesDir(), "scans", ref.scanFile) : null);

/** Nombre + folio deben corresponder al MISMO expediente. Nombre completo exacto (sin acentos/espacios): sin coincidencias parciales. */
export async function resolveCase(name: string, folio: string): Promise<CaseRef | null> {
  const [exp, crm] = await Promise.all(["expedientes", "crm"].map((id) => readStructured(STRUCTURED.find((c) => c.id === id)!)));
  const e = exp.records.find((r) => normCode(r.entity) === normCode(folio));
  if (!e) return null;
  const clienteId = e.cells.clienteId?.value;
  const client = crm.records.find((r) => r.entity === clienteId);
  const personName = client?.cells.nombre?.value;
  if (!clienteId || !personName || normText(personName) !== normText(name)) return null;
  const caseId = e.entity;
  return {
    caseId,
    folio: caseId,
    personName,
    templateName: TEMPLATE_NAME,
    clienteId,
    clavePredio: e.cells.clavePredio?.value ?? "",
    scanFile: SCAN_FILES[caseId] ?? null,
  };
}

/** Para rutas que solo reciben el id (scan): valida contra la lista cerrada. */
export function scanFileForCaseId(caseId: string): string | null {
  const f = Object.hasOwn(SCAN_FILES, caseId) ? SCAN_FILES[caseId] : null;
  return f ? path.join(fixturesDir(), "scans", f) : null;
}
