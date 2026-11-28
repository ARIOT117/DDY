import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { unzipSync, strFromU8 } from "fflate";
import { CasePacketSchema, type CasePacket } from "@/types/contracts";
import { resolveCase, type CaseRef } from "@/lib/engine/cases";
import { approve, ApiFail, buildPacket, exportDocx, prepare, readAll, review } from "@/lib/engine/service";
import { verify } from "@/lib/engine/verify";

const A = { personName: "María Elena Torres", folio: "EXP-2026-001" };
const B = { personName: "Carlos Mendoza Ruiz", folio: "EXP-2026-002" };
const tmp: string[] = [];

async function freshEnv() {
  const dir = await mkdtemp(path.join(tmpdir(), "traza-test-"));
  tmp.push(dir);
  await cp(path.join(process.cwd(), "fixtures"), path.join(dir, "fixtures"), { recursive: true });
  process.env.TRAZA_FIXTURES_DIR = path.join(dir, "fixtures");
  process.env.TRAZA_STATE_DIR = path.join(dir, "state");
  delete process.env.SI_PROVIDER;
  return dir;
}

const code = async (p: Promise<unknown>) => {
  try {
    await p;
    return 200;
  } catch (e) {
    if (e instanceof ApiFail) return `${e.status} ${e.code}`;
    throw e;
  }
};
const field = (p: CasePacket, k: string) => p.fields.find((f) => f.fieldKey === k)!;

beforeEach(freshEnv);
afterAll(async () => Promise.all(tmp.map((d) => rm(d, { recursive: true, force: true }))));

describe("identidad nombre + folio", () => {
  it("coincide solo el par exacto (acentos/espacios normalizados, sin parciales ni homónimos)", async () => {
    expect((await resolveCase("  maria elena   TORRES ", "exp-2026-001"))?.caseId).toBe("EXP-2026-001");
    expect(await resolveCase("María Elena", "EXP-2026-001")).toBeNull();
    expect(await resolveCase("María Elena Torres Ochoa", "EXP-2026-001")).toBeNull();
    expect(await resolveCase("Carlos Mendoza Ruiz", "EXP-2026-001")).toBeNull();
    expect(await resolveCase("María Elena Torres", "EXP-999")).toBeNull();
  });
  it("prepare rechaza par incorrecto o id que no corresponde", async () => {
    expect(await code(prepare("EXP-2026-001", { ...A, personName: "Carlos Mendoza Ruiz" }))).toBe("404 NOT_FOUND");
    expect(await code(prepare("EXP-2026-002", A))).toBe("404 NOT_FOUND");
    expect(await code(prepare("EXP-999", { ...A, folio: "EXP-999" }))).toBe("404 NOT_FOUND");
  });
});

describe("expediente A: fuentes reales, OCR real y conflicto", () => {
  it("prepara desde los 5 archivos + OCR y bloquea 125 vs 120 del mismo predio", async () => {
    const p = CasePacketSchema.parse(await prepare("EXP-2026-001", A));
    expect(p.sources.map((s) => `${s.id}:${s.format}:${s.status}`)).toEqual([
      "crm:JSON:ok", "expedientes:JSON:ok", "catastro:CSV:ok", "pagos:CSV:ok", "registro:XML:ok", "scan:PNG+OCR:ok",
    ]);
    expect(p.ocrExecution.mode).toBe("live");
    expect(p.siExecution).toMatchObject({ mode: "deterministic_fallback", usedForExtraction: false });
    const sup = field(p, "superficie_terreno_m2");
    expect(sup.status).toBe("conflict");
    expect(sup.blocking).toBe(true);
    const ok = sup.candidates.filter((c) => c.evidence.verified);
    expect(ok.map((c) => `${c.evidence.sourceId}=${c.normalizedValue}@${c.evidence.sameEntityKey}`).sort()).toEqual([
      "catastro=120@CLAVE-DEMO-001", "scan=125@CLAVE-DEMO-001",
    ]);
    const scanCand = ok.find((c) => c.evidence.sourceId === "scan")!;
    expect(scanCand.evidence.quote).toMatch(/Superficie del terreno del predio CLAVE-DEMO-001: 125\.00 m2/);
    expect(scanCand.evidence.bbox).toBeDefined();
    expect(field(p, "titular").status).toBe("supported");
    expect(field(p, "folio_registral").selectedValue).toBe("FR-DEMO-007731");
    expect(p.alerts.some((a) => a.kind === "business_warning" && a.severity === "warning")).toBe(true);
    expect(p.status).toBe("needs_review");
  });

  it("verificador rechaza cita inventada, valor falso, superficie construida, domicilio y predio ajeno", async () => {
    const ref = (await resolveCase(A.personName, A.folio)) as CaseRef;
    const { snapshots } = await readAll(ref);
    const lines = snapshots.find((s) => s.summary.id === "scan")!.records;
    const lineOf = (re: RegExp) => lines.find((l) => re.test(l.cells.text.value))!.lineId;
    const v = (sourceId: string, lineId: string, value: string) => verify({ fieldKey: "superficie_terreno_m2", sourceId, lineId, value }, snapshots, ref);
    const verified = (r: ReturnType<typeof v>) => (r.ok ? r.candidate.evidence.verified : "rejected");

    expect(verified(v("scan", lineOf(/terreno/), "125 m²"))).toBe(true);
    expect(verified(v("scan", lineOf(/terreno/), "180"))).toBe(false); // cita real, valor inventado
    expect(verified(v("scan", lineOf(/construida/), "98.00 m2"))).toBe(false); // superficie construida
    expect(verified(v("scan", lineOf(/Domicilio/), "125"))).toBe(false); // 125 del domicilio
    expect(verified(v("catastro", "fila=4", "125"))).toBe(false); // 125 de CLAVE-DEMO-003
    expect(verified(v("catastro", "fila=2", "98"))).toBe(false); // columna construida no respalda terreno
    expect(verified(v("scan", "L99", "125"))).toBe("rejected"); // línea inexistente
    expect(verified(v("equity-link", "x", "125"))).toBe("rejected"); // fuente inexistente
  });
});

