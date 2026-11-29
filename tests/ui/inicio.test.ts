import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { CasePacketSchema } from "@/types/contracts";
import { DEMO, DEMO_URL, dondeDe } from "@/components/inicio/demo";
import { NAV_CABECERA, NAV_PIE, radioSiguiente, vistaDe } from "@/components/inicio/logic";
import { readCaseUrl } from "@/components/logic";

const carlos = CasePacketSchema.parse(JSON.parse(readFileSync(join(__dirname, "fixtures", "prepare-EXP-2026-002.json"), "utf8")));

describe("fragmento de ejemplo = fixture de Carlos", () => {
  it("expediente y titular", () => {
    expect(DEMO.folio).toBe(carlos.folio);
    expect(DEMO.personName).toBe(carlos.personName);
  });
  for (const c of DEMO.campos) {
    it(`${c.fieldKey}: valor, estado, fuentes y citas`, () => {
      const f = carlos.fields.find((x) => x.fieldKey === c.fieldKey)!;
      expect(f.label).toBe(c.label);
      expect(f.selectedValue).toBe(c.valor);
      expect(f.status).toBe(c.status);
      expect(f.blocking).toBe(c.blocking);
      for (const src of c.fuentes) {
        const ev = f.candidates.map((k) => k.evidence).find((e) => e.sourceId === src.sourceId && e.quote === src.cita);
        expect(ev, `${src.sourceId} ${src.cita}`).toBeDefined();
        expect(dondeDe(ev!.lineId!)).toBe(src.donde.replace(/^.* · /, ""));
      }
      if (c.propuesta) {
        const k = f.candidates.find((x) => x.value === c.propuesta)!;
        expect(k.evidence.verified).toBe(false);
      }
      if (c.aviso) expect(carlos.alerts.some((a) => a.fieldKey === c.fieldKey && a.message === c.aviso && a.severity === "blocking")).toBe(true);
    });
  }
  it("la URL del ejemplo abre Carlos en el folio registral", () => {
    const [path, rest] = DEMO_URL.split("?");
    expect(path).toBe("/");
    const [search, hash] = rest.split("#");
    expect(readCaseUrl(`?${search}`, `#${hash}`)).toMatchObject({ name: DEMO.personName, folio: DEMO.folio, fieldKey: "folio_registral" });
  });
});

describe("vistaDe", () => {
  it("decide por ruta y consulta", () => {
    expect(vistaDe("/", "")).toBe("inicio");
    expect(vistaDe("/", "?fondo=liso")).toBe("inicio");
    expect(vistaDe("/", "?nombre=Carlos&folio=EXP-2026-002")).toBe("app");
    expect(vistaDe("/buscar", "")).toBe("buscar");
    expect(vistaDe("/buscar/", "")).toBe("buscar");
    expect(vistaDe("/buscar", "?nombre=A&folio=B")).toBe("app");
    expect(vistaDe("/", "?nombre=Carlos")).toBe("inicio");
  });
});

describe("navegación", () => {
  it("ningún enlace con href vacío o «#» solo", () => {
    for (const e of [...NAV_CABECERA, ...NAV_PIE]) {
      expect(e.texto.trim()).not.toBe("");
      expect(e.href.trim()).not.toBe("");
      expect(e.href).not.toBe("#");
    }
  });
});

describe("radioSiguiente", () => {
  it("flechas con vuelta, Home y End", () => {
    expect(radioSiguiente(0, "ArrowDown", 2)).toBe(1);
    expect(radioSiguiente(1, "ArrowRight", 2)).toBe(0);
    expect(radioSiguiente(0, "ArrowUp", 2)).toBe(1);
    expect(radioSiguiente(1, "ArrowLeft", 2)).toBe(0);
    expect(radioSiguiente(1, "Home", 2)).toBe(0);
    expect(radioSiguiente(0, "End", 2)).toBe(1);
    expect(radioSiguiente(0, "a", 2)).toBeNull();
    expect(radioSiguiente(0, "ArrowDown", 0)).toBeNull();
  });
});
