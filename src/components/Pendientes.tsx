import type { ReactNode } from "react";
import type { CasePacket } from "@/types/contracts";
import { blockerTargets, formatDate } from "./logic";

/** Primer bloque de la hoja: qué impide aprobar, o que ya está lista / aprobada. */
export function Pendientes({
  packet,
  onGoTo,
  onGoApprove,
  descarga,
}: {
  packet: CasePacket;
  onGoTo: (fieldKey: string) => void;
  onGoApprove: () => void;
  descarga?: ReactNode;
}) {
  if (packet.status === "approved") {
    const a = packet.approval;
    return (
      <section className="pendientes aprobada" aria-labelledby="pend-titulo">
        <h2 className="pendientes-titulo" id="pend-titulo" tabIndex={-1}>
          {a ? `Aprobada por ${a.reviewer} · ${formatDate(a.approvedAt)}` : "Aprobada"}
        </h2>
        {descarga}
      </section>
    );
  }
  const blockers = blockerTargets(packet);
  if (blockers.length === 0) {
    return (
      <section className="pendientes lista" aria-labelledby="pend-titulo">
        <h2 className="pendientes-titulo" id="pend-titulo" tabIndex={-1}>Lista para aprobar</h2>
        <button type="button" className="enlace-accion" onClick={onGoApprove}>Ir a la aprobación →</button>
      </section>
    );
  }
  return (
    <section className="pendientes" aria-labelledby="pend-titulo">
      <h2 className="pendientes-titulo" id="pend-titulo" tabIndex={-1}>Qué impide aprobar</h2>
      <ul>
        {blockers.map(({ fieldKey, text, conflict }, i) => (
          <li key={`${fieldKey ?? "x"}-${i}`}>
            <span>{text}</span>
            {fieldKey ? (
              <button type="button" className="enlace-accion" onClick={() => onGoTo(fieldKey)}>
                {conflict ? "Ir al conflicto →" : "Ver campo →"}
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