describe("expediente B: faltante obligatorio", () => {
  it("folio registral faltante bloquea la aprobación", async () => {
    const p = await prepare("EXP-2026-002", B);
    expect(field(p, "folio_registral")).toMatchObject({ status: "missing", blocking: true, selectedValue: null });
    expect(field(p, "superficie_terreno_m2")).toMatchObject({ status: "supported", selectedValue: "200" });
    expect(await code(approve("EXP-2026-002", { revisionId: p.revisionId, reviewer: "Revisora Demo" }))).toBe("409 BLOCKED");
  });
});

describe("revisión humana, aprobación por versión y DOCX", () => {
  it("flujo completo con 409/422 en cada atajo", async () => {
    const p0 = await prepare("EXP-2026-001", A);
    const sup = field(p0, "superficie_terreno_m2");
    const scanId = sup.candidates.find((c) => c.evidence.sourceId === "scan" && c.evidence.verified)!.id;
    const catId = sup.candidates.find((c) => c.evidence.sourceId === "catastro")!.id;
    const rv = { fieldKey: "superficie_terreno_m2", reason: "Escritura más reciente que el padrón", reviewer: "Revisora Demo" };

    expect(await code(approve("EXP-2026-001", { revisionId: p0.revisionId, reviewer: "Revisora Demo" }))).toBe("409 BLOCKED");
    expect(await code(exportDocx("EXP-2026-001", p0.revisionId))).toBe("409 NOT_APPROVED");
    expect(await code(review("EXP-2026-001", { ...rv, revisionId: p0.revisionId, selectedCandidateId: "inventado" }))).toBe("422 INVALID_CANDIDATE");
    expect(await code(review("EXP-2026-001", { ...rv, revisionId: p0.revisionId, selectedCandidateId: field(p0, "titular").candidates[0].id }))).toBe("422 INVALID_CANDIDATE");
    expect(await code(review("EXP-2026-001", { ...rv, revisionId: "rev-vieja", selectedCandidateId: scanId }))).toBe("409 STALE_REVISION");
    expect(await code(review("EXP-2026-001", { ...rv, reason: "ok", revisionId: p0.revisionId, selectedCandidateId: scanId }))).toBe("400 INVALID_INPUT");

    const p1 = await review("EXP-2026-001", { ...rv, revisionId: p0.revisionId, selectedCandidateId: scanId });
    expect(p1.revisionId).not.toBe(p0.revisionId);
    expect(field(p1, "superficie_terreno_m2")).toMatchObject({ status: "human_selected", selectedValue: "125.00 m²", blocking: false });
    expect(p1.status).toBe("ready_to_approve");

    // Doble clic / recarga: prepare sin force no pisa la decisión humana.
    expect((await prepare("EXP-2026-001", A)).revisionId).toBe(p1.revisionId);

    const p2 = await approve("EXP-2026-001", { revisionId: p1.revisionId, reviewer: "Revisora Demo" });
    expect(p2).toMatchObject({ status: "approved", revisionId: p1.revisionId });

    const { bytes, filename } = await exportDocx("EXP-2026-001", p2.revisionId);
    expect(filename).toMatch(/^TRAZA_EXP-2026-001_[A-Za-z0-9-]+\.docx$/);
    const xml = strFromU8(unzipSync(new Uint8Array(bytes))["word/document.xml"]);
    for (const t of ["Documento ficticio de demostración", "Firma humana", "Anexo de trazabilidad", "125.00 m²", "Escritura más reciente que el padrón", "Revisora Demo"]) {
      expect(xml).toContain(t);
    }
    expect((xml.match(/<w:sectPr/g) ?? []).length).toBe(2); // carátula y anexo en secciones distintas

    // Editar invalida la aprobación y la revisión anterior ya no exporta.
    const p3 = await review("EXP-2026-001", { ...rv, reason: "Se prefiere padrón catastral", revisionId: p2.revisionId, selectedCandidateId: catId });
    expect(p3.approval).toBeUndefined();
    expect(p3.status).toBe("ready_to_approve");
    expect(await code(exportDocx("EXP-2026-001", p2.revisionId))).toBe("409 STALE_REVISION");
    expect(await code(exportDocx("EXP-2026-001", p3.revisionId))).toBe("409 NOT_APPROVED");

    // force reprocesa: revisión nueva sin la decisión humana.
    const p4 = await prepare("EXP-2026-001", { ...A, force: true });
    expect(p4.revisionId).not.toBe(p3.revisionId);
    expect(field(p4, "superficie_terreno_m2").status).toBe("conflict");
  });

  it("dos revisiones concurrentes sobre la misma versión: una gana, la otra recibe 409", async () => {
    const p0 = await prepare("EXP-2026-001", A);
    const cands = field(p0, "superficie_terreno_m2").candidates.filter((c) => c.evidence.verified);
    const results = await Promise.all(cands.map((c) =>
      code(review("EXP-2026-001", { revisionId: p0.revisionId, fieldKey: "superficie_terreno_m2", selectedCandidateId: c.id, reason: "motivo", reviewer: "R1" }))));
    expect(results.sort()).toEqual([200, "409 STALE_REVISION"].sort());
  });

  it("cambiar la fixture de 120 a 122 cambia el resultado (sin respuestas codificadas)", async () => {
    const p0 = await prepare("EXP-2026-001", A);
    expect(field(p0, "superficie_terreno_m2").candidates.map((c) => c.normalizedValue)).toContain("120");
    const csv = path.join(process.env.TRAZA_FIXTURES_DIR!, "catastro.csv");
    await writeFile(csv, (await readFile(csv, "utf8")).replace("CLAVE-DEMO-001,120,", "CLAVE-DEMO-001,122,"));
    const p1 = await prepare("EXP-2026-001", A);
    expect(p1.revisionId).not.toBe(p0.revisionId);
    expect(field(p1, "superficie_terreno_m2").candidates.map((c) => c.normalizedValue)).toContain("122");
    expect(p1.alerts.find((a) => a.kind === "conflict")?.message).toMatch(/Catastro 122/);
  });
});

