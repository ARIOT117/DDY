"use client";
import { useRef, useState, type MouseEvent } from "react";
import { STATUS } from "../logic";
import { DEMO, DEMO_URL, type DemoCampo } from "./demo";
import { radioSiguiente } from "./logic";
import "./portada.css";

const [SUPERFICIE, FOLIO] = DEMO.campos;

/** Evidencia de un campo del ejemplo: estado, fuentes con su cita y, si no pasó, por qué. */
function Evidencia({ campo }: { campo: DemoCampo }) {
  const st = STATUS[campo.status];
  return (
    <div className="frag-ev-cuerpo" key={campo.fieldKey}>
      <p className={`frag-estado tono-${st.tone}`}>
        <span aria-hidden="true">{st.symbol}</span> <strong>{st.label}</strong>
        {campo.blocking ? <span> · Bloquea la aprobación</span> : null}
      </p>
      {campo.propuesta ? (
        <p className="frag-propuesta"><span className="meta">Propuesta</span> <span className="frag-propuesta-valor">{campo.propuesta}</span></p>
      ) : null}
      {campo.fuentes.map((f) => (
        <div className="frag-fuente" key={f.sourceId}>
          <p className="frag-fuente-nombre">{f.nombre} · {f.donde}</p>
          {f.mono ? <code>{f.cita}</code> : <blockquote>{f.cita}</blockquote>}
        </div>
      ))}
      {campo.nota ? <p className="nota">{campo.nota}</p> : null}
      {campo.aviso ? <p className="frag-aviso"><span className="meta">Aviso</span> {campo.aviso}</p> : null}
    </div>
  );
}

function Contenido({ c }: { c: DemoCampo }) {
  const st = STATUS[c.status];
  return (
    <>
      <span className="campo-label">{c.label}</span>
      <span className="sr-only">, </span>
      <span className={c.valor === null ? "frag-valor-texto" : "cifra"}>{c.valor ?? "Sin valor verificado"}</span>
      <span className="sr-only">, </span>
      <span className={`chip tono-${st.tone}`}><span aria-hidden="true">{st.symbol}</span> {st.label}</span>
    </>
  );
}

function Hoja({ marcaFolio, ev, children }: { marcaFolio?: boolean; ev: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="frag-hoja">
      <div className="frag-margen">
        <span className="frag-nota-margen" data-marca={marcaFolio || undefined}>{DEMO.folio}</span>
        <span className="frag-nota-margen">Foja 1</span>
        <span className="frag-nota-margen">Datos sintéticos</span>
      </div>
      <div className="frag-cuerpo">
        <p className="frag-titulo">Hoja Viva · {DEMO.personName}</p>
        {children}
      </div>
      {ev}
    </div>
  );
}

/** Protagonista del Inicio: la Hoja Viva de Carlos, operable con ratón y teclado. Abre con «Folio registral». */
export function FragmentoVivo({ onAbrir }: { onAbrir: () => void }) {
  const [sel, setSel] = useState(DEMO.campos.findIndex((c) => c.fieldKey === DEMO.abreCampo));
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  const actual = DEMO.campos[sel];

  const abrir = (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onAbrir();
  };

  return (
    <figure className="frag">
        <Hoja ev={<div className="frag-ev frag-ev-lado" aria-live="polite"><Evidencia campo={actual} /></div>}>
          <div role="radiogroup" aria-label="Campos del expediente de ejemplo" className="frag-campos">
            {DEMO.campos.map((c, i) => (
              <div className="frag-item" key={c.fieldKey}>
                <div
                  ref={(el) => { refs.current[i] = el; }}
                  role="radio"
                  aria-checked={i === sel}
                  tabIndex={i === sel ? 0 : -1}
                  className={`frag-campo${c.blocking ? " bloquea" : ""}`}
                  onClick={() => setSel(i)}
                  onKeyDown={(e) => {
                    if (e.key === " " || e.key === "Enter") {
                      e.preventDefault();
                      setSel(i);
                      return;
                    }
                    const n = radioSiguiente(i, e.key, DEMO.campos.length);
                    if (n === null) return;
                    e.preventDefault();
                    setSel(n);
                    refs.current[n]?.focus();
                  }}
                >
                  <Contenido c={c} />
                </div>
                <div className="frag-ev frag-ev-bajo" aria-live="polite">{i === sel ? <Evidencia campo={c} /> : null}</div>
              </div>
            ))}
          </div>
        </Hoja>
      <figcaption className="frag-pie">
        Fragmento real del expediente de ejemplo. Ábrelo completo para revisar y aprobar.{" "}
        <a href={DEMO_URL} onClick={abrir}>Abrir este expediente →</a>
      </figcaption>
    </figure>
  );
}
