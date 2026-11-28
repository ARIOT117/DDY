import { describe, expect, it } from "vitest";
import { initialState, reducer } from "@/components/state";
import { CasePacketSchema } from "@/types/contracts";
import raw from "./fixtures/prepare-EXP-2026-001.json";

const maria = CasePacketSchema.parse(raw);

describe("reducer de búsqueda", () => {
  it("un error de búsqueda no se presenta como búsqueda vacía", () => {
    const s = reducer(reducer(initialState, { type: "search_start" }), {
      type: "search_fail",
      error: { code: "NETWORK", message: "Sin conexión" },
    });
    expect(s.search).toBe("idle");
    expect(s.matches).toEqual([]);
    expect(s.error?.code).toBe("NETWORK");
  });
  it("una búsqueda vacía limpia el expediente previo", () => {
    const previo = reducer(initialState, { type: "prepare_ok", packet: maria });
    const abierto = reducer(previo, { type: "open", key: "superficie_terreno_m2" });
    const s = reducer(reducer(abierto, { type: "search_start" }), { type: "search_ok", cases: [] });
    expect(s.search).toBe("done");
    expect(s.matches).toEqual([]);
    expect(s.packet).toBeNull();
    expect(s.activeKey).toBeNull();
  });
  it("un 404 al preparar descarta la hoja, la coincidencia y su evidencia, pero conserva opened", () => {
    const loaded = reducer(initialState, { type: "prepare_ok", packet: maria });
    const open = reducer(loaded, { type: "open", key: "titular" });
    const error = { code: "NOT_FOUND" as const, message: "Expediente inexistente" };
    expect(reducer(open, { type: "prepare_fail", error })).toEqual({ ...initialState, opened: true, error });
  });
});
