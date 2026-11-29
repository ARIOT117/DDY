import { BrandMark } from "./BrandMark";

export function Header({ mock, compact, inicioHref = "/", buscarHref = "/buscar" }: { mock: boolean; compact?: boolean; inicioHref?: string; buscarHref?: string }) {
  return (
    <header className="cabecera">
      <a className="marca" href={inicioHref} aria-label="TRAZA, inicio">
        TRAZA <BrandMark className="marca-simbolo" />
      </a>
      <nav className="cabecera-nav" aria-label="Sitio">
        <a href={inicioHref}>Inicio</a>
        <a href={buscarHref}>Nueva consulta</a>
      </nav>
      <span className="producto">Hoja Viva</span>
      {mock ? <strong className="modo-mock">MODO MOCK · desarrollo, no es el motor real</strong> : null}
      {compact ? (
        <small className="aviso-datos">
          <span className="aviso-largo">Datos sintéticos de demostración</span>
          <span className="aviso-corto">Datos sintéticos</span>
        </small>
      ) : null}
    </header>
  );
}
