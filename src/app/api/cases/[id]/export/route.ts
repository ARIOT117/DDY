import { DOCX_MIME, ExportBodySchema } from "@/types/contracts";
import { handle, parseBody } from "@/lib/engine/http";
import { exportDocx } from "@/lib/engine/service";

export const dynamic = "force-dynamic";

export function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await ctx.params;
    const { revisionId } = await parseBody(req, ExportBodySchema);
    const { bytes, filename } = await exportDocx(id, revisionId);
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": DOCX_MIME,
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Content-Length": String(bytes.length),
        "Cache-Control": "no-store",
      },
    });
  });
}
