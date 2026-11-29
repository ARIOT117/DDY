"use client";
import type { MouseEvent } from "react";
import { ComoFunciona } from "./ComoFunciona";
import { DEMO_URL } from "./demo";
import { FragmentoVivo } from "./Fragmento";
import { Pie } from "./Pie";
import { QuienesSomos } from "./QuienesSomos";
import { Cierre } from "./Cierre";
import { SiteHeader } from "./SiteHeader";

/** Inicio de la aplicación: lo que hace TRAZA, mostrado con un fragmento real y operable. */
export function Inicio({ onAbrir }: { onAbrir: () => void }) {
  const cta = (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onAbrir();
  };
  return (
    <>
      <SiteHeader />
      <main className="inicio">
        <section className="portada-inicio" aria-labelledby="inicio-titulo">
          <div className="contenedor portada-in">
            <div className="portada-texto">
              <p className="kicker">Revisión de expedientes prediales</p>
              <h1 id="inicio-titulo">¿De dónde salió este dato?</h1>
              <p className="bajada">TRAZA reúne los datos de un expediente predial y te muestra, campo por campo, qué documento los respalda y qué falta antes de aprobar el borrador.</p>
              <div className="acciones">
                <a className="primario boton" href={DEMO_URL} onClick={cta}>Explorar un expediente de ejemplo</a>
                <a className="secundario boton" href="/buscar">Buscar expediente</a>
              </div>
            </div>
            <FragmentoVivo onAbrir={onAbrir} />
          </div>
        </section>

        <ComoFunciona cta={cta} />

        <QuienesSomos />

        <Cierre cta={cta} />
      </main>
      <Pie />
    </>
  );
}
