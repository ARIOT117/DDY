import { BrandMark } from "../BrandMark";
import { NAV_PIE } from "./logic";

export function Pie() {
  return (
    <footer className="sitio-pie">
      <div className="contenedor sitio-pie-in">
        <a className="marca-sitio" href="/">TRAZA <BrandMark className="marca-simbolo" /></a>
        <nav aria-label="Pie">
          <ul>
            {NAV_PIE.map((e) => (
              <li key={e.texto}><a href={e.href}>{e.texto}</a></li>
            ))}
          </ul>
        </nav>
        <p className="fino">Demostración con datos sintéticos y fuentes simuladas. La aprobación del revisor no certifica la validez legal de las fuentes.</p>
      </div>
    </footer>
  );
}
