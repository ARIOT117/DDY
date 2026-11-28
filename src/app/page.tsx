"use client";
import { useCallback, useEffect, useReducer, useRef, useSyncExternalStore } from "react";
import type { CaseSummary, CasePacket, ReviewBody } from "@/types/contracts";
import {
  ApiClientError,
  USE_MOCK,
  approveCase,
  downloadBlob,
  exportCase,
  isAbortError,
  messageFor,
  prepareCase,
  reviewField,
  searchCases,
} from "@/lib/apiClient";
import { Header } from "@/components/Header";
import { SearchPanel } from "@/components/SearchPanel";
import { HojaViva } from "@/components/HojaViva";
import { RayosX } from "@/components/RayosX";
import { ApprovalBar } from "@/components/ApprovalBar";
import { ExportButton } from "@/components/ExportButton";
import { ErrorNotice } from "@/components/ErrorNotice";
import { ReprocessDialog } from "@/components/ReprocessDialog";
import { initialState, reducer, type DisplayError } from "@/components/state";
import { useState } from "react";

const MOBILE_QUERY = "(max-width: 800px)";
function useIsMobile(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(MOBILE_QUERY);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia(MOBILE_QUERY).matches,
    () => false,
  );
}

function toError(e: unknown): ApiClientError {
  if (e instanceof ApiClientError) return e;
  return new ApiClientError("INTERNAL", 0, messageFor(e));
}
const display = (e: ApiClientError): DisplayError => ({ code: e.code, message: e.message });

