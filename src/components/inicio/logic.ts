/** Lógica pura del sitio (sin React). */
import { readCaseUrl } from "../logic";
import { DEMO_URL } from "./demo";

export type Vista = "inicio" | "buscar" | "app";

/** Qué pantalla corresponde a una URL: con ?nombre y ?folio es la app; /buscar el buscador; el resto, el Inicio. */
export function vistaDe(pathname: string, search: string): Vista {
  const u = readCaseUrl(search, "");
  if (u.name && u.folio) return "app";
  return /^\/buscar\/?$/.test(pathname) ? "buscar" : "inicio";
}

export type Enlace = { texto: string; href: string };

/** Cabecera del Inicio (anclas de la misma página). */
export const NAV_CABECERA: Enlace[] = [
  { texto: "Cómo funciona", href: "#como-funciona" },
  { texto: "Quiénes somos", href: "#quienes-somos" },
];

export const NAV_PIE: Enlace[] = [
  { texto: "Inicio", href: "/" },
  { texto: "Cómo funciona", href: "/#como-funciona" },
  { texto: "Quiénes somos", href: "/#quienes-somos" },
  { texto: "Buscar expediente", href: "/buscar" },
  { texto: "Expediente de ejemplo", href: DEMO_URL },
];

/** Índice al que lleva una tecla en un grupo de radios (con vuelta); null si la tecla no navega. */
export function radioSiguiente(i: number, key: string, n: number): number | null {
  if (n <= 0) return null;
  if (key === "ArrowDown" || key === "ArrowRight") return (i + 1) % n;
  if (key === "ArrowUp" || key === "ArrowLeft") return (i - 1 + n) % n;
  if (key === "Home") return 0;
  if (key === "End") return n - 1;
  return null;
}
