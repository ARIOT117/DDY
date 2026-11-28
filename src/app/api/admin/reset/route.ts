import { timingSafeEqual } from "node:crypto";
import { rm } from "node:fs/promises";
import path from "node:path";
import { fail, handle, ok } from "@/lib/engine/http";
import { stateDir } from "@/lib/store";

export const dynamic = "force-dynamic";

const same = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/**
 * Reinicia los expedientes (decisiones, aprobaciones e historial) antes de presentar.
 * Fuera de la API del contrato. Apagado (404) si no hay TRAZA_RESET_TOKEN de al menos 16 caracteres.
 */
export function POST(req: Request) {
  return handle(async () => {
    const token = process.env.TRAZA_RESET_TOKEN ?? "";
    if (token.length < 16) return fail(404, "NOT_FOUND", "No encontrado.");
    if (!same(req.headers.get("x-traza-reset-token") ?? "", token)) return fail(404, "NOT_FOUND", "No encontrado.");
    await rm(path.join(stateDir(), "cases"), { recursive: true, force: true });
    return ok({ reset: true });
  });
}
