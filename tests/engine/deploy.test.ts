import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { cp, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { allowPrepare, clientIp, resetRateLimits } from "@/lib/engine/ratelimit";
import * as prepareRoute from "@/app/api/cases/[id]/prepare/route";
import * as resetRoute from "@/app/api/admin/reset/route";

const tmp: string[] = [];
const A = { personName: "María Elena Torres", folio: "EXP-2026-001" };

beforeEach(async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "traza-deploy-"));
  tmp.push(dir);
  await cp(path.join(process.cwd(), "fixtures"), path.join(dir, "fixtures"), { recursive: true });
  process.env.TRAZA_FIXTURES_DIR = path.join(dir, "fixtures");
  process.env.TRAZA_STATE_DIR = path.join(dir, "state");
  delete process.env.SI_PROVIDER;
  resetRateLimits();
});
afterEach(() => {
  for (const k of ["TRAZA_PREPARE_LIMIT", "TRAZA_PREPARE_GLOBAL_LIMIT", "TRAZA_RESET_TOKEN"]) delete process.env[k];
});
afterAll(async () => Promise.all(tmp.map((d) => rm(d, { recursive: true, force: true }))));

const prepareReq = (ip: string) =>
  prepareRoute.POST(
    new Request("http://t/api/cases/EXP-2026-001/prepare", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": ip }, body: JSON.stringify(A) }),
    { params: Promise.resolve({ id: "EXP-2026-001" }) },
  );

describe("límite de preparaciones", () => {
  it("por IP: corta al llegar al límite y no afecta a otra IP", () => {
    process.env.TRAZA_PREPARE_LIMIT = "2";
    expect([allowPrepare("1.1.1.1"), allowPrepare("1.1.1.1"), allowPrepare("1.1.1.1")]).toEqual([true, true, false]);
    expect(allowPrepare("2.2.2.2")).toBe(true);
    expect(allowPrepare("1.1.1.1", Date.now() + 11 * 60_000)).toBe(true); // la ventana de 10 min se libera
  });

  it("tope global aunque cada petición use otra IP", () => {
    process.env.TRAZA_PREPARE_GLOBAL_LIMIT = "3";
    expect(["a", "b", "c", "d"].map((ip) => allowPrepare(ip))).toEqual([true, true, true, false]);
  });

  it("la IP sale del proxy, no de lo que el cliente antepone", () => {
    const req = (h: Record<string, string>) => new Request("http://t", { headers: h });
    expect(clientIp(req({ "x-forwarded-for": "6.6.6.6, 203.0.113.7" }))).toBe("203.0.113.7");
    expect(clientIp(req({ "x-real-ip": "198.51.100.2", "x-forwarded-for": "6.6.6.6" }))).toBe("198.51.100.2");
  });

  it("la ruta prepare responde 429 RATE_LIMITED con el error del contrato", async () => {
    process.env.TRAZA_PREPARE_LIMIT = "1";
    expect((await prepareReq("9.9.9.9")).status).toBe(200);
    const res = await prepareReq("9.9.9.9");
    expect(res.status).toBe(429);
    expect(await res.json()).toMatchObject({ error: { code: "RATE_LIMITED" } });
  });
});

describe("reinicio de expedientes", () => {
  const reset = (token?: string) =>
    resetRoute.POST(new Request("http://t/api/admin/reset", { method: "POST", headers: token ? { "x-traza-reset-token": token } : {} }));

  it("apagado sin token configurado, y 404 con token equivocado", async () => {
    expect((await reset("lo-que-sea-1234567890")).status).toBe(404);
    process.env.TRAZA_RESET_TOKEN = "token-de-prueba-largo-123";
    expect((await reset()).status).toBe(404);
    expect((await reset("token-equivocado-1234567")).status).toBe(404);
  });

  it("con el token correcto borra los expedientes guardados", async () => {
    process.env.TRAZA_RESET_TOKEN = "token-de-prueba-largo-123";
    expect((await prepareReq("4.4.4.4")).status).toBe(200);
    const cases = path.join(process.env.TRAZA_STATE_DIR!, "cases");
    expect((await readdir(cases)).length).toBeGreaterThan(0);
    expect((await reset("token-de-prueba-largo-123")).status).toBe(200);
    await expect(readdir(cases)).rejects.toThrow();
  });
});
