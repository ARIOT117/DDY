import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CasePacketSchema, CaseSearchResponseSchema, ApiErrorSchema } from "@/types/contracts";
import {
  blockerTargets, rejectedCandidates, scaleBBox, selectableCandidates, STATUS, validateReview, formatValue, sourceName,
} from "@/components/logic";

const load = (n: string) => JSON.parse(readFileSync(join(__dirname, "fixtures", n), "utf8"));
const p1 = CasePacketSchema.parse(load("prepare-EXP-2026-001.json"));
const p2 = CasePacketSchema.parse(load("prepare-EXP-2026-002.json"));
const ap = CasePacketSchema.parse(load("approve-EXP-2026-001.json"));
const field = (p: typeof p1, k: string) => p.fields.find((f) => f.fieldKey === k)!;

describe("snapshots reales", () => {
  it("validan contra el contrato", () => {
    expect(CaseSearchResponseSchema.parse(load("search-empty.json")).cases).toEqual([]);
    expect(ApiErrorSchema.parse(load("error-409-stale.json")).error.code).toBe("STALE_REVISION");
  });
});

describe("blockerTargets (texto)", () => {
  it("Carlos: falta folio registral", () => {
    expect(blockerTargets(p2).map((b) => b.text)).toContain("Falta el folio registral para aprobar");
  });
  it("María Elena: menciona la superficie", () => {
    expect(blockerTargets(p1).map((b) => b.text).join(" ")).toMatch(/superficie/i);
  });
  it("aprobado: vacío", () => {
    expect(blockerTargets(ap)).toEqual([]);
  });
});

describe("candidatos", () => {
  it("titular aprobado tiene 1 rechazado", () => {
    expect(rejectedCandidates(field(ap, "titular"))).toHaveLength(1);
    expect(selectableCandidates(field(ap, "titular"))).toHaveLength(1);
  });
  it("folio de Carlos: 0 seleccionables", () => {
    expect(selectableCandidates(field(p2, "folio_registral"))).toHaveLength(0);
    expect(rejectedCandidates(field(p2, "folio_registral"))).toHaveLength(1);
  });
  it("conflicto de superficie: 2 seleccionables y valor legible", () => {
    const f = field(p1, "superficie_terreno_m2");
    expect(selectableCandidates(f)).toHaveLength(2);
    expect(formatValue(f)).toBe("120 o 125.00 m²");
  });
});

describe("helpers", () => {
  it("validateReview recorta espacios", () => {
    expect(validateReview({ reviewer: "  a ", reason: "  ab  " })).toEqual({
      reviewer: expect.any(String),
      reason: expect.any(String),
    });
    expect(validateReview({ reviewer: " Ana ", reason: " por x " })).toEqual({});
  });
  it("scaleBBox escala a píxeles renderizados", () => {
    expect(scaleBBox({ x: 100, y: 200, w: 400, h: 20 }, 1000, 1000, 500, 250)).toEqual({ left: 50, top: 50, width: 200, height: 5 });
    expect(scaleBBox({ x: 1, y: 1, w: 1, h: 1 }, 0, 0, 10, 10).width).toBe(0);
  });
  it("STATUS trae texto y símbolo", () => {
    expect(STATUS.conflict).toMatchObject({ label: "Conflicto", symbol: "△", tone: "ambar" });
    expect(STATUS.human_selected.tone).toBe("pino");
  });
  it("sourceName cae al id si no existe", () => {
    expect(sourceName(p1, "nope")).toBe("nope");
    expect(sourceName(p1, "catastro")).toMatch(/Catastro/);
  });
});

import { displayValue, unitFromLabel } from "@/components/logic";

describe("unidad desde el rótulo", () => {
  it("extrae la unidad entre paréntesis finales", () => {
    expect(unitFromLabel("Superficie del terreno (m²)")).toBe("m²");
    expect(unitFromLabel("Titular")).toBe("");
  });
  it("agrega unidad solo en números sin unidad y no cambia el valor con unidad", () => {
    const f = p1.fields.find((x) => x.fieldKey === "superficie_terreno_m2")!;
    expect(displayValue(f, "120")).toBe("120 m²");
    expect(displayValue(f, "125.00 m²")).toBe("125.00 m²");
    const t = p1.fields.find((x) => x.fieldKey === "titular")!;
    expect(displayValue(t, "120")).toBe("120");
  });
});
