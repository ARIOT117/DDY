import type { ReactNode } from "react";
import type { CasePacket, FieldLedger } from "@/types/contracts";
import { unitFromLabel, caseStatusText, formatValue, selectableCandidates, shortRevision, splitNumber, statusInfo, uniqueValues } from "./logic";
import { PreparationInfo } from "./PreparationInfo";

function Title({ name }: { name: string }) {
  const m = /^(Ficha de trámite)\s+(predial)/i.exec(name);
  if (m) return <h1>{m[1]}<br /><i>{m[2]}.</i></h1>;
  return <h1>{name}</h1>;
}

function BigValue({ field }: { field: FieldLedger }) {
  if (field.selectedValue === null && field.status === "conflict" && field.kind === "number") {
    const vals = uniqueValues(selectableCandidates(field));
    const parts = vals.map((v) => splitNumber(v));
    if (vals.length > 0 && parts.every(Boolean)) {
      const unit = parts.map((p) => p!.unit).find((u) => u) ?? unitFromLabel(field.label);
      return (
        <span className="cifra">
          {parts.map((p, i) => (
            <span key={i}>{i > 0 ? <em> o </em> : null}{p!.num}</span>
          ))}
          {unit ? <em> {unit}</em> : null}
        </span>
      );
    }
  }
  return <span className="cifra">{formatValue(field)}</span>;
}

export function HojaViva({
  packet,
  activeKey,
  onSelect,
  children,
}: {
  packet: CasePacket;
  activeKey: string | null;
  onSelect: (key: string, el: HTMLElement) => void;
  children?: ReactNode;
}) {
  return (
    <section className="hoja" aria-label="Hoja Viva">
      <div className="folio">
        <span>{packet.folio}</span>
        <span>{packet.status === "approved" ? "REVISIÓN APROBADA" : "BORRADOR DE REVISIÓN"}</span>
      </div>
      <Title name={packet.templateName} />
      <p className="titular">{packet.personName}</p>
      <p className={`estado-caso estado-${packet.status}`}>{caseStatusText(packet)}</p>

      <div className="seccion">Datos del expediente</div>
      <ul className="campos">
        {packet.fields.map((f) => {
          const info = statusInfo(f.status);
          const destacado = f.blocking || f.status === "conflict";
          const activo = activeKey === f.fieldKey;
          return (
            <li key={f.fieldKey}>
              <button
                type="button"
                id={`campo-${f.fieldKey}`}
                className={`campo${destacado ? " destacado" : ""}${activo ? " activo" : ""}`}
                aria-controls="panel-rayosx"
                aria-expanded={activo}
                aria-current={activo ? "true" : undefined}
                onClick={(e) => onSelect(f.fieldKey, e.currentTarget)}
              >
                <span className="campo-label">{f.label}</span>
                <span className="campo-valor">{destacado ? <BigValue field={f} /> : formatValue(f)}</span>
                <span className={`chip tono-${info.tone}`}>
                  <span aria-hidden="true">{info.symbol}</span> {info.label}
                </span>
                {destacado ? <span className="campo-accion">{f.status === "conflict" ? "Comparar fuentes" : "Examinar evidencia"} ↗</span> : null}
              </button>
              {f.resolution ? (
                <p className="resolucion">{f.resolution.reviewer} · {f.resolution.reason}</p>
              ) : null}
            </li>
          );
        })}
      </ul>

      {packet.alerts.length > 0 ? (
        <>
          <div className="seccion">Avisos</div>
          <ul className="avisos">
            {packet.alerts.map((a) => (
              <li key={a.id}>
                <span className={`chip ${a.severity === "blocking" && !a.resolved ? "tono-ambar" : "tono-neutro"}`}>
                  {a.severity === "blocking" ? "Bloquea" : "Aviso"} · {a.resolved ? "Resuelto" : "Abierto"}
                </span>{" "}
                {a.message}
              </li>
            ))}
          </ul>
        </>
      ) : null}

      <PreparationInfo packet={packet} />
      {children}
      <p className="fino">La aprobación del revisor no certifica la verdad jurídica de las fuentes.</p>
      <footer className="pie">
        <span>TRAZA · Hoja de revisión</span>
        <span>{shortRevision(packet.revisionId)}</span>
      </footer>
    </section>
  );
}
