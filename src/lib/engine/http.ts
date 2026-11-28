import { NextResponse } from "next/server";
import type { z } from "zod";
import type { ApiError, ApiErrorCode } from "@/types/contracts";
import { ApiFail } from "./service";

export const fail = (status: number, code: ApiErrorCode, message: string) =>
  NextResponse.json<ApiError>({ error: { code, message } }, { status, headers: { "Cache-Control": "no-store" } });

export const ok = (body: unknown) => NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });

export async function parseBody<T extends z.ZodTypeAny>(req: Request, schema: T): Promise<z.infer<T>> {
  let raw: unknown;
  try {
    raw = await req.json();
  } catch {
    throw new ApiFail(400, "INVALID_INPUT", "Cuerpo JSON inválido.");
  }
  const r = schema.safeParse(raw);
  if (!r.success) throw new ApiFail(400, "INVALID_INPUT", `Entrada inválida: ${r.error.issues.map((i) => i.path.join(".") || i.message).join(", ")}`);
  return r.data;
}

/** Envuelve un handler: ApiFail → JSON del contrato; cualquier otro error → 500 genérico sin detalles. */
export async function handle(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof ApiFail) return fail(e.status, e.code, e.message);
    console.error("[traza] error interno", e instanceof Error ? e.message : e);
    return fail(500, "INTERNAL", "Error interno.");
  }
}
