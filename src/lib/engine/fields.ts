import type { FieldKind } from "@/types/contracts";

/** Única plantilla del MVP. */
export const TEMPLATE_NAME = "Ficha de trámite predial (borrador)";

export const FIELDS = [
  { key: "titular", label: "Titular", kind: "text", required: true },
  { key: "clave_predio", label: "Clave del predio", kind: "code", required: true },
  { key: "superficie_terreno_m2", label: "Superficie del terreno (m²)", kind: "number", required: true },
  { key: "folio_registral", label: "Folio registral", kind: "code", required: true },
  { key: "estado_pago", label: "Estado de pago predial", kind: "text", required: false },
] as const satisfies readonly { key: string; label: string; kind: FieldKind; required: boolean }[];

export type FieldKey = (typeof FIELDS)[number]["key"];
export const FIELD_KEYS = FIELDS.map((f) => f.key) as [FieldKey, ...FieldKey[]];
export const fieldDef = (k: string) => FIELDS.find((f) => f.key === k);
/** Campos que la escritura escaneada puede aportar (los que se piden a la SI). */
export const SCAN_FIELDS = ["titular", "clave_predio", "superficie_terreno_m2", "folio_registral"] as const satisfies readonly FieldKey[];
export type ScanFieldKey = (typeof SCAN_FIELDS)[number];
