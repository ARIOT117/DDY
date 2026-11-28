import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import { extractFromScan } from "@/lib/si";
import type { SourceRecord } from "@/lib/connectors";

const rec = (lineId: string, text: string): SourceRecord => ({ lineId, entity: "", cells: { text: { value: text, quote: text, locator: lineId } } });
const RECORDS = [
  rec("L01", "Comparece la señora MARÍA ELENA TORRES,"),
  rec("L02", "Superficie del terreno del predio CLAVE-DEMO-001: 125.00 m2"),
];

// Servidor local que imita los dos proveedores; cada prueba decide qué responde.
let server: Server;
let base = "";
let last: { path: string; headers: IncomingHttpHeaders; body: Record<string, unknown> } | null = null;
let reply: (path: string) => { status: number; json: unknown } = () => ({ status: 500, json: {} });

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      last = { path: req.url ?? "", headers: req.headers, body: JSON.parse(raw || "{}") };
      const r = reply(req.url ?? "");
      res.writeHead(r.status, { "Content-Type": "application/json" });
      res.end(JSON.stringify(r.json));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(() => server.close());
afterEach(() => {
  for (const k of ["SI_PROVIDER", "SI_API_KEY", "SI_CLOUD_MODEL", "SI_CLOUD_URL", "SI_URL", "SI_MODEL"]) delete process.env[k];
  last = null;
});

const cloudOk = (fields: unknown[]) => ({
  status: 200,
  json: { model: "modelo-nube-prueba", stop_reason: "end_turn", content: [{ type: "thinking", thinking: "" }, { type: "text", text: JSON.stringify({ fields }) }] },
});
const ollamaOk = (fields: unknown[]) => ({ status: 200, json: { model: "modelo-local-prueba", message: { content: JSON.stringify({ fields }) } } });

function useCloud() {
  process.env.SI_PROVIDER = "cloud";
  process.env.SI_API_KEY = "clave-de-prueba";
  process.env.SI_CLOUD_MODEL = "modelo-nube-prueba";
  process.env.SI_CLOUD_URL = `${base}/nube`;
  process.env.SI_URL = `${base}/ollama`;
}

describe("SI en la nube como proveedor principal", () => {
  it("usa la nube, rotula live_si y manda una petición bien formada", async () => {
    useCloud();
    reply = () => cloudOk([{ fieldKey: "superficie_terreno_m2", lineId: "L02", value: "125.00 m2" }]);
    const r = await extractFromScan(RECORDS);
    expect(r.execution).toMatchObject({ mode: "live_si", usedForExtraction: true, responseStatus: "used", modelName: "modelo-nube-prueba" });
    expect(r.proposals).toEqual([{ fieldKey: "superficie_terreno_m2", lineId: "L02", value: "125.00 m2", sourceId: "scan" }]);
    expect(last?.path).toBe("/nube");
    expect(last?.headers["x-api-key"]).toBe("clave-de-prueba");
    expect(last?.headers["anthropic-version"]).toBe("2026-10-21");
    expect(last?.body).toMatchObject({ model: "modelo-nube-prueba", output_config: { format: { type: "json_schema" } } });
    // El texto OCR va como datos delimitados y el esquema solo admite líneas existentes.
    const msg = (last?.body.messages as { content: string }[])[0].content;
    expect(msg).toContain("<ocr_document>");
    const schema = JSON.stringify(last?.body.output_config);
    expect(schema).toContain('"enum":["L01","L02"]');
    expect(schema).not.toContain("verified");
  });

  it("un fallo pasajero de la nube se reintenta una vez", async () => {
    useCloud();
    let calls = 0;
    reply = () => (++calls === 1 ? { status: 529, json: {} } : cloudOk([{ fieldKey: "titular", lineId: "L01", value: "MARÍA ELENA TORRES" }]));
    const r = await extractFromScan(RECORDS);
    expect(calls).toBe(2);
    expect(r.execution).toMatchObject({ mode: "live_si", responseStatus: "used" });
  });

  it("un error de la petición (4xx) no se reintenta", async () => {
    useCloud();
    let cloudCalls = 0;
    reply = (p) => (p === "/nube" ? (cloudCalls++, { status: 400, json: {} }) : ollamaOk([]));
    const r = await extractFromScan(RECORDS);
    expect(cloudCalls).toBe(1);
    expect(r.execution.note).toMatch(/nube falló \(HTTP 400\)/);
  });

  it("si la nube falla, usa Ollama y lo declara", async () => {
    useCloud();
    reply = (p) => (p === "/nube" ? { status: 529, json: {} } : ollamaOk([{ fieldKey: "titular", lineId: "L01", value: "MARÍA ELENA TORRES" }]));
    const r = await extractFromScan(RECORDS);
    expect(r.execution).toMatchObject({ mode: "local_si", responseStatus: "used", modelName: "modelo-local-prueba" });
    expect(r.execution.note).toMatch(/SI en la nube falló \(HTTP 529\)/);
  });

  it("si fallan la nube y Ollama, cae en reglas y no finge SI", async () => {
    useCloud();
    reply = () => ({ status: 503, json: {} });
    const r = await extractFromScan(RECORDS);
    expect(r.execution).toMatchObject({ mode: "local_si", usedForExtraction: false, responseStatus: "rejected" });
    expect(r.execution.note).toMatch(/nube falló.*SI local falló.*No demuestra el componente de SI/);
    expect(r.proposals.length).toBeGreaterThan(0); // propuestas de las reglas, que también pasan por el verificador
  });

  it("respuesta fuera de esquema o declinada: no se usa", async () => {
    useCloud();
    reply = (p) => (p === "/nube"
      ? { status: 200, json: { model: "m", stop_reason: "end_turn", content: [{ type: "text", text: '{"fields":[{"fieldKey":"verified","lineId":"L99","value":"x"}]}' }] } }
      : { status: 503, json: {} });
    expect((await extractFromScan(RECORDS)).execution.note).toMatch(/nube falló \(respuesta fuera de esquema\)/);
    reply = (p) => (p === "/nube" ? { status: 200, json: { model: "m", stop_reason: "refusal", content: [] } } : { status: 503, json: {} });
    expect((await extractFromScan(RECORDS)).execution.note).toMatch(/nube falló \(el proveedor declinó la solicitud\)/);
  });

  it("sin clave configurada no llama a la nube", async () => {
    useCloud();
    delete process.env.SI_API_KEY;
    reply = (p) => (p === "/nube" ? cloudOk([]) : ollamaOk([]));
    const r = await extractFromScan(RECORDS);
    expect(last?.path).toBe("/ollama");
    expect(r.execution.note).toMatch(/falta SI_API_KEY o SI_CLOUD_MODEL/);
  });
});
