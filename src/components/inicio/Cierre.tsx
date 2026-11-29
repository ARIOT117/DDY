import type { MouseEvent } from "react";
import poster from "../portada/portada.jpg";
import { DEMO_URL } from "./demo";

export function Cierre({ cta }: { cta: (e: MouseEvent) => void }) {
  return (
    <section className="cierre" aria-label="Empezar">
      <div className="contenedor cierre-in">
        <div className="cierre-texto">
          <h2>Abre un expediente y sigue un dato hasta su fuente.</h2>
          <div className="acciones">
            <a className="primario boton" href={DEMO_URL} onClick={cta}>Explorar un expediente de ejemplo</a>
            <a className="enlace" href="/buscar">Buscar expediente</a>
          </div>
        </div>
        <div className="marco">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={poster.src} width={poster.width} height={poster.height} alt="Pila de hojas de papel sobre una mesa de madera, con una pluma y una carpeta guinda" />
        </div>
      </div>
    </section>
  );
}
