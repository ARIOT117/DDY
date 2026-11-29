"use client";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { DEMO_URL } from "./demo";
import { HojaPasos, PiezaPaso } from "./PasoFragmento";
import "./como.css";

const PASOS = [
  { n: "I", t: "Abre el expediente.", d: "Pulsa “Explorar un expediente de ejemplo”, o escribe nombre y folio en “Buscar expediente” y elige “Preparar documento”. TRAZA lee las fuentes simuladas y arma la Hoja Viva." },
  { n: "II", t: "Contrasta el dato con su fuente.", d: "Elige un campo en “Datos del expediente”. Rayos X muestra la cita exacta y de qué fuente sale; “Ver escritura →” abre la imagen con la línea marcada." },
  { n: "III", t: "Revisa qué impide aprobar.", d: "“Qué impide aprobar” lista los campos bloqueados e “Ir al conflicto →” te lleva a cada uno. Eliges con “Elegir este valor” y escribes tu motivo. Sin bloqueos, “Aprobar revisión” habilita “Descargar Word”." },
] as const;

export function ComoFunciona({ cta }: { cta: (e: MouseEvent) => void }) {
  const [paso, setPaso] = useState<1 | 2 | 3>(1);
  const refs = useRef<(HTMLLIElement | null)[]>([]);

  // El resaltado sigue al paso que cruza el centro de la pantalla; el scroll no se toca.
  useEffect(() => {
    const els = refs.current.filter((e): e is HTMLLIElement => e !== null);
    const io = new IntersectionObserver(
      (es) => es.forEach((e) => e.isIntersecting && setPaso(Number((e.target as HTMLElement).dataset.paso) as 1 | 2 | 3)),
      { rootMargin: "-40% 0px -50% 0px" },
    );
    els.forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, []);

  return (
    <section id="como-funciona" className="como" aria-labelledby="como-titulo">
      <div className="contenedor como-in">
        <div className="como-texto">
          <h2 id="como-titulo">Cómo funciona</h2>
          <p className="como-sub">Un expediente de ejemplo, de principio a fin.</p>
          <ol className="pasos">
            {PASOS.map((p, i) => (
              <li key={p.n} data-paso={i + 1} data-activo={paso === i + 1 || undefined} ref={(el) => { refs.current[i] = el; }}>
                <span className="romano" aria-hidden="true">{p.n}</span>
                <div>
                  <h3>{p.t}</h3>
                  <p>{p.d}</p>
                  {i === 2 ? <p className="nota-paso">En el ejemplo, el folio registral sigue bloqueado: la escritura dice “en trámite” y esa cita no pasó la verificación. TRAZA no lo aprueba por ti.</p> : null}
                  <PiezaPaso paso={(i + 1) as 1 | 2 | 3} />
                </div>
              </li>
            ))}
          </ol>
          <a className="primario boton como-cta" href={DEMO_URL} onClick={cta}>Explorar un expediente de ejemplo</a>
        </div>
        <div className="como-lado"><HojaPasos paso={paso} /></div>
      </div>
    </section>
  );
}
