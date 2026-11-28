import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { ApiFail, approve, prepare } from "@/lib/engine/service";
import { loadCase } from "@/lib/store";

const A = { personName: "María Elena Torres", folio: "EXP-2026-001" };
const tmp: string[] = [];
const realPath = process.env.PATH;

beforeEach(async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "traza-res-"));
  tmp.push(dir);
  await cp(path.join(process.cwd(), "fixtures"), path.join(dir, "fixtures"), { recursive: true });
  process.env.TRAZA_FIXTURES_DIR = path.join(dir, "fixtures");
  process.env.TRAZA_STATE_DIR = path.join(dir, "state");
  process.env.PATH = realPath;
  delete process.env.SI_PROVIDER;
});
afterAll(async () => {
  process.env.PATH = realPath;
  await Promise.all(tmp.map((d) => rm(d, { recursive: true, force: true })));
});

const code = (p: Promise<unknown>) => p.then(() => 200, (e) => (e instanceof ApiFail ? `${e.status} ${e.code}` : Promise.reject(e)));

describe("pérdida de OCR", () => {
  it("sin Tesseract pero con OCR real previo: se rotula cached, nunca live", async () => {
    await prepare("EXP-2026-001", A);
    process.env.PATH = "/nonexistent"; // Tesseract deja de estar disponible
    const p = await prepare("EXP-2026-001", { ...A, force: true });
    expect(p.ocrExecution.mode).toBe("cached");
    expect(p.sources.find((s) => s.id === "scan")).toMatchObject({ status: "ok", origin: "ocr_cached" });
    expect(p.fields.find((f) => f.fieldKey === "superficie_terreno_m2")?.status).toBe("conflict");
  });

  it("sin Tesseract y sin OCR previo: la fuente falla y NO se puede aprobar", async () => {
    process.env.PATH = "/nonexistent";
    const p = await prepare("EXP-2026-001", A);
    expect(p.sources.find((s) => s.id === "scan")?.status).toBe("failed");
    expect(p.alerts.find((a) => a.kind === "source_invalid")).toMatchObject({ severity: "blocking", resolved: false });
    expect(p.status).toBe("needs_review");
    expect(await code(approve("EXP-2026-001", { revisionId: p.revisionId, reviewer: "Revisora Demo" }))).toBe("409 BLOCKED");
  });
});

describe("reinicio", () => {
  it("el estado se relee del disco tal cual y valida contra el contrato", async () => {
    const p = await prepare("EXP-2026-001", A);
    const again = await loadCase("EXP-2026-001");
    expect(again?.packet).toEqual(p);
  });
});
