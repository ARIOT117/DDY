import type { CasePacket, CaseSummary } from "@/types/contracts";
import type { ClientErrorCode } from "@/lib/apiClient";

export type DisplayError = { code: ClientErrorCode; message: string };

export type State = {
  search: "idle" | "loading" | "done";
  matches: CaseSummary[];
  preparing: boolean;
  packet: CasePacket | null;
  activeKey: string | null;
  /** true si en esta sesión ya hubo un expediente abierto: se mantiene el layout de trabajo. */
  opened: boolean;
  error: DisplayError | null;
  notice: string | null;
  /** Aviso visible en la hoja: una decisión llegó tarde y no se aplicó. */
  aviso: string | null;
};

export const initialState: State = {
  search: "idle",
  matches: [],
  preparing: false,
  packet: null,
  activeKey: null,
  opened: false,
  error: null,
  notice: null,
  aviso: null,
};

export type Action =
  | { type: "search_start" }
  | { type: "search_ok"; cases: CaseSummary[] }
  | { type: "search_fail"; error: DisplayError }
  | { type: "prepare_start" }
  | { type: "prepare_ok"; packet: CasePacket }
  | { type: "prepare_fail"; error: DisplayError }
  | { type: "prepare_cancel"; notice: string }
  | { type: "packet"; packet: CasePacket; notice?: string }
  | { type: "error"; error: DisplayError | null }
  | { type: "discard"; aviso: string }
  | { type: "open"; key: string }
  | { type: "close" };

export function reducer(s: State, a: Action): State {
  switch (a.type) {
    case "search_start":
      // La ficha abierta sigue en pantalla mientras se busca otra cosa; buscar aborta cualquier preparación.
      return { ...s, search: "loading", matches: [], preparing: false, error: null, notice: null, aviso: null };
    case "search_ok": {
      // Única regla de «conservar el expediente»: sigue en los resultados.
      const cur = s.packet;
      const keep = cur !== null && a.cases.some((c) => c.caseId === cur.caseId);
      return {
        ...initialState,
        opened: s.opened,
        preparing: s.preparing,
        search: "done",
        matches: a.cases,
        packet: keep ? cur : null,
        activeKey: keep ? s.activeKey : null,
        aviso: keep ? s.aviso : null,
        error: keep ? s.error : null,
      };
    }
    case "search_fail":
      return { ...s, search: "idle", matches: [], preparing: false, error: a.error, notice: null };
    case "prepare_start":
      // Preparar aborta la búsqueda en vuelo: no debe quedar en «loading».
      return { ...s, search: s.search === "loading" ? "idle" : s.search, preparing: true, error: null, notice: null, aviso: null };
    case "prepare_ok":
      return { ...s, preparing: false, packet: a.packet, activeKey: null, opened: true, error: null, notice: null };
    case "prepare_fail":
      // Un 404 descarta la hoja y los resultados, pero ya hubo expediente: no se vuelve a la portada.
      if (a.error.code === "NOT_FOUND") return { ...initialState, opened: s.opened, error: a.error };
      return { ...s, preparing: false, error: a.error };
    case "prepare_cancel":
      return { ...s, preparing: false, notice: a.notice };
    case "packet": {
      const stillThere = s.activeKey && a.packet.fields.some((f) => f.fieldKey === s.activeKey);
      return { ...s, packet: a.packet, activeKey: stillThere ? s.activeKey : null, error: null, notice: a.notice ?? null, aviso: null };
    }
    case "error":
      return { ...s, error: a.error };
    case "discard":
      return { ...s, aviso: a.aviso };
    case "open":
      return { ...s, activeKey: a.key };
    case "close":
      return { ...s, activeKey: null };
  }
}
