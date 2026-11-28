/** CSV simple: una fila por línea, comillas dobles con "" escapado. Sin campos multilínea (no los usamos). */
export function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { out.push(cur); cur = ""; }
    else cur += ch;
  }
  if (quoted) throw new Error("CSV: comilla sin cerrar");
  out.push(cur);
  return out;
}

/** Devuelve filas con su número de fila en el archivo (encabezado = 1) y la línea original. */
export function parseCsv(text: string): { header: string[]; rows: { row: number; raw: string; values: Record<string, string> }[] } {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const header = parseCsvLine(lines[0] ?? "").map((h) => h.trim());
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    if (!lines[i].trim()) continue;
    const cells = parseCsvLine(lines[i]);
    if (cells.length !== header.length) throw new Error(`CSV: fila ${i + 1} con ${cells.length} columnas, se esperaban ${header.length}`);
    rows.push({ row: i + 1, raw: lines[i], values: Object.fromEntries(header.map((h, j) => [h, cells[j].trim()])) });
  }
  return { header, rows };
}
