import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CasePacketSchema, type CasePacket } from "@/types/contracts";
import {
  addRecent, blockerTargets, conflictParts, formatLabel, formatValue, parseRecents, sinOpcionesText, titleForStatus, visibleAlerts, visorZoom,
} from "@/components/logic";
import { initialState, reducer } from "@/components/state";

const load = (n: string) => CasePacketSchema.parse(JSON.parse(readFileSync(join(__dirname, "fixtures", n), "utf8")));
const p1 = load("prepare-EXP-2026-001.json");
const p2 = load("prepare-EXP-2026-002.json");
const ap = load("approve-EXP-2026-001.json");
const otra: CasePacket = { ...p1, revisionId: "rev-otra" };

describe("staleRevisionId", () => {
  const cargado = reducer(initialState, { type: "prepare_ok", packet: p1 });
  const stale = reducer(reducer(cargado, { type: "open", key: "titular" }), { type: "stale" });
  it("se activa, cierra Rayos X y no es un error", () => {
    expect(stale.staleRevisionId).toBe(p1.revisionId);
    expect(stale.activeKey).toBeNull();
    expect(stale.error).toBeNull();
  });
  it("sobrevive a buscar, preparar, cancelar y fallar la recarga", () => {
    const err = { code: "NETWORK" as const, message: "x" };
    let s = reducer(stale, { type: "search_start" });
    expect(s.staleRevisionId).toBe(p1.revisionId);
    s = reducer(reducer(stale, { type: "search_ok", cases: [{ caseId: p1.caseId, personName: p1.personName, folio: p1.folio, templateName: p1.templateName }] }), { type: "prepare_start" });
    expect(s.staleRevisionId).toBe(p1.revisionId);
    expect(reducer(s, { type: "prepare_fail", error: err }).staleRevisionId).toBe(p1.revisionId);
    expect(reducer(s, { type: "prepare_cancel", notice: "n" }).staleRevisionId).toBe(p1.revisionId);
  });
  it("solo se limpia con un paquete de otra revisión", () => {
    expect(reducer(stale, { type: "prepare_ok", packet: p1 }).staleRevisionId).toBe(p1.revisionId);
    expect(reducer(stale, { type: "prepare_ok", packet: otra }).staleRevisionId).toBeNull();
    expect(reducer(stale, { type: "packet", packet: otra }).staleRevisionId).toBeNull();
  });
});

describe("prepare_start", () => {
  it("cierra Rayos X, limpia el aviso y recuerda el caso", () => {
    const abierto = reducer(reducer(reducer(initialState, { type: "prepare_ok", packet: p1 }), { type: "open", key: "titular", quiet: true }), { type: "discard", aviso: "a" });
    expect(abierto.quiet).toBe(true);
    const s = reducer(abierto, { type: "prepare_start", caseId: "EXP-1" });
    expect(s.activeKey).toBeNull();
    expect(s.aviso).toBeNull();
    expect(s.preparingCaseId).toBe("EXP-1");
    expect(reducer(s, { type: "prepare_ok", packet: p1 }).preparingCaseId).toBeNull();
  });
  it("open sin quiet no es silencioso", () => {
    expect(reducer(initialState, { type: "open", key: "k" }).quiet).toBe(false);
  });
});

describe("conflictParts con unidades distintas", () => {
  const base = p1.fields.find((f) => f.fieldKey === "superficie_terreno_m2")!;
  const con = (valores: string[]) => ({
    ...base,
    candidates: valores.map((value, i) => ({ ...base.candidates[0], id: `c${i}`, value })),
  });
  it("una propuesta sin unidad toma la del rótulo", () => {
    expect(formatValue(con(["120", "0.0125 ha"]))).toBe("120 m² o 0.0125 ha");
    expect(conflictParts(con(["120", "0.0125 ha"]))?.sharedUnit).toBe("");
  });
  it("misma unidad efectiva: se comparte", () => {
    expect(formatValue(con(["120", "125.00 m²"]))).toBe("120 o 125.00 m²");
  });
});

describe("recientes", () => {
  const a = { personName: "Ana", folio: "EXP-1" };
  const b = { personName: "Beto", folio: "EXP-2" };
  it("el último abierto va primero y sin duplicados por folio", () => {
    expect(addRecent([a, b], { personName: "Beto", folio: "exp-2" })).toEqual([{ personName: "Beto", folio: "exp-2" }, a]);
  });
  it("máximo 5", () => {
    const seis = Array.from({ length: 6 }, (_, i) => ({ personName: `P${i}`, folio: `EXP-${i}` })).reduce((l, r) => addRecent(l, r), [] as typeof a[]);
    expect(seis).toHaveLength(5);
    expect(seis[0].folio).toBe("EXP-5");
    expect(seis.some((r) => r.folio === "EXP-0")).toBe(false);
  });
  it("lo guardado con mala forma se ignora", () => {
    expect(parseRecents(null)).toEqual([]);
    expect(parseRecents("{")).toEqual([]);
    expect(parseRecents(JSON.stringify([a, { x: 1 }, 3]))).toEqual([a]);
  });
});

