import { addRecent, parseRecents, type Reciente } from "./logic";

/** «Recientes»: últimos expedientes abiertos en este navegador (solo conveniencia). */
const KEY = "traza.recientes";

export function readRecientes(): Reciente[] {
  try {
    return parseRecents(window.localStorage.getItem(KEY));
  } catch {
    return [];
  }
}

export function saveReciente(item: Reciente): Reciente[] {
  const next = addRecent(readRecientes(), item);
  try {
    window.localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* almacenamiento bloqueado: se ignora */
  }
  return next;
}
