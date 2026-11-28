/**
 * MOCK SOLO PARA DESARROLLO DE UI (Dev B) mientras el motor avanza.
 * No es una ejecución real: ni SI ni OCR corrieron para producir esto.
 * Las rutas /api/* JAMÁS deben importar este archivo ni servirlo en demo.
 * Datos 100 % ficticios — «Datos sintéticos de demostración».
 */
import type { ApiError, CasePacket, CaseSearchResponse, Evidence } from "@/types/contracts";

export const MOCK_IS_DEV_ONLY = true as const;

const PREDIO = "CLAVE-DEMO-001";
const V = { crm: "mock-crm-v1", exp: "mock-exp-v1", cat: "mock-cat-v1", pag: "mock-pag-v1", reg: "mock-reg-v1", scan: "mock-scan-v1" };

const ev = (e: Omit<Evidence, "verified" | "sameEntityKey"> & { sameEntityKey?: string }): Evidence => ({
  sameEntityKey: PREDIO,
  verified: true,
  verificationNote: "MOCK: verificación no ejecutada; valor ilustrativo",
  ...e,
});

export const mockCasePacket: CasePacket = {
  caseId: "EXP-2026-001",
  folio: "EXP-2026-001",
  personName: "María Elena Torres",
  templateName: "Ficha de trámite predial (borrador)",
  revisionId: "rev-mock-0001",
  status: "needs_review",
  siExecution: {
    mode: "deterministic_fallback",
    usedForExtraction: false,
    responseStatus: "not_executed",
    note: "MOCK de desarrollo: no hubo llamada a proveedor SI.",
  },
  ocrExecution: {
    mode: "cached",
    engine: "mock",
    note: "MOCK de desarrollo: OCR no ejecutado; texto ilustrativo.",
  },
  scanImageUrl: "/api/cases/EXP-2026-001/scan",
  sources: [
    { id: "crm", kind: "crm", name: "CRM (sintético)", format: "JSON", simulated: true, locator: "fixtures/crm.json", status: "ok", readMs: 2 },
    { id: "expedientes", kind: "expedientes", name: "Gestor de expedientes (sintético)", format: "JSON", simulated: true, locator: "fixtures/expedientes.json", status: "ok", readMs: 1 },
    { id: "catastro", kind: "catastro", name: "Catastro (sintético)", format: "CSV", simulated: true, locator: "fixtures/catastro.csv", status: "ok", readMs: 3 },
    { id: "pagos", kind: "pagos", name: "Tesorería/Pagos (sintético)", format: "CSV", simulated: true, locator: "fixtures/pagos.csv", status: "ok", readMs: 2 },
    { id: "registro", kind: "registro", name: "Registro Público (sintético)", format: "XML", simulated: true, locator: "fixtures/registro.xml", status: "ok", readMs: 4 },
    { id: "scan", kind: "scan", name: "Escritura ficticia escaneada", format: "PNG+OCR", simulated: true, locator: "fixtures/scans/EXP-2026-001.png", status: "ok", readMs: 0, origin: "ocr_cached" },
  ],
  fields: [
    {
      fieldKey: "titular",
      label: "Titular",
      kind: "text",
      selectedValue: "María Elena Torres",
      status: "supported",
      blocking: false,
      candidates: [
        {
          id: "cand-titular-crm",
          fieldKey: "titular",
          value: "María Elena Torres",
          normalizedValue: "MARIA ELENA TORRES",
          evidence: ev({
            sourceId: "crm", sourceKind: "crm", locator: "crm.json#/clientes/0/nombre", sourceVersion: V.crm,
            quote: "\"nombre\": \"María Elena Torres\"", fieldKey: "titular", fieldLabel: "Titular", sameEntityKey: "EXP-2026-001",
          }),
        },
      ],
    },
    {
      fieldKey: "clave_predio",
      label: "Clave del predio",
      kind: "code",
      selectedValue: PREDIO,
      status: "supported",
      blocking: false,
      candidates: [
        {
          id: "cand-clave-cat",
          fieldKey: "clave_predio",
          value: PREDIO,
          normalizedValue: PREDIO,
          evidence: ev({
            sourceId: "catastro", sourceKind: "catastro", locator: "catastro.csv#fila=2#columna=clave_predio", sourceVersion: V.cat,
            quote: `${PREDIO},120`, fieldKey: "clave_predio", fieldLabel: "Clave del predio",
          }),
        },
      ],
    },
    {
      fieldKey: "superficie_terreno_m2",
      label: "Superficie del terreno (m²)",
      kind: "number",
      selectedValue: null,
      status: "conflict",
      blocking: true,
      candidates: [
        {
          id: "cand-sup-scan",
          fieldKey: "superficie_terreno_m2",
          value: "125.00 m²",
          normalizedValue: "125",
          evidence: ev({
            sourceId: "scan", sourceKind: "scan", locator: "scans/EXP-2026-001.png#pag=1#linea=L09", sourceVersion: V.scan,
            quote: `Superficie del terreno del predio ${PREDIO}: 125.00 m²`, fieldKey: "superficie_terreno_m2",
            fieldLabel: "Superficie del terreno", lineId: "L09", page: 1, bbox: { x: 80, y: 420, w: 620, h: 28 }, ocrConfidence: 91,
          }),
        },
        {
          id: "cand-sup-cat",
          fieldKey: "superficie_terreno_m2",
          value: "120",
          normalizedValue: "120",
          evidence: ev({
            sourceId: "catastro", sourceKind: "catastro", locator: "catastro.csv#fila=2#columna=superficie_terreno_m2", sourceVersion: V.cat,
            quote: `${PREDIO},120`, fieldKey: "superficie_terreno_m2", fieldLabel: "Superficie del terreno",
          }),
        },
      ],
    },
    {
      fieldKey: "folio_registral",
      label: "Folio registral",
      kind: "code",
      selectedValue: "FR-DEMO-007731",
      status: "supported",
      blocking: false,
      candidates: [
        {
          id: "cand-fr-reg",
          fieldKey: "folio_registral",
          value: "FR-DEMO-007731",
          normalizedValue: "FR-DEMO-007731",
          evidence: ev({
            sourceId: "registro", sourceKind: "registro", locator: "registro.xml#/registro/predio[@clave='CLAVE-DEMO-001']/folio", sourceVersion: V.reg,
            quote: "<folio>FR-DEMO-007731</folio>", fieldKey: "folio_registral", fieldLabel: "Folio registral",
          }),
        },
      ],
    },
    {
      fieldKey: "estado_pago",
      label: "Estado de pago predial",
      kind: "text",
      selectedValue: "Adeudo 2026",
      status: "supported",
      blocking: false,
      candidates: [
        {
          id: "cand-pago",
          fieldKey: "estado_pago",
          value: "Adeudo 2026",
          normalizedValue: "ADEUDO 2026",
          evidence: ev({
            sourceId: "pagos", sourceKind: "pagos", locator: "pagos.csv#fila=2#columna=estado", sourceVersion: V.pag,
            quote: `${PREDIO},Adeudo 2026,Pendiente bimestre 6`, fieldKey: "estado_pago", fieldLabel: "Estado de pago",
          }),
        },
      ],
    },
  ],
  alerts: [
    {
      id: "alert-sup-conflict",
      kind: "conflict",
      severity: "blocking",
      fieldKey: "superficie_terreno_m2",
      message: `Superficie del terreno del predio ${PREDIO}: escritura 125.00 m² vs catastro 120 m². Requiere decisión humana.`,
      resolved: false,
    },
    {
      id: "alert-pago",
      kind: "business_warning",
      severity: "warning",
      fieldKey: "estado_pago",
      message: "Pago predial con adeudo registrado (aviso no bloqueante).",
      resolved: false,
    },
  ],
};

export const mockSearchResponse: CaseSearchResponse = {
  cases: [{ caseId: "EXP-2026-001", folio: "EXP-2026-001", personName: "María Elena Torres", templateName: mockCasePacket.templateName }],
};

export const mockEmptySearch: CaseSearchResponse = { cases: [] };

export const mockNotFoundError: ApiError = { error: { code: "NOT_FOUND", message: "Expediente no encontrado." } };

export const mockStaleRevisionError: ApiError = {
  error: { code: "STALE_REVISION", message: "La revisión cambió; recarga el expediente antes de continuar." },
};