describe("avisos y bloqueos", () => {
  it("Carlos: el aviso bloqueante ya listado arriba no se repite", () => {
    expect(p2.alerts).toHaveLength(1);
    expect(visibleAlerts(p2)).toEqual([]);
  });
  it("los avisos no bloqueantes y los resueltos se conservan", () => {
    const extra = { id: "i", kind: "ocr_uncertain" as const, severity: "warning" as const, resolved: false, message: "m" };
    const resuelto = { ...p2.alerts[0], id: "r", resolved: true };
    expect(visibleAlerts({ ...p2, alerts: [...p2.alerts, extra, resuelto] }).map((a) => a.id)).toEqual(["i", "r"]);
  });
  it("sin bloqueos pero needs_review: el servidor manda", () => {
    const sinCampos: CasePacket = { ...p1, fields: p1.fields.map((f) => ({ ...f, blocking: false, status: "supported", selectedValue: f.selectedValue ?? "x" })), alerts: [] };
    expect(blockerTargets({ ...sinCampos, status: "needs_review" }).map((b) => b.text)).toEqual(["El servidor aún no marca la hoja como lista para aprobar"]);
    expect(blockerTargets({ ...sinCampos, status: "ready_to_approve" })).toEqual([]);
    expect(blockerTargets(ap)).toEqual([]);
  });
});

describe("textos derivados de los datos", () => {
  it("Carlos: nombra fuente y línea de la evidencia rechazada", () => {
    const f = p2.fields.find((x) => x.fieldKey === "folio_registral")!;
    expect(sinOpcionesText(p2, f)).toBe("Escritura ficticia escaneada (línea L09): la línea no tiene el rótulo de «Folio registral». Corrige la fuente y reprocesa.");
  });
  it("sin evidencia rechazada, texto genérico", () => {
    const f = { ...p2.fields.find((x) => x.fieldKey === "folio_registral")!, candidates: [] };
    expect(sinOpcionesText(p2, f)).toMatch(/Corrige la fuente y reprocesa\.$/);
  });
  it("«(borrador)» no acompaña a una hoja aprobada", () => {
    expect(titleForStatus("Ficha de trámite predial (borrador)", "approved")).toBe("Ficha de trámite predial (aprobada)");
    expect(titleForStatus("Ficha de trámite predial (borrador)", "needs_review")).toBe("Ficha de trámite predial (borrador)");
  });
  it("formatos en lenguaje llano", () => {
    expect(formatLabel("PNG+OCR")).toBe("Imagen leída (OCR)");
    expect(formatLabel("CSV")).toBe("Tabla");
    expect(formatLabel("XML")).toBe("XML");
  });
});

describe("zoom del visor móvil", () => {
  it("el recuadro cabe entero, entre 1× y 2×", () => {
    expect(visorZoom(360, 10, 1000)).toBe(2);
    const z = visorZoom(360, 800, 1000);
    expect(z).toBeGreaterThanOrEqual(1);
    expect(z).toBeLessThan(2);
    expect(visorZoom(360, 5000, 1000)).toBe(1);
    expect(visorZoom(0, 10, 1000)).toBe(2);
  });
});

/* Contraste WCAG: se leen los tokens reales de globals.css. */
const css = readFileSync(join(__dirname, "../../src/app/globals.css"), "utf8");
const tokens = (bloque: string) => Object.fromEntries([...bloque.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\b/g)].map((m) => [m[1], m[2]]));
const claro = tokens(css.slice(css.indexOf(":root"), css.indexOf("* { box-sizing")));
const oscuroBloque = css.slice(css.indexOf("prefers-color-scheme: dark"));
const oscuro = { ...claro, ...tokens(oscuroBloque.slice(0, oscuroBloque.indexOf("html.textura"))) };

const lum = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

// [primer plano, fondo, mínimo]: 4.5 texto, 3 elementos de interfaz
const PARES: [string, string, number][] = [
  ["grafito", "papel", 4.5], ["grafito", "fondo", 4.5], ["suave", "papel", 4.5], ["suave", "fondo", 4.5],
  ["tinta", "papel", 4.5], ["papel", "tinta", 4.5], ["papel", "vino-hover", 4.5], ["tinta", "fondo", 4.5],
  ["ambar", "papel", 4.5], ["ambar", "ambar-tinte", 4.5], ["grafito", "ambar-tinte", 4.5], ["suave", "ambar-tinte", 4.5],
  ["pino", "papel", 4.5], ["pino", "pino-tinte", 4.5], ["tinta", "vino-tinte", 4.5], ["grafito", "vino-tinte", 4.5],
  ["grafito", "campo", 4.5], ["suave", "campo", 4.5], ["tinta", "hoja-hover", 4.5], ["suave", "hoja-hover", 4.5],
  ["papel", "vino-apagado", 4.5], ["foco", "papel", 3], ["foco", "fondo", 3], ["borde-campo", "campo", 3],
];

describe.each([["claro", claro], ["oscuro", oscuro]] as const)("contraste modo %s", (_n, t) => {
  it.each(PARES)("%s sobre %s ≥ %s", (fg, bg, min) => {
    expect(ratio(t[fg], t[bg])).toBeGreaterThanOrEqual(min);
  });
});

describe("modo oscuro", () => {
  it("redefine solo tokens y cambia fondo y papel", () => {
    const bloque = oscuroBloque.slice(0, oscuroBloque.indexOf("html.textura"));
    expect(bloque).not.toMatch(/\.[a-z]/);
    expect(oscuro.fondo).not.toBe(claro.fondo);
    expect(lum(oscuro.papel)).toBeLessThan(0.05);
  });
});

describe("reducer home (Atrás a la URL sin expediente)", () => {
  it("quita la hoja y deja la búsqueda en idle sin mensaje de «no hay»", () => {
    const abierto = reducer(reducer(initialState, { type: "prepare_ok", packet: p1 }), { type: "stale" });
    const s = reducer(abierto, { type: "home" });
    expect(s.packet).toBeNull();
    expect(s.search).toBe("idle");
    expect(s.matches).toEqual([]);
    expect(s.opened).toBe(true);
    expect(s.staleRevisionId).toBe(p1.revisionId);
  });
});
