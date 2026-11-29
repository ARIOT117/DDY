import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CasePacketSchema } from "@/types/contracts";
import { blockerTargets, caseUrl, formatClock, formatElapsed, homeUrl, readCaseUrl } from "@/components/logic";

const load = (n: string) => CasePacketSchema.parse(JSON.parse(readFileSync(join(__dirname, "fixtures", n), "utf8")));
const p1 = load("prepare-EXP-2026-001.json");
const p2 = load("prepare-EXP-2026-002.json");
const ap = load("approve-EXP-2026-001.json");

describe("blockerTargets", () => {
  it("María: la superficie apunta a su campo y es conflicto", () => {
    const t = blockerTargets(p1);
    expect(t).toHaveLength(1);
    expect(t[0]).toMatchObject({ fieldKey: "superficie_terreno_m2", conflict: true });
  });
  it("Carlos: el folio registral apunta a su campo", () => {
    const t = blockerTargets(p2);
    expect(t.map((b) => b.fieldKey)).toContain("folio_registral");
  });
  it("aprobada: sin bloqueos", () => {
    expect(blockerTargets(ap)).toEqual([]);
  });
});

describe("formatElapsed", () => {
  it("formatea m:ss", () => {
    expect(formatElapsed(0)).toBe("0:00");
    expect(formatElapsed(7)).toBe("0:07");
    expect(formatElapsed(65)).toBe("1:05");
    expect(formatElapsed(600)).toBe("10:00");
  });
  it("tolera valores raros", () => {
    expect(formatElapsed(-3)).toBe("0:00");
    expect(formatElapsed(NaN)).toBe("0:00");
    expect(formatElapsed(7.9)).toBe("0:07");
  });
});

describe("URL del expediente", () => {
  it("ida y vuelta con acentos y espacios", () => {
    const url = caseUrl("María Elena Torres", "EXP-2026-001", "superficie_terreno_m2");
    expect(url).toBe("/?nombre=Mar%C3%ADa%20Elena%20Torres&folio=EXP-2026-001#campo=superficie_terreno_m2");
    const [path, hash] = url.split("#");
    const r = readCaseUrl(path.slice(path.indexOf("?")), `#${hash}`);
    expect(r).toEqual({ name: "María Elena Torres", folio: "EXP-2026-001", fieldKey: "superficie_terreno_m2", liso: false });
  });
  it("sin campo no hay hash; hash vacío o ajeno se ignora", () => {
    expect(caseUrl("A B", "F1")).toBe("/?nombre=A%20B&folio=F1");
    expect(readCaseUrl("?nombre=A&folio=F", "").fieldKey).toBeNull();
    expect(readCaseUrl("?nombre=A&folio=F", "#").fieldKey).toBeNull();
    expect(readCaseUrl("?nombre=A&folio=F", "#campo=").fieldKey).toBeNull();
    expect(readCaseUrl("?nombre=A&folio=F", "#otro").fieldKey).toBeNull();
  });
  it("acepta + como espacio y hash codificado", () => {
    const r = readCaseUrl("?nombre=Ana+Mar%C3%ADa&folio=X", "#campo=a%20b");
    expect(r).toMatchObject({ name: "Ana María", folio: "X", fieldKey: "a b" });
  });
  it("faltan datos: nulos", () => {
    expect(readCaseUrl("", "")).toEqual({ name: null, folio: null, fieldKey: null, liso: false });
    expect(readCaseUrl("?nombre=Ana", "").folio).toBeNull();
  });
  it("conserva fondo=liso", () => {
    expect(caseUrl("A", "F", null, true)).toBe("/?nombre=A&folio=F&fondo=liso");
    expect(readCaseUrl("?fondo=liso", "").liso).toBe(true);
    expect(readCaseUrl("?nombre=A&folio=F&fondo=liso", "").liso).toBe(true);
    expect(homeUrl(true)).toBe("/?fondo=liso");
    expect(homeUrl()).toBe("/");
  });
  it("hash con % mal formado no rompe", () => {
    expect(readCaseUrl("?nombre=A&folio=F", "#campo=%E0%A4%A").fieldKey).toBeNull();
  });
});

describe("formatClock", () => {
  it("HH:MM local", () => {
    expect(formatClock("2026-03-04T09:05:00")).toBe("09:05");
    expect(formatClock("no es fecha")).toBe("");
  });
});
