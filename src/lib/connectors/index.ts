/**
 * Cinco lectores locales de fuentes SIMULADAS + la escritura escaneada.
 * Ninguno se conecta a sistemas reales. Cada uno lee su archivo con su propio parser
 * y devuelve registros con localizador, cita original y hash de la fuente.
 */
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { XMLParser } from "fast-xml-parser";
import type { BBox, SourceFormat, SourceKind, SourceSummary } from "@/types/contracts";
import { parseCsv } from "./csv";

export const fixturesDir = () => process.env.TRAZA_FIXTURES_DIR ?? path.join(process.cwd(), "fixtures");

export interface Cell {
  value: string;
  /** Texto literal de la fuente que respalda el valor. */
  quote: string;
  locator: string;
}

export interface SourceRecord {
  lineId: string;
  /** Llave de la entidad del registro (id de cliente, folio o clave de predio). "" en la escritura. */
  entity: string;
  cells: Record<string, Cell>;
  page?: number;
  bbox?: BBox;
  confidence?: number;
}

export interface Snapshot {
  summary: SourceSummary;
  version: string;
  records: SourceRecord[];
}

export const hash = (b: Buffer | string) => createHash("sha256").update(b).digest("hex").slice(0, 16);

interface StructuredConnector {
  id: string;
  kind: Exclude<SourceKind, "scan" | "manual">;
  name: string;
  format: SourceFormat;
  file: string;
  parse(raw: string): SourceRecord[];
}

const jsonCells = (file: string, base: string, obj: Record<string, unknown>): Record<string, Cell> =>
  Object.fromEntries(
    Object.entries(obj)
      .filter(([, v]) => typeof v === "string")
      .map(([k, v]) => [k, { value: v as string, quote: `"${k}": ${JSON.stringify(v)}`, locator: `${file}#/${base}/${k}` }]),
  );

const csvRecords = (file: string, entityCol: string) => (raw: string): SourceRecord[] =>
  parseCsv(raw).rows.map((r) => ({
    lineId: `fila=${r.row}`,
    entity: r.values[entityCol] ?? "",
    cells: Object.fromEntries(
      Object.entries(r.values).map(([k, v]) => [k, { value: v, quote: r.raw, locator: `${file}#fila=${r.row}#columna=${k}` }]),
    ),
  }));

export const STRUCTURED: StructuredConnector[] = [
  {
    id: "crm", kind: "crm", name: "CRM (fuente simulada)", format: "JSON", file: "crm.json",
    parse(raw) {
      const data = JSON.parse(raw) as { clientes?: Record<string, unknown>[] };
      return (data.clientes ?? []).map((c, i) => ({
        lineId: `clientes/${i}`, entity: String(c.id ?? ""), cells: jsonCells("crm.json", `clientes/${i}`, c),
      }));
    },
  },
  {
    id: "expedientes", kind: "expedientes", name: "Gestor de expedientes (fuente simulada)", format: "JSON", file: "expedientes.json",
    parse(raw) {
      const data = JSON.parse(raw) as { expedientes?: Record<string, unknown>[] };
      return (data.expedientes ?? []).map((e, i) => ({
        lineId: `expedientes/${i}`, entity: String(e.folio ?? ""), cells: jsonCells("expedientes.json", `expedientes/${i}`, e),
      }));
    },
  },
  { id: "catastro", kind: "catastro", name: "Catastro (fuente simulada)", format: "CSV", file: "catastro.csv", parse: csvRecords("catastro.csv", "clave_predio") },
  { id: "pagos", kind: "pagos", name: "Tesorería/Pagos (fuente simulada)", format: "CSV", file: "pagos.csv", parse: csvRecords("pagos.csv", "clave_predio") },
  {
    id: "registro", kind: "registro", name: "Registro Público (fuente simulada)", format: "XML", file: "registro.xml",
    parse(raw) {
      const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: "@", parseTagValue: false }).parse(raw) as {
        registro?: { predio?: Record<string, unknown> | Record<string, unknown>[] };
      };
      const predios = [xml.registro?.predio ?? []].flat();
      return predios.map((p) => {
        const clave = String(p["@clave"] ?? "");
        // La cita es el fragmento literal del XML dentro del elemento <predio> de esa clave.
        const start = raw.indexOf(`clave="${clave}"`);
        const end = raw.indexOf("</predio>", start);
        const element = start >= 0 && end > start ? raw.slice(start, end) : "";
        const cells: Record<string, Cell> = {};
        for (const [k, v] of Object.entries(p)) {
          if (k.startsWith("@") || typeof v !== "string") continue;
          const literal = `<${k}>${v}</${k}>`;
          if (!element.includes(literal)) continue; // sin cita literal no hay celda
          cells[k] = { value: v, quote: literal, locator: `registro.xml#/registro/predio[@clave='${clave}']/${k}` };
        }
        return { lineId: `predio[@clave='${clave}']`, entity: clave, cells };
      });
    },
  },
];

export async function readStructured(c: StructuredConnector): Promise<Snapshot> {
  const t0 = Date.now();
  const summary = (status: "ok" | "failed"): SourceSummary => ({
    id: c.id, kind: c.kind, name: c.name, format: c.format, simulated: true, locator: `fixtures/${c.file}`, status, readMs: Date.now() - t0,
  });
  try {
    const raw = await readFile(path.join(fixturesDir(), c.file));
    return { summary: summary("ok"), version: hash(raw), records: c.parse(raw.toString("utf8")) };
  } catch {
    return { summary: summary("failed"), version: "unavailable", records: [] };
  }
}
