import type { CasePacket } from "@/types/contracts";

export function PreparationInfo({ packet }: { packet: CasePacket }) {
  const { siExecution: si, ocrExecution: ocr } = packet;
  return (
    <section className="preparacion" aria-label="Preparación del expediente">
      <p className="modos"><strong>SI</strong> <code>{si.mode}</code> · <strong>OCR</strong> <code>{ocr.mode}</code></p>
      <p className="fino">{si.note}</p>
      <details>
      <summary>Consultar fuentes y ejecución</summary>
      <ul className="fuentes">
        {packet.sources.map((s) => (
          <li key={s.id}>
            <span>{s.name}</span>
            <span className="mono">
              {s.format} · simulada · {s.status} · {s.readMs} ms{s.origin ? ` · ${s.origin}` : ""}
            </span>
          </li>
        ))}
      </ul>
      <p>
        <strong>SI:</strong> <code>{si.mode}</code> · {si.responseStatus}
        {si.modelName ? ` · ${si.modelName}` : ""}
        {si.latencyMs !== undefined ? ` · ${si.latencyMs} ms` : ""}

      </p>
      <p>
        <strong>OCR:</strong> <code>{ocr.mode}</code> · {ocr.engine}
        {ocr.language ? ` · ${ocr.language}` : ""}
        {ocr.meanConfidence !== undefined ? ` · confianza media ${ocr.meanConfidence}` : ""}
        {ocr.latencyMs !== undefined ? ` · ${ocr.latencyMs} ms` : ""}
        <br />
        <span className="fino">{ocr.note}</span>
      </p>
      </details>
    </section>
  );
}
