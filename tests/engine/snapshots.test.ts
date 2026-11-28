import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ApiErrorSchema, CasePacketSchema, CaseSearchResponseSchema } from "@/types/contracts";

const load = (f: string): unknown => JSON.parse(readFileSync(`fixtures/api-snapshots/${f}`, "utf8"));

describe("snapshots reales de la API cumplen el contrato", () => {
  it.each(["prepare-EXP-2026-001.json", "prepare-EXP-2026-002.json", "approve-EXP-2026-001.json"])("%s", (f) => {
    expect(CasePacketSchema.safeParse(load(f)).success).toBe(true);
  });
  it("errores y búsqueda vacía", () => {
    expect(ApiErrorSchema.parse(load("error-409-stale.json")).error.code).toBe("STALE_REVISION");
    expect(CaseSearchResponseSchema.parse(load("search-empty.json")).cases).toEqual([]);
  });
});
