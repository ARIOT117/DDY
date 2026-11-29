/** Fragmento real del expediente de ejemplo (Carlos Mendoza Ruiz). Un test lo compara con el fixture de la API. */
import type { FieldStatus } from "@/types/contracts";
import { caseUrl } from "../logic";

export type DemoFuente = { sourceId: string; nombre: string; donde: string; cita: string; mono?: boolean };
export type DemoCampo = {
  fieldKey: string;
  label: string;
  /** Valor elegido; null = sin valor verificado. */
  valor: string | null;
  status: FieldStatus;
  blocking: boolean;
  /** Valor propuesto que no pasó la verificación. */
  propuesta?: string;
  fuentes: DemoFuente[];
  nota?: string;
  aviso?: string;
};

/** «fila=3» → «fila 3»; «L08» → «línea L08». */
export const dondeDe = (lineId: string) => (/^fila=(\d+)$/.exec(lineId) ? lineId.replace("=", " ") : `línea ${lineId}`);

export const DEMO = {
  personName: "Carlos Mendoza Ruiz",
  folio: "EXP-2026-002",
  /** Campo con el que abre el fragmento y el expediente. */
  abreCampo: "folio_registral",
  campos: [
    {
      fieldKey: "superficie_terreno_m2",
      label: "Superficie del terreno (m²)",
      valor: "200",
      status: "supported",
      blocking: false,
      fuentes: [
        { sourceId: "catastro", nombre: "Catastro (tabla)", donde: "fila 3", cita: 'CLAVE-DEMO-002,200,140,"Av. Nogal 48, Col. Centro"', mono: true },
        { sourceId: "scan", nombre: "Escritura (imagen leída)", donde: "línea L08", cita: "Superficie del terreno del predio CLAVE-DEMO-002: 200.00 m2" },
      ],
    },
    {
      fieldKey: "folio_registral",
      label: "Folio registral",
      valor: null,
      status: "unverified",
      blocking: true,
      propuesta: "en trámite.",
      fuentes: [{ sourceId: "scan", nombre: "Escritura", donde: "línea L09", cita: "Folio registral: en trámite." }],
      nota: "Esta cita no pasó la verificación, así que TRAZA no la acepta como valor.",
      aviso: "Folio registral: hay propuestas pero ninguna pasó la verificación de cita.",
    },
  ] as DemoCampo[],
};

export const DEMO_URL = caseUrl(DEMO.personName, DEMO.folio, DEMO.abreCampo);
