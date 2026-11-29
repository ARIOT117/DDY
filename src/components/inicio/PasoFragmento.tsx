import { STATUS } from "../logic";
import { DEMO } from "./demo";

const [SUPERFICIE, FOLIO] = DEMO.campos;
const stSup = STATUS[SUPERFICIE.status];
const stFol = STATUS[FOLIO.status];

/** Hoja de ejemplo (escritorio): una sola hoja de papel; el paso visible resalta su zona y atenúa el resto. */
export function HojaPasos({ paso }: { paso: 1 | 2 | 3 }) {
  const zona = (n: 1 | 2 | 3) => ({ "data-zona": n, "data-on": paso === n || undefined });
  return (
    <div className="hoja-pasos" aria-hidden="true">
      <div className="hp-cab" {...zona(1)}>
        <p className="hp-titulo">Hoja Viva · {DEMO.personName}</p>
        <p className="hp-meta"><span className="hp-folio">{DEMO.folio}</span> · Foja 1 · Datos sintéticos</p>
      </div>
      <div className="hp-campo" {...zona(2)}>
        <div className="hp-fila"><span className="campo-label">{SUPERFICIE.label}</span><span className={`chip tono-${stSup.tone}`}>{stSup.symbol} {stSup.label}</span></div>
        <span className="cifra">{SUPERFICIE.valor}</span>
        {SUPERFICIE.fuentes.map((f) => (
          <div className="hp-ev" key={f.sourceId}>
            <p className="hp-fuente">{f.nombre} · {f.donde}</p>
            {f.mono ? <code>{f.cita}</code> : <blockquote>{f.cita}</blockquote>}
          </div>
        ))}
      </div>
      <div className="hp-campo hp-bloquea" {...zona(3)}>
        <div className="hp-fila"><span className="campo-label">{FOLIO.label}</span><span className={`chip tono-${stFol.tone}`}>{stFol.symbol} {stFol.label}</span></div>
        <span className="hp-sin">Sin valor verificado</span>
        <p className="hp-aviso">Bloquea la aprobación</p>
        <div className="hp-ev">
          <p className="hp-fuente">{FOLIO.fuentes[0].nombre} · {FOLIO.fuentes[0].donde}</p>
          <blockquote>{FOLIO.fuentes[0].cita}</blockquote>
          <p className="nota">{FOLIO.nota}</p>
        </div>
      </div>
    </div>
  );
}

/** Pieza mínima de cada paso (móvil): solo lo relevante, sin caja. */
export function PiezaPaso({ paso }: { paso: 1 | 2 | 3 }) {
  if (paso === 1) {
    return <p className="pieza"><span className="hp-titulo">Hoja Viva · {DEMO.personName}</span><span className="hp-meta"><span className="hp-folio">{DEMO.folio}</span> · Foja 1</span></p>;
  }
  if (paso === 2) {
    const f = SUPERFICIE.fuentes[0];
    return (
      <div className="pieza" aria-hidden="true">
        <span className="hp-fila"><span className="campo-label">{SUPERFICIE.label}</span><span className="cifra">{SUPERFICIE.valor}</span></span>
        <code>{f.nombre} · {f.donde}: {f.cita}</code>
      </div>
    );
  }
  return (
    <div className="pieza pieza-bloquea" aria-hidden="true">
      <span className="hp-fila"><span className="campo-label">{FOLIO.label}</span><span className={`chip tono-${stFol.tone}`}>{stFol.symbol} {stFol.label}</span></span>
      <span className="hp-aviso">Bloquea la aprobación</span>
    </div>
  );
}
