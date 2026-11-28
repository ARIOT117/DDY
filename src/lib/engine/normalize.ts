/** Mayúsculas, sin acentos, espacios colapsados. Para comparar nombres sin permitir coincidencias parciales. */
export const normText = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toUpperCase();

export const normCode = (s: string) => s.trim().toUpperCase().replace(/\s+/g, "");

/** "125.00 m²" → "125"; null si no hay exactamente un número. */
export function normNumber(s: string): string | null {
  const nums = s.replace(/m²|m2/gi, "").match(/\d+(?:[.,]\d+)?/g);
  if (!nums || nums.length !== 1) return null;
  const n = Number(nums[0].replace(",", "."));
  return Number.isFinite(n) ? String(n) : null;
}
