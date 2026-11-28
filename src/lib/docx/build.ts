import {
  AlignmentType, BorderStyle, Document, HeadingLevel, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType,
} from "docx";
import type { CasePacket, FieldLedger } from "@/types/contracts";

const LEGEND = "Documento ficticio de demostración. Requiere revisión y firma humana.";
const STATUS: Record<FieldLedger["status"], string> = {
  supported: "Respaldado por fuente",
  conflict: "En conflicto",
  missing: "Faltante",
  unverified: "No verificado",
  human_selected: "Elegido por revisor humano",
  human_entered: "Capturado manualmente (sin evidencia documental)",
};
const SI_MODE: Record<CasePacket["siExecution"]["mode"], string> = {
  live_si: "SI en la nube",
  local_si: "SI local",
  deterministic_fallback: "Respaldo determinista (sin SI)",
};

const p = (text: string, opts: { bold?: boolean; size?: number; color?: string } = {}) =>
  new Paragraph({ children: [new TextRun({ text, bold: opts.bold, size: opts.size, color: opts.color })] });
const cell = (text: string, bold = false) => new TableCell({ children: [p(text, { bold, size: 18 })] });
const table = (head: string[], rows: string[][]) =>
  new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    rows: [new TableRow({ tableHeader: true, children: head.map((h) => cell(h, true)) }), ...rows.map((r) => new TableRow({ children: r.map((c) => cell(c)) }))],
  });

const chosen = (f: FieldLedger) =>
  f.candidates.find((c) => c.id === f.resolution?.selectedCandidateId) ??
  f.candidates.find((c) => c.evidence.verified && c.value === f.selectedValue);

export async function buildDocx(pk: CasePacket): Promise<Buffer> {
  const predio = pk.fields.find((f) => f.fieldKey === "clave_predio")?.selectedValue ?? "—";
  const warnings = pk.alerts.filter((a) => a.severity === "warning");
  const resolutions = pk.fields.filter((f) => f.resolution);

  const cover = [
    p(LEGEND, { bold: true, color: "B00020" }),
    new Paragraph({ text: pk.templateName, heading: HeadingLevel.HEADING_1 }),
    table(["Dato", "Valor"], [
      ["Titular", pk.personName],
      ["Folio del expediente", pk.folio],
      ["Clave del predio", predio],
      ["Revisión", pk.revisionId],
      ["Aprobado en TRAZA por", `${pk.approval?.reviewer ?? "—"} (${pk.approval?.approvedAt ?? "—"})`],
    ]),
    new Paragraph({ text: "Valores del documento", heading: HeadingLevel.HEADING_2 }),
    table(["Campo", "Valor", "Estado"], pk.fields.map((f) => [f.label, f.selectedValue ?? "—", STATUS[f.status]])),
    ...(warnings.length
      ? [new Paragraph({ text: "Avisos", heading: HeadingLevel.HEADING_2 }), ...warnings.map((a) => p(`• ${a.message}`))]
      : []),
    p(`Extracción: ${SI_MODE[pk.siExecution.mode]} — ${pk.siExecution.note}`, { size: 16 }),
    p(`OCR: ${pk.ocrExecution.engine} (${pk.ocrExecution.mode}) — ${pk.ocrExecution.note}`, { size: 16 }),
    p("La aprobación en TRAZA confirma la revisión de las fuentes citadas; no certifica la verdad jurídica de ninguna fuente.", { size: 16 }),
    new Paragraph({ text: "" }),
    new Paragraph({ text: "Firma humana", heading: HeadingLevel.HEADING_2 }),
    // Espacio de firma deliberadamente vacío: TRAZA nunca firma.
    new Paragraph({ text: "", spacing: { before: 800 }, border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: "000000", space: 1 } } }),
    p("Nombre, cargo y firma de quien autoriza"),
    p("Fecha: ____________________"),
  ];

  const annex = [
    new Paragraph({ text: "Anexo de trazabilidad", heading: HeadingLevel.HEADING_1 }),
    p(LEGEND, { bold: true, color: "B00020" }),
    p("Todas las fuentes son archivos simulados de demostración; ninguna proviene de sistemas oficiales.", { size: 18 }),
    table(
      ["Campo", "Valor", "Fuente", "Localizador", "Cita", "Estado", "Decisión humana"],
      pk.fields.map((f) => {
        const c = chosen(f);
        const r = f.resolution;
        return [
          f.label, f.selectedValue ?? "—",
          c ? pk.sources.find((s) => s.id === c.evidence.sourceId)?.name ?? c.evidence.sourceId : "—",
          c?.evidence.locator ?? "—", c?.evidence.quote ?? "—", STATUS[f.status],
          r ? `${r.reviewer}: «${r.reason}» (${r.at})` : "—",
        ];
      }),
    ),
    new Paragraph({ text: "Candidatos considerados", heading: HeadingLevel.HEADING_2 }),
    table(
      ["Campo", "Valor", "Fuente / localizador", "Verificación"],
      pk.fields.flatMap((f) => f.candidates.map((c) => [f.label, c.value, c.evidence.locator, c.evidence.verified ? "Verificada" : `Rechazada: ${c.evidence.verificationNote ?? ""}`])),
    ),
    new Paragraph({ text: "Resoluciones y alertas", heading: HeadingLevel.HEADING_2 }),
    ...(resolutions.length
      ? resolutions.map((f) => p(`• ${f.label}: ${f.resolution?.previousValue ?? "sin valor"} → ${f.resolution?.finalValue}. Motivo: ${f.resolution?.reason}. Revisor: ${f.resolution?.reviewer}.`))
      : [p("Sin resoluciones humanas.")]),
    ...pk.alerts.map((a) => p(`• [${a.severity === "blocking" ? "Bloqueante" : "Aviso"}${a.resolved ? ", resuelta" : ""}] ${a.message}`)),
    new Paragraph({ alignment: AlignmentType.RIGHT, children: [new TextRun({ text: `TRAZA · ${pk.caseId} · ${pk.revisionId}`, size: 14 })] }),
  ];

  const doc = new Document({
    creator: "TRAZA",
    title: `TRAZA ${pk.caseId}`,
    description: LEGEND,
    sections: [{ children: cover }, { children: annex }],
  });
  return Packer.toBuffer(doc);
}
