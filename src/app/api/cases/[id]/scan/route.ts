import { readFile } from "node:fs/promises";
import { fail } from "@/lib/engine/http";
import { scanFileForCaseId } from "@/lib/engine/cases";

export const dynamic = "force-dynamic";

export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const file = scanFileForCaseId(id);
  if (!file) return fail(404, "NOT_FOUND", "Escaneo no encontrado.");
  try {
    return new Response(new Uint8Array(await readFile(file)), { headers: { "Content-Type": "image/png", "Cache-Control": "no-store" } });
  } catch {
    return fail(404, "NOT_FOUND", "Escaneo no encontrado.");
  }
}
