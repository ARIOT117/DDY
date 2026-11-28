import { PrepareBodySchema } from "@/types/contracts";
import { handle, ok, parseBody } from "@/lib/engine/http";
import { allowPrepare, clientIp } from "@/lib/engine/ratelimit";
import { ApiFail, prepare } from "@/lib/engine/service";

export const dynamic = "force-dynamic";

export function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await ctx.params;
    const body = await parseBody(req, PrepareBodySchema);
    if (!allowPrepare(clientIp(req))) throw new ApiFail(429, "RATE_LIMITED", "Se alcanzó el límite de preparaciones. Espera unos minutos e intenta de nuevo.");
    return ok(await prepare(id, body));
  });
}
