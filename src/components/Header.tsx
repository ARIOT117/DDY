import { BrandMark } from "./BrandMark";

export function Header({ mock, compact, homeHref = "/" }: { mock: boolean; compact?: boolean; homeHref?: string }) {
  return (
    <header className="cabecera">
      <a className="marca" href={homeHref} aria-label="TRAZA, nueva consulta">
        TRAZA <BrandMark className="marca-simbolo" />
      </a>
      <span className="producto">Hoja Viva</span>
      {mock ? <strong className="modo-mock">MODO MOCK · desarrollo, no es el motor real</strong> : null}
      {compact ? <small className="aviso-datos">Datos sintéticos de demostración</small> : null}
    </header>
  );
}
