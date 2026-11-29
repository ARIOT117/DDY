import type { ReactNode } from "react";
import type { CasePacket, FieldLedger } from "@/types/contracts";
import { STATUS, caseStatusText, conflictParts, formatResolutionTime, formatValue, shortRevision, splitTitle, titleForStatus, visibleAlerts } from "./logic";
import { Valor } from "./Valor";
import { PreparationInfo } from "./PreparationInfo";
import { Pendientes } from "./Pendientes";

function Title({ name }: { name: string }) {
  const t = splitTitle(name);
  return t ? <h1>{t.head} <i>{t.em}</i>{t.rest ? ` ${t.rest}` : "."}</h1> : <h1>{name}</h1>;
}

/** Cifra en serif solo si el valor es numérico; el texto va en sans. */
function BigValue({ field }: { field: FieldLedger }) {
  const cp = conflictParts(field);
  if (cp) return <span className="cifra"><Valor {...cp} /></span>;
  return <span className={field.kind === "number" ? "cifra" : "valor-texto"}>{formatValue(field)}</span>;
}

export function HojaViva({
  packet,
  activeKey,
  onSelect,
  onGoTo,
  onGoApprove,
  flashKey,
  descarga,
  aviso,
  children,
}: {
  packet: CasePacket;
  activeKey: string | null;
  onSelect: (key: string) => void;
  onGoTo: (key: string) => void;
  onGoApprove: () => void;
  flashKey?: string | null;
  descarga?: ReactNode;
  /** Aviso que debe verse junto a la hoja (p. ej. revisión obsoleta). */
  aviso?: ReactNode;
  children?: ReactNode;
}) {
  const avisos = visibleAlerts(packet);
  return (
    <section className="hoja" aria-label="Hoja Viva">
      <div className="folio">
        <span>{packet.folio}</span>
        <span>{packet.status === "approved" ? "Revisión aprobada" : "Borrador de revisión"}</span>
      </div>
      <Title name={titleForStatus(packet.templateName, packet.status)} />
      <p className="titular">
        {packet.personName}
        {packet.status !== "approved" ? <span className={`estado-caso estado-${packet.status}`}> · {caseStatusText(packet)}</span> : null}
      </p>
      {aviso}
      <Pendientes packet={packet} onGoTo={onGoTo} onGoApprove={onGoApprove} descarga={descarga} />

      <h2 className="seccion">Datos del expediente</h2>
      <details className="leyenda">
        <summary>Qué significa cada estado</summary>
        <ul>
          {Object.values(STATUS).map((st) => (
            <li key={st.label}>
              <span className={`tono-${st.tone}`}><span aria-hidden="true">{st.symbol}</span> <strong>{st.label}</strong></span> · {st.summary}
            </li>
          ))}
        </ul>
        <p className="atajos">
          Atajos: <kbd>]</kbd> campo siguiente · <kbd>[</kbd> campo anterior · <kbd>Esc</kbd> cierra Rayos X.
        </p>
      </details>
      <ul className="campos">
        {packet.fields.map((f) => {
          const info = STATUS[f.status];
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
                onClick={() => onSelect(f.fieldKey)}
              >
                <span className="campo-label">{f.label}</span>
                <span className="sr-only">, </span>
                <span className="campo-valor">{destacado ? <BigValue field={f} /> : formatValue(f)}</span>
                <span className="sr-only">, </span>
                <span className={`chip tono-${info.tone}`}>
                  <span aria-hidden="true">{info.symbol}</span> {info.label}
                </span>
                {destacado ? (
                  <>
                    <span className="sr-only">, </span>
                    <span className="campo-accion">{f.status === "conflict" ? "Comparar fuentes →" : "Ver evidencia →"}</span>
                  </>
                ) : null}
              </button>
              {f.resolution ? (
                <p className={`resolucion${flashKey === f.fieldKey ? " nueva" : ""}`}>
                  {f.resolution.reviewer} · {f.resolution.reason}
                  {formatResolutionTime(f.resolution.at) ? <> · <span className="mono">{formatResolutionTime(f.resolution.at)}</span></> : null}
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>

      {avisos.length > 0 ? (
        <>
          <h2 className="seccion">Avisos</h2>
          <ul className="avisos">
            {avisos.map((a) => (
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

      {children}
      <p className="fino">La aprobación del revisor no certifica la verdad jurídica de las fuentes.</p>
      <PreparationInfo packet={packet} />
      <footer className="pie">
        <span>TRAZA · Hoja de revisión</span>
        <span>{shortRevision(packet.revisionId)}</span>
      </footer>
    </section>
  );
}
