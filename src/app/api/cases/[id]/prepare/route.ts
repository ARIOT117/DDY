import { PrepareBodySchema } from "@/types/contracts";
import { handle, ok, parseBody } from "@/lib/engine/http";
import { prepare } from "@/lib/engine/service";

export const dynamic = "force-dynamic";

export function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await ctx.params;
    return ok(await prepare(id, await parseBody(req, PrepareBodySchema)));
  });
}
