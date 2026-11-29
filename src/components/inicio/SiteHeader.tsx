"use client";
import { useRef, useState } from "react";
import { BrandMark } from "../BrandMark";
import { NAV_CABECERA } from "./logic";
import "./portada.css";

export function SiteHeader() {
  const [abierto, setAbierto] = useState(false);
  const boton = useRef<HTMLButtonElement>(null);
  return (
    <header
      className="sitio-cabecera"
      onKeyDown={(e) => {
        if (e.key === "Escape" && abierto) {
          setAbierto(false);
          boton.current?.focus();
        }
      }}
    >
      <div className="contenedor sitio-cabecera-in">
        <a className="marca-sitio" href="/">TRAZA <BrandMark className="marca-simbolo" /></a>
        <nav id="sitio-nav" className={abierto ? "sitio-nav abierto" : "sitio-nav"} aria-label="Secciones">
          {NAV_CABECERA.map((e) => (
            <a key={e.href} href={e.href} onClick={() => setAbierto(false)}>{e.texto}</a>
          ))}
        </nav>
        <span className="sitio-datos">Datos sintéticos</span>
        <button ref={boton} type="button" className="terciario sitio-menu" aria-expanded={abierto} aria-controls="sitio-nav" onClick={() => setAbierto((v) => !v)}>
          Menú
        </button>
        <a className="primario boton" href="/buscar"><span>Buscar<span className="sitio-largo"> expediente</span></span></a>
      </div>
    </header>
  );
}
