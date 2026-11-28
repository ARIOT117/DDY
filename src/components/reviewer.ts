/** Nombre del revisor recordado en este navegador (solo conveniencia; nunca se envía por sí solo). */
const KEY = "traza.revisor";

export function readReviewer(): string {
  try {
    return window.localStorage.getItem(KEY) ?? "";
  } catch {
    return "";
  }
}

export function saveReviewer(name: string): void {
  try {
    const v = name.trim();
    if (v) window.localStorage.setItem(KEY, v);
  } catch {
    /* almacenamiento bloqueado: se ignora */
  }
}
