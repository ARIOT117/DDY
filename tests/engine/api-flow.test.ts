/**
 * Recorrido completo de la API a través de las rutas reales.
 * - `npm test`: llama a los handlers en proceso, con fixtures y estado temporales.
 * - `TRAZA_E2E_URL=http://localhost:3000 npx vitest run tests/engine/api-flow.test.ts`: mismo recorrido por HTTP
 *   contra un servidor ya arrancado (usa sus fixtures y su `.traza-state/`; reprocesa con force).
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { strFromU8, unzipSync } from "fflate";
import { ApiErrorSchema, CasePacketSchema, CaseSearchResponseSchema, DOCX_MIME, type CasePacket } from "@/types/contracts";
import * as searchRoute from "@/app/api/cases/route";
import * as prepareRoute from "@/app/api/cases/[id]/prepare/route";
import * as scanRoute from "@/app/api/cases/[id]/scan/route";
import * as reviewRoute from "@/app/api/cases/[id]/review/route";
import * as approveRoute from "@/app/api/cases/[id]/approve/route";
import * as exportRoute from "@/app/api/cases/[id]/export/route";

const REMOTE = process.env.TRAZA_E2E_URL;
const ORIGIN = REMOTE ?? "http://traza.local";
const A = { personName: "María Elena Torres", folio: "EXP-2026-001" };
const B = { personName: "Carlos Mendoza Ruiz", folio: "EXP-2026-002" };
let dir = "";

const ROUTES: [RegExp, Record<string, unknown>][] = [
  [/^\/api\/cases\/([^/]+)\/prepare$/, prepareRoute],
  [/^\/api\/cases\/([^/]+)\/scan$/, scanRoute],
  [/^\/api\/cases\/([^/]+)\/review$/, reviewRoute],
  [/^\/api\/cases\/([^/]+)\/approve$/, approveRoute],
  [/^\/api\/cases\/([^/]+)\/export$/, exportRoute],
  [/^\/api\/cases$/, searchRoute],
];

async function call(method: "GET" | "POST", url: string, body?: unknown): Promise<Response> {
  const init: RequestInit = body === undefined ? { method } : { method, body: JSON.stringify(body), headers: { "Content-Type": "application/json" } };
  if (REMOTE) return fetch(`${REMOTE}${url}`, init);
  const req = new Request(`${ORIGIN}${url}`, init);
  const pathname = new URL(req.url).pathname;
  for (const [re, mod] of ROUTES) {
    const m = pathname.match(re);
    const handler = mod[method] as ((r: Request, c: { params: Promise<{ id: string }> }) => Promise<Response>) | undefined;
    if (m && handler) return handler(req, { params: Promise.resolve({ id: decodeURIComponent(m[1] ?? "") }) });
  }
  return new Response(null, { status: 404 });
}

const json = async (r: Response) => (await r.json()) as unknown;
const packet = async (r: Response) => {
  expect(r.status).toBe(200);
  return CasePacketSchema.parse(await json(r));
};
const errCode = async (r: Response) => `${r.status} ${ApiErrorSchema.parse(await json(r)).error.code}`;
const field = (p: CasePacket, k: string) => p.fields.find((f) => f.fieldKey === k)!;

beforeAll(async () => {
  if (REMOTE) return;
  dir = await mkdtemp(path.join(tmpdir(), "traza-api-"));
  await cp(path.join(process.cwd(), "fixtures"), path.join(dir, "fixtures"), { recursive: true });
  process.env.TRAZA_FIXTURES_DIR = path.join(dir, "fixtures");
  process.env.TRAZA_STATE_DIR = path.join(dir, "state");
  delete process.env.SI_PROVIDER; // la SI real se prueba aparte, abajo
});
afterAll(async () => {
  if (dir) await rm(dir, { recursive: true, force: true });
});

describe("recorrido completo de la API", () => {
  it("buscar → preparar → bloquear → resolver → aprobar → DOCX, con cada atajo rechazado", async () => {
    // Búsqueda
    const found = CaseSearchResponseSchema.parse(await json(await call("GET", `/api/cases?name=${encodeURIComponent(A.personName)}&folio=${A.folio}`)));
    expect(found.cases.map((c) => c.caseId)).toEqual(["EXP-2026-001"]);
    const wrong = CaseSearchResponseSchema.parse(await json(await call("GET", `/api/cases?name=${encodeURIComponent(B.personName)}&folio=${A.folio}`)));
    expect(wrong.cases).toEqual([]);
    expect(await errCode(await call("GET", "/api/cases"))).toBe("400 INVALID_INPUT");

    // Preparar (force para no heredar estado si se corre contra un servidor vivo)
    const p0 = await packet(await call("POST", "/api/cases/EXP-2026-001/prepare", { ...A, force: true }));
    expect(p0.sources).toHaveLength(6);
    expect(p0.sources.every((s) => s.simulated && s.status === "ok")).toBe(true);
    expect(p0.ocrExecution.mode).toBe("live");
    const sup = field(p0, "superficie_terreno_m2");
    expect(sup).toMatchObject({ status: "conflict", blocking: true, selectedValue: null });
    expect(sup.candidates.filter((c) => c.evidence.verified).map((c) => c.normalizedValue).sort()).toEqual(["120", "125"]);
    expect(p0.status).toBe("needs_review");

    // Rayos X: el escaneo existe y la evidencia apunta a su línea
    const scan = await call("GET", p0.scanImageUrl);
    expect(scan.status).toBe(200);
    expect(scan.headers.get("content-type")).toBe("image/png");
    const scanCand = sup.candidates.find((c) => c.evidence.sourceId === "scan" && c.evidence.verified)!;
    expect(scanCand.evidence).toMatchObject({ lineId: expect.stringMatching(/^L\d+$/), page: 1 });
    expect(scanCand.evidence.quote).toContain("Superficie del terreno del predio CLAVE-DEMO-001");

    // Atajos bloqueados
    expect(await errCode(await call("POST", "/api/cases/EXP-2026-001/approve", { revisionId: p0.revisionId, reviewer: "Revisora Demo" }))).toBe("409 BLOCKED");
    expect(await errCode(await call("POST", "/api/cases/EXP-2026-001/export", { revisionId: p0.revisionId }))).toBe("409 NOT_APPROVED");
    expect(await errCode(await call("POST", "/api/cases/EXP-2026-001/review", {
      revisionId: p0.revisionId, fieldKey: "superficie_terreno_m2", selectedCandidateId: scanCand.id, reason: "ok", reviewer: "Revisora Demo", verified: true,
    }))).toBe("400 INVALID_INPUT");

    // Resolver con revisor y motivo
    const rv = { fieldKey: "superficie_terreno_m2", selectedCandidateId: scanCand.id, reason: "Escritura posterior al padrón", reviewer: "Revisora Demo" };
    const p1 = await packet(await call("POST", "/api/cases/EXP-2026-001/review", { ...rv, revisionId: p0.revisionId }));
    expect(field(p1, "superficie_terreno_m2")).toMatchObject({ status: "human_selected", blocking: false });
    expect(await errCode(await call("POST", "/api/cases/EXP-2026-001/review", { ...rv, revisionId: p0.revisionId }))).toBe("409 STALE_REVISION");

    // Aprobación obsoleta rechazada; la vigente sí
    expect(await errCode(await call("POST", "/api/cases/EXP-2026-001/approve", { revisionId: p0.revisionId, reviewer: "Revisora Demo" }))).toBe("409 STALE_REVISION");
    const p2 = await packet(await call("POST", "/api/cases/EXP-2026-001/approve", { revisionId: p1.revisionId, reviewer: "Revisora Demo" }));
    expect(p2.approval?.revisionId).toBe(p1.revisionId);

    // DOCX real con anexo
    const doc = await call("POST", "/api/cases/EXP-2026-001/export", { revisionId: p2.revisionId });
    expect(doc.status).toBe(200);
    expect(doc.headers.get("content-type")).toBe(DOCX_MIME);
    expect(doc.headers.get("content-disposition")).toMatch(/^attachment; filename="TRAZA_EXP-2026-001_[A-Za-z0-9_.-]+\.docx"$/);
    const xml = strFromU8(unzipSync(new Uint8Array(await doc.arrayBuffer()))["word/document.xml"]);
    for (const t of ["Anexo de trazabilidad", "Firma humana", "Escritura posterior al padrón", "Revisora Demo", "catastro.csv#fila=2#columna=superficie_terreno_m2"]) {
      expect(xml).toContain(t);
    }

    // Recargar no pisa la decisión humana
    const again = await packet(await call("POST", "/api/cases/EXP-2026-001/prepare", A));
    expect(again).toMatchObject({ revisionId: p2.revisionId, status: "approved" });
  }, 120_000);

  it("expediente B queda bloqueado e inexistente da 404", async () => {
    const pb = await packet(await call("POST", "/api/cases/EXP-2026-002/prepare", { ...B, force: true }));
    expect(field(pb, "folio_registral").blocking).toBe(true);
    expect(await errCode(await call("POST", "/api/cases/EXP-2026-002/approve", { revisionId: pb.revisionId, reviewer: "Revisora Demo" }))).toBe("409 BLOCKED");
    expect(await errCode(await call("POST", "/api/cases/EXP-999/prepare", { ...A, folio: "EXP-999" }))).toBe("404 NOT_FOUND");
    expect((await call("GET", "/api/cases/EXP-999/scan")).status).toBe(404);
  }, 120_000);
});

describe.skipIf(!!REMOTE)("SI con Ollama disponible y no disponible", () => {
  it("sin Ollama: cae en respaldo y lo declara", async () => {
    process.env.SI_PROVIDER = "ollama";
    process.env.SI_URL = "http://127.0.0.1:9/api/chat";
    const p = await packet(await call("POST", "/api/cases/EXP-2026-001/prepare", { ...A, force: true }));
    expect(p.siExecution).toMatchObject({ mode: "local_si", usedForExtraction: false, responseStatus: "rejected" });
    expect(field(p, "superficie_terreno_m2").status).toBe("conflict");
  }, 30_000);

  it("con Ollama real (se omite si no está corriendo)", async (ctx) => {
    const up = await fetch("http://localhost:11434/api/tags", { signal: AbortSignal.timeout(1500) }).then((r) => r.ok, () => false);
    if (!up) return ctx.skip();
    process.env.SI_PROVIDER = "ollama";
    process.env.SI_URL = "http://localhost:11434/api/chat";
    const p = await packet(await call("POST", "/api/cases/EXP-2026-001/prepare", { ...A, force: true }));
    expect(p.siExecution).toMatchObject({ mode: "local_si", usedForExtraction: true, responseStatus: "used" });
    // Lo que proponga la SI pasa por el verificador: el conflicto sigue y nada sin cita entra como verificado.
    expect(field(p, "superficie_terreno_m2").status).toBe("conflict");
    expect(p.fields.flatMap((f) => f.candidates).filter((c) => c.evidence.verified).every((c) => c.evidence.quote.length > 0)).toBe(true);
  }, 90_000);
});
