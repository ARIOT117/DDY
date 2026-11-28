import { ApproveBodySchema } from "@/types/contracts";
import { handle, ok, parseBody } from "@/lib/engine/http";
import { approve } from "@/lib/engine/service";

export const dynamic = "force-dynamic";

export function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await ctx.params;
    return ok(await approve(id, await parseBody(req, ApproveBodySchema)));
  });
}
