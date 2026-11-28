import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CasePacketSchema, type FieldLedger } from "@/types/contracts";
import {
  adjacentFieldKey, blockerTargets, canReviewField, conflictParts, formatResolutionTime, formatValue,
  rejectedCandidates, scaleBBox, selectableCandidates, validateSearch,
} from "@/components/logic";
import { initialState, reducer } from "@/components/state";

const load = (n: string) => CasePacketSchema.parse(JSON.parse(readFileSync(join(__dirname, "fixtures", n), "utf8")));
const p1 = load("prepare-EXP-2026-001.json");
const ap = load("approve-EXP-2026-001.json");
const sup = p1.fields.find((f) => f.fieldKey === "superficie_terreno_m2")!;

describe("blockerTargets con alertas con fieldKey", () => {
  const alert = (over: object) => ({ id: "a1", kind: "business_warning" as const, severity: "blocking" as const, message: "Revisar el titular", resolved: false, ...over });
  it("agrega la alerta bloqueante de un campo que no estaba listado", () => {
    const t = blockerTargets({ ...p1, alerts: [alert({ fieldKey: "titular" })] });
    expect(t.find((b) => b.fieldKey === "titular")?.text).toBe("Revisar el titular");
  });
  it("no duplica un campo ya listado", () => {
    const t = blockerTargets({ ...p1, alerts: [alert({ fieldKey: "superficie_terreno_m2" })] });
    expect(t.filter((b) => b.fieldKey === "superficie_terreno_m2")).toHaveLength(1);
  });
  it("ignora alertas resueltas o de aviso", () => {
    const t = blockerTargets({ ...ap, alerts: [alert({ fieldKey: "titular", resolved: true }), alert({ id: "a2", fieldKey: "titular", severity: "warning" })] });
    expect(t).toEqual([]);
  });
});

describe("canReviewField", () => {
  const f = (status: FieldLedger["status"]) => ({ ...sup, status });
  const [a, b] = selectableCandidates(sup);
  const same = { ...b, value: a.value };
  it("dos valores distintos: siempre", () => {
    expect(canReviewField(f("supported"), [a, { ...b, value: a.value + "9" }])).toBe(true);
  });
  it("respaldado con valores idénticos: no", () => {
    expect(canReviewField(f("supported"), [a, same])).toBe(false);
    expect(canReviewField(f("human_selected"), [a])).toBe(false);
  });
  it("una opción y estado no resuelto: sí; sin opciones: no", () => {
    expect(canReviewField(f("unverified"), [a])).toBe(true);
    expect(canReviewField(f("conflict"), [])).toBe(false);
  });
});

describe("conflictParts y unidades", () => {
  it("misma unidad: una sola, compartida", () => {
    expect(formatValue(sup)).toBe("120 o 125.00 m²");
    expect(conflictParts(sup)?.sharedUnit).toBe("m²");
  });
  it("unidades distintas: cada valor con la suya", () => {
    const [a, b] = selectableCandidates(sup);
    const f: FieldLedger = { ...sup, candidates: [{ ...a, value: "120 m²" }, { ...b, value: "0.0125 ha" }] };
    expect(formatValue(f)).toBe("120 m² o 0.0125 ha");
    expect(conflictParts(f)?.sharedUnit).toBe("");
  });
  it("no aplica a campos no numéricos ni resueltos", () => {
    expect(conflictParts({ ...sup, kind: "text" })).toBeNull();
    expect(conflictParts({ ...sup, selectedValue: "120" })).toBeNull();
  });
});

describe("candidatos rechazados por campo", () => {
  it("excluye candidatos de otro campo", () => {
    const f = p1.fields.find((x) => x.candidates.some((c) => !c.evidence.verified)) ?? sup;
    const intruso = { ...f.candidates[0], fieldKey: "otro", evidence: { ...f.candidates[0].evidence, verified: false } };
    expect(rejectedCandidates({ ...f, candidates: [...f.candidates, intruso] }).some((c) => c.fieldKey === "otro")).toBe(false);
  });
});

describe("formatResolutionTime", () => {
  const now = new Date("2026-03-04T18:00:00");
  it("hoy: solo la hora", () => expect(formatResolutionTime("2026-03-04T09:05:00", now)).toBe("09:05"));
  it("otro día: fecha y hora", () => expect(formatResolutionTime("2026-03-02T09:05:00", now)).toBe("2 mar 09:05"));
  it("inválida: vacío", () => expect(formatResolutionTime("nada", now)).toBe(""));
});

describe("validateSearch", () => {
  it("solo espacios cuenta como vacío", () => {
    expect(validateSearch("   ", "EXP-1")).toEqual({ name: expect.any(String) });
    expect(validateSearch("Ana", "  ")).toEqual({ folio: expect.any(String) });
    expect(validateSearch(" Ana ", " F ")).toEqual({});
  });
});

describe("adjacentFieldKey", () => {
  const keys = ["a", "b", "c"];
  it("avanza, retrocede y da la vuelta", () => {
    expect(adjacentFieldKey(keys, "a", 1)).toBe("b");
    expect(adjacentFieldKey(keys, "a", -1)).toBe("c");
    expect(adjacentFieldKey(keys, "c", 1)).toBe("a");
  });
  it("sin campo activo: primero o último; sin campos: null", () => {
    expect(adjacentFieldKey(keys, null, 1)).toBe("a");
    expect(adjacentFieldKey(keys, null, -1)).toBe("c");
    expect(adjacentFieldKey([], null, 1)).toBeNull();
  });
});

describe("scaleBBox con margen", () => {
  it("amplía el recuadro alrededor de la línea", () => {
    expect(scaleBBox({ x: 100, y: 200, w: 400, h: 20 }, 1000, 1000, 500, 250, 5)).toEqual({ left: 45, top: 45, width: 210, height: 15 });
  });
});

describe("reducer: layout de trabajo", () => {
  const abierto = reducer(reducer(initialState, { type: "prepare_ok", packet: p1 }), { type: "open", key: "superficie_terreno_m2" });
  it("search_start conserva la ficha abierta", () => {
    const s = reducer(abierto, { type: "search_start" });
    expect(s.packet).toBe(p1);
    expect(s.activeKey).toBe("superficie_terreno_m2");
    expect(s.search).toBe("loading");
  });
  it("search_ok sin ese caso quita la ficha pero recuerda que hubo expediente", () => {
    const s = reducer(reducer(abierto, { type: "search_start" }), { type: "search_ok", cases: [] });
    expect(s.packet).toBeNull();
    expect(s.opened).toBe(true);
  });
  it("search_ok con el mismo caso conserva la ficha", () => {
    const c = { caseId: p1.caseId, personName: p1.personName, folio: p1.folio, templateName: p1.templateName };
    const s = reducer(abierto, { type: "search_ok", cases: [c] });
    expect(s.packet).toBe(p1);
    expect(s.matches).toEqual([c]);
  });
  it("sin expediente previo se queda en la portada", () => {
    expect(reducer(initialState, { type: "search_ok", cases: [] }).opened).toBe(false);
  });
  it("un fallo de red no destruye la ficha", () => {
    const s = reducer(abierto, { type: "search_fail", error: { code: "NETWORK", message: "x" } });
    expect(s.packet).toBe(p1);
    expect(s.error?.code).toBe("NETWORK");
  });
  it("prepare_cancel deja de esperar con aviso", () => {
    const s = reducer(reducer(abierto, { type: "prepare_start" }), { type: "prepare_cancel", notice: "n" });
    expect(s.preparing).toBe(false);
    expect(s.notice).toBe("n");
    expect(s.packet).toBe(p1);
  });
});
