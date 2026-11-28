import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { BBox } from "@/types/contracts";

const run = promisify(execFile);

export interface OcrLine {
  lineId: string;
  text: string;
  confidence: number;
  bbox: BBox;
}

export interface OcrResult {
  lines: OcrLine[];
  engine: string;
  language: string;
  latencyMs: number;
  meanConfidence: number;
}

/** Convierte la salida TSV de Tesseract en líneas (nivel 5 = palabra, agrupadas por bloque/párrafo/línea). */
export function parseTsv(tsv: string): OcrLine[] {
  const groups = new Map<string, { words: string[]; confs: number[]; x0: number; y0: number; x1: number; y1: number }>();
  for (const row of tsv.split("\n").slice(1)) {
    const c = row.split("\t");
    if (c.length < 12 || c[0] !== "5") continue;
    const text = c.slice(11).join("\t").trim();
    const conf = Number(c[10]);
    if (!text || conf < 0) continue;
    const [left, top, width, height] = [c[6], c[7], c[8], c[9]].map(Number);
    const key = `${c[2]}.${c[3]}.${c[4]}`;
    const g = groups.get(key) ?? { words: [], confs: [], x0: left, y0: top, x1: left + width, y1: top + height };
    g.words.push(text);
    g.confs.push(conf);
    g.x0 = Math.min(g.x0, left); g.y0 = Math.min(g.y0, top);
    g.x1 = Math.max(g.x1, left + width); g.y1 = Math.max(g.y1, top + height);
    groups.set(key, g);
  }
  return [...groups.values()].map((g, i) => ({
    lineId: `L${String(i + 1).padStart(2, "0")}`,
    text: g.words.join(" "),
    confidence: Math.round((g.confs.reduce((a, b) => a + b, 0) / g.confs.length) * 10) / 10,
    bbox: { x: g.x0, y: g.y0, w: Math.max(1, g.x1 - g.x0), h: Math.max(1, g.y1 - g.y0) },
  }));
}

/** OCR real. `file` debe venir de la lista permitida de casos, nunca del input del usuario. */
export async function ocrPng(file: string): Promise<OcrResult> {
  const t0 = Date.now();
  // execFile sin shell: los argumentos no se interpretan.
  const { stdout } = await run("tesseract", [file, "stdout", "-l", "spa", "--psm", "6", "tsv"], { timeout: 20_000, maxBuffer: 8 * 1024 * 1024 });
  const lines = parseTsv(stdout);
  if (lines.length === 0) throw new Error("OCR sin texto");
  return {
    lines,
    engine: "tesseract",
    language: "spa",
    latencyMs: Date.now() - t0,
    meanConfidence: Math.round((lines.reduce((a, l) => a + l.confidence, 0) / lines.length) * 10) / 10,
  };
}
