import { CaseSearchQuerySchema } from "@/types/contracts";
import { handle, ok } from "@/lib/engine/http";
import { ApiFail, search } from "@/lib/engine/service";

export const dynamic = "force-dynamic";

export function GET(req: Request) {
  return handle(async () => {
    const q = new URL(req.url).searchParams;
    const r = CaseSearchQuerySchema.safeParse({ name: q.get("name") ?? "", folio: q.get("folio") ?? "" });
    if (!r.success) throw new ApiFail(400, "INVALID_INPUT", "Se requieren nombre y folio.");
    return ok(await search(r.data.name, r.data.folio));
  });
}
