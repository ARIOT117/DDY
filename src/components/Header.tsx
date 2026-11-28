import { BrandMark } from "./BrandMark";

export function Header({ mock }: { mock: boolean }) {
  return (
    <header className="cabecera">
      <span className="marca">
        TRAZA <BrandMark className="marca-simbolo" />
      </span>
      <span className="producto">Hoja Viva</span>
      {mock ? <strong className="modo-mock">MODO MOCK · desarrollo, no es el motor real</strong> : null}
      <small className="aviso-datos">Datos sintéticos de demostración</small>
    </header>
  );
}
