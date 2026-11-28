import type { CasePacket, CaseSummary } from "@/types/contracts";
import type { ClientErrorCode } from "@/lib/apiClient";

export type DisplayError = { code: ClientErrorCode; message: string };

export type State = {
  search: "idle" | "loading" | "done";
  matches: CaseSummary[];
  preparing: boolean;
  packet: CasePacket | null;
  activeKey: string | null;
  error: DisplayError | null;
  notice: string | null;
};

export const initialState: State = {
  search: "idle",
  matches: [],
  preparing: false,
  packet: null,
  activeKey: null,
  error: null,
  notice: null,
};

export type Action =
  | { type: "search_start" }
  | { type: "search_ok"; cases: CaseSummary[] }
  | { type: "search_fail"; error: DisplayError }
  | { type: "prepare_start" }
  | { type: "prepare_ok"; packet: CasePacket }
  | { type: "prepare_fail"; error: DisplayError }
  | { type: "packet"; packet: CasePacket; notice?: string }
  | { type: "error"; error: DisplayError | null }
  | { type: "open"; key: string }
  | { type: "close" };

export function reducer(s: State, a: Action): State {
  switch (a.type) {
    case "search_start":
      return { ...initialState, search: "loading" };
    case "search_ok":
      return { ...initialState, search: "done", matches: a.cases };
    case "search_fail":
      return { ...initialState, search: "idle", error: a.error };
    case "prepare_start":
      return { ...s, preparing: true, error: null, notice: null };
    case "prepare_ok":
      return { ...s, preparing: false, packet: a.packet, activeKey: null, error: null, notice: null };
    case "prepare_fail":
      if (a.error.code === "NOT_FOUND") return { ...initialState, error: a.error };
      return { ...s, preparing: false, error: a.error };
    case "packet": {
      const stillThere = s.activeKey && a.packet.fields.some((f) => f.fieldKey === s.activeKey);
      return { ...s, packet: a.packet, activeKey: stillThere ? s.activeKey : null, error: null, notice: a.notice ?? null };
    }
    case "error":
      return { ...s, error: a.error };
    case "open":
      return { ...s, activeKey: a.key };
    case "close":
      return { ...s, activeKey: null };
  }
}