export default function Home() {
  const [state, dispatch] = useReducer(reducer, initialState);
  const [confirmReprocess, setConfirmReprocess] = useState<CaseSummary | null>(null);
  const isMobile = useIsMobile();

  const searchTok = useRef(0);
  const prepTok = useRef(0);
  const preparingRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const { packet, activeKey } = state;
  const activeField = packet?.fields.find((f) => f.fieldKey === activeKey) ?? null;
  const overlayOpen = isMobile && activeField !== null;

  // Búsqueda
  const onSearch = useCallback(async (name: string, folio: string) => {
    abortRef.current?.abort();
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    const tok = ++searchTok.current;
    ++prepTok.current;
    preparingRef.current = false;
    dispatch({ type: "search_start" });
    try {
      const res = await searchCases(name, folio, { signal: ctrl.signal });
      if (tok !== searchTok.current) return;
      dispatch({ type: "search_ok", cases: res.cases });
    } catch (e) {
      if (tok !== searchTok.current || isAbortError(e)) return;
      const err = toError(e);
      if (err.code === "NOT_FOUND" || err.code === "IDENTITY_MISMATCH") dispatch({ type: "search_ok", cases: [] });
      else dispatch({ type: "search_fail", error: display(err) });
    }
  }, []);

  // Preparación
  const runPrepare = useCallback(async (caseId: string, personName: string, folio: string, force: boolean) => {
    if (preparingRef.current) return;
    preparingRef.current = true;
    const tok = ++prepTok.current;
    dispatch({ type: "prepare_start" });
    try {
      const p = await prepareCase(caseId, force ? { personName, folio, force: true } : { personName, folio });
      if (tok !== prepTok.current) return;
      dispatch({ type: "prepare_ok", packet: p });
    } catch (e) {
      if (tok !== prepTok.current) return;
      dispatch({ type: "prepare_fail", error: display(toError(e)) });
    } finally {
      if (tok === prepTok.current) preparingRef.current = false;
    }
  }, []);

  const onPrepare = (c: CaseSummary) => runPrepare(c.caseId, c.personName, c.folio, false);
  const onReload = useCallback(() => {
    const p = stateRef.current.packet;
    if (p) void runPrepare(p.caseId, p.personName, p.folio, false);
  }, [runPrepare]);

  // Rayos X: abrir/cerrar con retorno de foco
  const closeField = useCallback(() => {
    const key = stateRef.current.activeKey;
    dispatch({ type: "close" });
    if (key) setTimeout(() => document.getElementById(`campo-${key}`)?.focus(), 0);
  }, []);

  useEffect(() => {
    if (!activeKey) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector("dialog[open]")) closeField();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [activeKey, closeField]);

  // Mutaciones: devuelven el error (o null) para que el componente lo muestre junto al control.
  const guard = (err: ApiClientError): ApiClientError => {
    if (err.code === "NOT_FOUND") dispatch({ type: "prepare_fail", error: display(err) });
    if (err.code === "STALE_REVISION") {
      closeField();
      dispatch({ type: "error", error: display(err) });
    }
    return err;
  };

  const onReview = async (body: ReviewBody): Promise<ApiClientError | null> => {
    const cur = stateRef.current.packet;
    if (!cur) return null;
    const tok = prepTok.current;
    try {
      const p = await reviewField(cur.caseId, body);
      if (tok !== prepTok.current) return null;
      const f = p.fields.find((x) => x.fieldKey === body.fieldKey);
      dispatch({ type: "packet", packet: p, notice: `Guardado: ${f?.selectedValue ?? "—"} · ${body.reviewer} · ${body.reason}` });
      return null;
    } catch (e) {
      if (tok !== prepTok.current) return null;
      return guard(toError(e));
    }
  };

  const onApprove = async (reviewer: string): Promise<ApiClientError | null> => {
    const cur = stateRef.current.packet;
    if (!cur) return null;
    const tok = prepTok.current;
    try {
      const p: CasePacket = await approveCase(cur.caseId, { revisionId: cur.revisionId, reviewer });
      if (tok !== prepTok.current) return null;
      dispatch({ type: "packet", packet: p, notice: `Aprobada por ${reviewer}.` });
      return null;
    } catch (e) {
      if (tok !== prepTok.current) return null;
      return guard(toError(e));
    }
  };

  const onExport = async (): Promise<ApiClientError | null> => {
    const cur = stateRef.current.packet;
    if (!cur || cur.status !== "approved") return null;
    const tok = prepTok.current;
    try {
      const { blob, filename } = await exportCase(cur.caseId, cur.revisionId);
      if (tok === prepTok.current) downloadBlob(blob, filename);
      return null;
    } catch (e) {
      if (tok !== prepTok.current) return null;
      return guard(toError(e));
    }
  };

  const preparedCaseId = packet?.caseId ?? null;

  return (
    <>
      <div inert={overlayOpen}>
        <Header mock={USE_MOCK} />
      </div>
      <main className="principal">
        <div inert={overlayOpen}>
          <SearchPanel
            searching={state.search === "loading"}
            searched={state.search === "done"}
            matches={state.matches}
            preparing={state.preparing}
            preparedCaseId={preparedCaseId}
            onSearch={onSearch}
            onPrepare={onPrepare}
            onReprocess={(c) => setConfirmReprocess(c)}
          />
          {state.error ? <ErrorNotice error={state.error} onReload={packet ? onReload : undefined} busy={state.preparing} /> : null}
        </div>
        <div role="status" className="anuncio">{state.notice ?? ""}</div>
        {packet ? (
          <div className="rejilla">
            <div className="col-hoja" inert={overlayOpen}>
              <HojaViva
                packet={packet}
                activeKey={activeKey}
                onSelect={(key) => dispatch({ type: "open", key })}
              >
                <ApprovalBar key={packet.revisionId} packet={packet} onApprove={onApprove} />
                <ExportButton packet={packet} onExport={onExport} />
              </HojaViva>
            </div>
            <RayosX packet={packet} field={activeField} onClose={closeField} onReview={onReview} />
          </div>
        ) : null}
      </main>
      <ReprocessDialog
        open={confirmReprocess !== null}
        onCancel={() => setConfirmReprocess(null)}
        onConfirm={() => {
          const c = confirmReprocess;
          setConfirmReprocess(null);
          if (c) void runPrepare(c.caseId, c.personName, c.folio, true);
        }}
      />
    </>
  );
}
