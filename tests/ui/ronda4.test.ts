import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CasePacketSchema, FieldStatusSchema } from "@/types/contracts";
import { STATUS, discardAction, splitTitle, validateReviewer } from "@/components/logic";
import { initialState, reducer } from "@/components/state";

const p1 = CasePacketSchema.parse(JSON.parse(readFileSync(join(__dirname, "fixtures", "prepare-EXP-2026-001.json"), "utf8")));
const c1 = { caseId: p1.caseId, personName: p1.personName, folio: p1.folio, templateName: p1.templateName };
const abierto = reducer(reducer(initialState, { type: "prepare_ok", packet: p1 }), { type: "open", key: "superficie_terreno_m2" });

describe("reducer ronda 4", () => {
  it("search_ok conserva preparing", () => {
    const s = reducer(reducer(abierto, { type: "prepare_start" }), { type: "search_ok", cases: [c1] });
    expect(s.preparing).toBe(true);
    expect(s.packet).toBe(p1);
  });
  it("prepare_fail NOT_FOUND conserva opened (no vuelve a la portada)", () => {
    const error = { code: "NOT_FOUND" as const, message: "x" };
    const s = reducer(abierto, { type: "prepare_fail", error });
    expect(s).toEqual({ ...initialState, opened: true, error });
  });
  it("buscar con expediente previo y otro resultado lo descarta sin perder opened", () => {
    const s = reducer(reducer(abierto, { type: "search_start" }), { type: "search_ok", cases: [{ ...c1, caseId: "otro" }] });
    expect(s.packet).toBeNull();
    expect(s.opened).toBe(true);
  });
  it("preparar no deja la búsqueda en loading", () => {
    const s = reducer(reducer(abierto, { type: "search_start" }), { type: "prepare_start" });
    expect(s.search).toBe("idle");
    expect(s.preparing).toBe(true);
  });
  it("discard muestra el aviso y una búsqueda lo quita", () => {
    const s = reducer(abierto, { type: "discard", aviso: "a" });
    expect(s.aviso).toBe("a");
    expect(reducer(s, { type: "search_start" }).aviso).toBeNull();
  });
});

describe("discardAction (respuesta tardía)", () => {
  const started = { caseId: "A", revisionId: "r1" };
  it("recarga solo si sigue el mismo caso, misma revisión y nada en curso", () => {
    expect(discardAction({ caseId: "A", revisionId: "r1" }, started, false)).toBe("reload");
  });
  it("con otra operación en curso o revisión ya renovada solo avisa", () => {
    expect(discardAction({ caseId: "A", revisionId: "r1" }, started, true)).toBe("notice");
    expect(discardAction({ caseId: "A", revisionId: "r2" }, started, false)).toBe("notice");
  });
  it("si se buscó otro caso o no hay paquete, no hace nada", () => {
    expect(discardAction({ caseId: "B", revisionId: "r1" }, started, false)).toBe("none");
    expect(discardAction(null, started, false)).toBe("none");
  });
});

describe("splitTitle", () => {
  it("encaja el nombre exacto, con o sin punto", () => {
    expect(splitTitle("Ficha de trámite predial")).toEqual({ head: "Ficha de trámite", em: "predial", rest: "" });
    expect(splitTitle("ficha de trámite  Predial.")).toMatchObject({ em: "Predial" });
  });
  it("acepta un sufijo entre paréntesis; si no cubre el nombre completo, no hay división (se muestra tal cual)", () => {
    expect(splitTitle("Ficha de trámite predial (borrador)")).toEqual({ head: "Ficha de trámite", em: "predial", rest: "(borrador)" });
    expect(splitTitle("Ficha de trámite predial municipal")).toBeNull();
    expect(splitTitle("Otra plantilla")).toBeNull();
  });
});

describe("STATUS y revisor", () => {
  it("cubre todos los estados del contrato", () => {
    for (const st of FieldStatusSchema.options) {
      expect(STATUS[st].label).toBeTruthy();
      expect(STATUS[st].summary).toBeTruthy();
    }
    expect(Object.keys(STATUS).sort()).toEqual([...FieldStatusSchema.options].sort());
  });
  it("validateReviewer exige 2 caracteres", () => {
    expect(validateReviewer(" a ")).toMatch(/mínimo 2/);
    expect(validateReviewer("Ana")).toBeUndefined();
  });
});

describe("search_ok conserva aviso y error con el paquete", () => {
  it("el paquete obsoleto sigue con su aviso y error", () => {
    const error = { code: "STALE_REVISION" as const, message: "x" };
    let s = reducer(abierto, { type: "search_start" });
    s = reducer(s, { type: "discard", aviso: "aviso" });
    s = reducer(s, { type: "error", error });
    s = reducer(s, { type: "search_ok", cases: [c1] });
    expect(s.packet).toBe(p1);
    expect(s.aviso).toBe("aviso");
    expect(s.error).toEqual(error);
  });
});
