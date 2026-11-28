import { describe, expect, it } from "vitest";
import {
  ApiErrorSchema, ApproveBodySchema, CasePacketSchema, CaseSearchQuerySchema, CaseSearchResponseSchema,
  ExportBodySchema, PrepareBodySchema, ReviewBodySchema, SiExecutionSchema, type CasePacket,
} from "@/types/contracts";
import { mockCasePacket, mockEmptySearch, mockNotFoundError, mockSearchResponse, mockStaleRevisionError } from "@/mocks/mockCasePacket";

const clone = (): CasePacket => structuredClone(mockCasePacket);

describe("mock", () => {
  it("CasePacket, búsquedas y errores son válidos", () => {
    expect(CasePacketSchema.parse(mockCasePacket).caseId).toBe("EXP-2026-001");
    CaseSearchResponseSchema.parse(mockSearchResponse);
    CaseSearchResponseSchema.parse(mockEmptySearch);
    ApiErrorSchema.parse(mockNotFoundError);
    ApiErrorSchema.parse(mockStaleRevisionError);
  });
  it("el mock nunca se presenta como SI real", () => {
    expect(mockCasePacket.siExecution.mode).toBe("deterministic_fallback");
    expect(mockCasePacket.siExecution.usedForExtraction).toBe(false);
  });
  it("conflicto central 125 vs 120 del mismo predio, bloqueante y sin elegir", () => {
    const f = mockCasePacket.fields.find((x) => x.fieldKey === "superficie_terreno_m2")!;
    expect(f.status).toBe("conflict");
    expect(f.blocking).toBe(true);
    expect(f.selectedValue).toBeNull();
    expect(f.candidates.map((c) => c.normalizedValue).sort()).toEqual(["120", "125"]);
    expect(new Set(f.candidates.map((c) => c.evidence.sameEntityKey)).size).toBe(1);
  });
});

describe("invariantes del CasePacket", () => {
  it("rechaza campos extra (p.ej. 'hacked')", () => {
    expect(CasePacketSchema.safeParse({ ...clone(), hacked: true }).success).toBe(false);
  });
  it("rechaza approved con bloqueo abierto o aprobación de otra revisión", () => {
    const p = clone();
    p.status = "approved";
    p.approval = { reviewer: "Revisor Demo", approvedAt: "2026-11-28T10:00:00Z", revisionId: p.revisionId };
    expect(CasePacketSchema.safeParse(p).success).toBe(false); // conflicto sigue abierto
    p.fields = p.fields.filter((f) => !f.blocking);
    p.alerts = p.alerts.filter((a) => a.severity !== "blocking");
    expect(CasePacketSchema.safeParse(p).success).toBe(true);
    p.approval.revisionId = "rev-vieja";
    expect(CasePacketSchema.safeParse(p).success).toBe(false);
  });
  it("human_selected exige resolución que apunte a candidato existente", () => {
    const p = clone();
    const f = p.fields.find((x) => x.fieldKey === "superficie_terreno_m2")!;
    Object.assign(f, { status: "human_selected", blocking: false, selectedValue: "120" });
    expect(CasePacketSchema.safeParse(p).success).toBe(false);
    f.resolution = { selectedCandidateId: "no-existe", finalValue: "120", reason: "x", reviewer: "R", at: "2026-11-28T10:00:00Z" };
    expect(CasePacketSchema.safeParse(p).success).toBe(false);
    f.resolution.selectedCandidateId = "cand-sup-cat";
    expect(CasePacketSchema.safeParse(p).success).toBe(true);
  });
  it("candidato cuya evidencia es de otro campo se rechaza", () => {
    const p = clone();
    p.fields[0].candidates[0].evidence.fieldKey = "superficie_terreno_m2";
    expect(CasePacketSchema.safeParse(p).success).toBe(false);
  });
});

describe("SiExecution honesto", () => {
  it("fallback no puede declarar uso ni modelo", () => {
    expect(SiExecutionSchema.safeParse({ mode: "deterministic_fallback", usedForExtraction: true, responseStatus: "used", note: "x" }).success).toBe(false);
    expect(SiExecutionSchema.safeParse({ mode: "deterministic_fallback", usedForExtraction: false, responseStatus: "not_executed", modelName: "m", note: "x" }).success).toBe(false);
  });
  it("live_si usado exige modelName", () => {
    expect(SiExecutionSchema.safeParse({ mode: "live_si", usedForExtraction: true, responseStatus: "used", note: "x" }).success).toBe(false);
    expect(SiExecutionSchema.safeParse({ mode: "live_si", usedForExtraction: true, responseStatus: "used", modelName: "m", note: "x" }).success).toBe(true);
  });
});

describe("cuerpos HTTP", () => {
  it("aceptan entradas válidas", () => {
    CaseSearchQuerySchema.parse({ name: "María Elena Torres", folio: "EXP-2026-001" });
    PrepareBodySchema.parse({ personName: "María Elena Torres", folio: "EXP-999" });
    ReviewBodySchema.parse({ revisionId: "r1", fieldKey: "superficie_terreno_m2", selectedCandidateId: "c", reason: "Escritura vigente", reviewer: "R" });
    ApproveBodySchema.parse({ revisionId: "r1", reviewer: "R" });
    ExportBodySchema.parse({ revisionId: "r1" });
  });
  it("rechazan estado enviado por el navegador y entradas peligrosas", () => {
    expect(ApproveBodySchema.safeParse({ revisionId: "r1", reviewer: "R", approved: true }).success).toBe(false);
    expect(ReviewBodySchema.safeParse({ revisionId: "r1", fieldKey: "f", selectedCandidateId: "c", reason: "x", reviewer: "R", verified: true }).success).toBe(false);
    expect(PrepareBodySchema.safeParse({ personName: "X", folio: "../../etc/passwd" }).success).toBe(false);
    expect(ReviewBodySchema.safeParse({ revisionId: "r1", fieldKey: "f", selectedCandidateId: "c", reason: "   ", reviewer: "R" }).success).toBe(false);
  });
  it("error con código desconocido se rechaza", () => {
    expect(ApiErrorSchema.safeParse({ error: { code: "WHATEVER", message: "x" } }).success).toBe(false);
  });
});
