import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  ApiClientError, approveCase, exportCase, messageFor, prepareCase, reviewField, scanUrl, searchCases,
} from "@/lib/apiClient";

const load = (n: string) => JSON.parse(readFileSync(join(__dirname, "fixtures", n), "utf8"));
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const err = (code: string, message: string, status: number) => json({ error: { code, message } }, status);

function stub(res: Response | (() => Response)) {
  const f = vi.fn(async () => (typeof res === "function" ? res() : res));
  vi.stubGlobal("fetch", f);
  return f;
}
const lastBody = (f: ReturnType<typeof stub>) => JSON.parse((f.mock.calls[0] as unknown as [string, RequestInit])[1].body as string);
const FORBIDDEN = ["verified", "status", "approved", "approval", "blocking"];

afterEach(() => vi.unstubAllGlobals());

describe("URLs y cuerpos", () => {
  it("search codifica nombre y folio", async () => {
    const f = stub(json({ cases: [] }));
    await searchCases(" María Elena & Co ", "EXP 1");
    expect((f.mock.calls[0] as unknown as [string])[0]).toBe("/api/cases?name=Mar%C3%ADa%20Elena%20%26%20Co&folio=EXP%201");
  });
  it("prepare: claves exactas, force solo si se pide", async () => {
    const f = stub(json(load("prepare-EXP-2026-001.json")));
    await prepareCase("EXP-2026-001", { personName: "A", folio: "F" });
    expect(Object.keys(lastBody(f)).sort()).toEqual(["folio", "personName"]);
    const g = stub(json(load("prepare-EXP-2026-001.json")));
    await prepareCase("EXP-2026-001", { personName: "A", folio: "F", force: true });
    expect(lastBody(g).force).toBe(true);
  });
  it("review envía exactamente 5 claves aunque le pasen extras", async () => {
    const f = stub(json(load("approve-EXP-2026-001.json")));
    const dirty = { revisionId: "r", fieldKey: "k", selectedCandidateId: "c", reason: "motivo", reviewer: "Ana", verified: true, status: "approved" };
    await reviewField("EXP-2026-001", dirty as never);
    const body = lastBody(f);
    expect(Object.keys(body).sort()).toEqual(["fieldKey", "reason", "reviewer", "revisionId", "selectedCandidateId"]);
    for (const k of FORBIDDEN) expect(body).not.toHaveProperty(k);
    expect((f.mock.calls[0] as unknown as [string])[0]).toBe("/api/cases/EXP-2026-001/review");
  });
  it("approve envía 2 claves; export 1", async () => {
    const f = stub(json(load("approve-EXP-2026-001.json")));
    await approveCase("EXP-2026-001", { revisionId: "r", reviewer: "Ana", approved: true } as never);
    expect(Object.keys(lastBody(f)).sort()).toEqual(["reviewer", "revisionId"]);
    const g = stub(new Response(new Uint8Array([1, 2]), { headers: { "content-type": "application/octet-stream" } }));
    await exportCase("EXP-2026-001", "r");
    expect(Object.keys(lastBody(g))).toEqual(["revisionId"]);
  });
  it("scanUrl codifica el id", () => {
    expect(scanUrl("a/b")).toBe("/api/cases/a%2Fb/scan");
  });
});

describe("errores", () => {
  const cases: Array<[string, number, string]> = [
    ["STALE_REVISION", 409, "La revisión cambió"],
    ["BLOCKED", 409, "No se puede aprobar: pendiente superficie"],
    ["NOT_APPROVED", 409, "No aprobada"],
    ["INVALID_CANDIDATE", 422, "Candidato inválido"],
    ["INVALID_INPUT", 400, "Entrada inválida"],
    ["NOT_FOUND", 404, "No existe"],
  ];
  it.each(cases)("%s (%i) se parsea con su mensaje", async (code, status, message) => {
    stub(() => err(code, message, status));
    const e = await approveCase("x", { revisionId: "r", reviewer: "Ana" }).catch((x) => x);
    expect(e).toBeInstanceOf(ApiClientError);
    expect(e.code).toBe(code);
    expect(e.status).toBe(status);
    expect(messageFor(e)).toBe(message);
  });
  it("error no parseable -> INTERNAL genérico", async () => {
    stub(new Response("<html>boom</html>", { status: 500 }));
    const e = await prepareCase("x", { personName: "A", folio: "F" }).catch((x) => x);
    expect(e.code).toBe("INTERNAL");
    expect(e.message).not.toMatch(/boom/);
  });
  it("2xx que no cumple contrato -> INVALID_RESPONSE y warn", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    stub(json({ caseId: "x" }));
    const e = await prepareCase("x", { personName: "A", folio: "F" }).catch((x) => x);
    expect(e.code).toBe("INVALID_RESPONSE");
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });
  it("TypeError de fetch -> NETWORK", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => { throw new TypeError("Failed to fetch"); }));
    const e = await searchCases("A", "F").catch((x) => x);
    expect(e.code).toBe("NETWORK");
    expect(messageFor(e)).toMatch(/No hay conexión/);
  });
});

describe("exportCase", () => {
  it("devuelve blob y nombre saneado ante Content-Disposition malicioso", async () => {
    stub(new Response(new Uint8Array([80, 75]), {
      headers: { "content-type": "application/octet-stream", "content-disposition": 'attachment; filename="../../evil name.docx"' },
    }));
    const { blob, filename } = await exportCase("EXP-2026-001", "r");
    expect(blob.size).toBe(2);
    expect(filename).toBe("evil_name.docx");
    expect(filename).toMatch(/^[A-Za-z0-9_.-]+$/);
  });
  it("sin disposición válida usa el nombre de respaldo", async () => {
    stub(new Response(new Uint8Array([1]), { headers: { "content-disposition": 'attachment; filename="x.exe"' } }));
    expect((await exportCase("EXP-2026-001", "r")).filename).toBe("TRAZA_EXP-2026-001.docx");
  });
  it("JSON de error lanza ApiClientError", async () => {
    stub(err("NOT_APPROVED", "No aprobada", 409));
    const e = await exportCase("x", "r").catch((x) => x);
    expect(e).toBeInstanceOf(ApiClientError);
    expect(e.code).toBe("NOT_APPROVED");
  });
  it("2xx con JSON también lanza", async () => {
    stub(json({ hola: 1 }));
    const e = await exportCase("x", "r").catch((x) => x);
    expect(e).toBeInstanceOf(ApiClientError);
  });
});