describe("SI: proveedor real simulado por un servidor de prueba", () => {
  let server: Server | undefined;
  afterAll(() => server?.close());

  it("propuestas inyectadas (valor falso, línea inexistente) no pasan el verificador", async () => {
    const ref = (await resolveCase(A.personName, A.folio)) as CaseRef;
    const pre = await readAll(ref);
    const terreno = pre.snapshots.find((s) => s.summary.id === "scan")!.records.find((r) => /terreno/.test(r.cells.text.value))!.lineId;
    server = createServer((_req, res) => {
      res.setHeader("Content-Type", "application/json");
      res.end(JSON.stringify({ model: "modelo-prueba", message: { content: JSON.stringify({ fields: [
        { fieldKey: "superficie_terreno_m2", lineId: terreno, value: "180" },
        { fieldKey: "superficie_terreno_m2", lineId: "L99", value: "125" },
      ] }) } }));
    });
    await new Promise<void>((r) => server!.listen(0, "127.0.0.1", r));
    const port = (server.address() as { port: number }).port;
    process.env.SI_PROVIDER = "ollama";
    process.env.SI_URL = `http://127.0.0.1:${port}/api/chat`;
    const { packet } = await buildPacket(ref, pre);
    expect(packet.siExecution).toMatchObject({ mode: "local_si", responseStatus: "used", usedForExtraction: true, modelName: "modelo-prueba" });
    const scanCands = field(packet, "superficie_terreno_m2").candidates.filter((c) => c.evidence.sourceId === "scan");
    expect(scanCands.map((c) => [c.value, c.evidence.verified])).toEqual([["180", false]]);
    expect(packet.siExecution.note).toMatch(/1 propuesta\(s\) apuntaban a líneas o fuentes inexistentes/);
    // Sin respaldo de la escritura, el campo queda respaldado solo por catastro: el 180 no entra.
    expect(field(packet, "superficie_terreno_m2")).toMatchObject({ status: "supported", selectedValue: "120" });
  });

  it("sin red el motor cae en fallback y lo declara", async () => {
    process.env.SI_PROVIDER = "ollama";
    process.env.SI_URL = "http://127.0.0.1:9/api/chat";
    const p = await prepare("EXP-2026-001", A);
    expect(p.siExecution).toMatchObject({ mode: "local_si", usedForExtraction: false, responseStatus: "rejected" });
    expect(p.siExecution.note).toMatch(/falló/);
    expect(field(p, "superficie_terreno_m2").status).toBe("conflict");
  });
});
