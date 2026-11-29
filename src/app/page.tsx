import { App } from "@/components/App";

type SP = Promise<Record<string, string | string[] | undefined>>;

/** `/` es el Inicio; con ?nombre y ?folio, la app (el primer pintado ya es el de carga, no el Inicio). */
export default async function Page({ searchParams }: { searchParams: SP }) {
  const sp = await searchParams;
  const tiene = (k: string) => typeof sp[k] === "string" && sp[k].trim() !== "";
  return <App modo="inicio" conCaso={tiene("nombre") && tiene("folio")} />;
}
