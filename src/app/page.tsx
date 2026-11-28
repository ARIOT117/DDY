"use client";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { CaseSummary } from "@/types/contracts";
import { USE_MOCK } from "@/lib/apiClient";
import { Header } from "@/components/Header";
import { SearchPanel } from "@/components/SearchPanel";
import { HojaViva } from "@/components/HojaViva";
import { RayosX } from "@/components/RayosX";
import { ApprovalBar } from "@/components/ApprovalBar";
import { ExportButton } from "@/components/ExportButton";
import { ErrorNotice } from "@/components/ErrorNotice";
import { ReprocessDialog } from "@/components/ReprocessDialog";
import { MOBILE_QUERY, isLiso, useExpediente } from "@/components/useExpediente";
import { adjacentFieldKey, caseUrl, homeUrl } from "@/components/logic";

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

const prefersReduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export default function Home() {
  const [confirmReprocess, setConfirmReprocess] = useState<CaseSummary | null>(null);
  const [liso, setLiso] = useState(false);
  const isMobile = useIsMobile();
  const scrollRef = useRef<number | null>(null);
  const returnFocus = useRef<{ key: string; y: number | null } | null>(null);
  // Si el último «open» fue automático, Rayos X no roba el foco.
  const quietRef = useRef(false);
  const hadPacket = useRef(false);

  const { state, dispatch, stateRef, query, setQuery, flashKey, staleSeq, onSearch, prepare, cancelPrepare, reload, onReview, onApprove, onExport } = useExpediente({
    onOpen: (key, o) => openField(key, o),
    onReloadOpen: (key) => {
      returnFocus.current = { key, y: scrollRef.current };
      scrollRef.current = null;
    },
    onStale: () => {
      // El aviso (con foco) vive en la hoja: el foco no vuelve al campo.
      scrollRef.current = null;
      returnFocus.current = null;
    },
  });

  const { packet, activeKey } = state;
  const activeField = packet?.fields.find((f) => f.fieldKey === activeKey) ?? null;
  const overlayOpen = isMobile && activeField !== null;
  const portada = packet === null && !state.opened;
  const home = homeUrl(liso);

  useEffect(() => setLiso(isLiso()), []);

  // Rayos X: abrir/cerrar con retorno de foco y de posición
  const openField = useCallback((key: string, o?: { keepScroll?: boolean; quiet?: boolean }) => {
    if (stateRef.current.activeKey === null) scrollRef.current = o?.keepScroll ? null : window.scrollY;
    quietRef.current = o?.quiet === true;
    dispatch({ type: "open", key });
  }, [dispatch, stateRef]);

  const closeField = useCallback(() => {
    const key = stateRef.current.activeKey;
    if (!key) return;
    returnFocus.current = { key, y: scrollRef.current };
    scrollRef.current = null;
    dispatch({ type: "close" });
  }, [dispatch, stateRef]);

  // El foco vuelve al campo cuando el panel ya se cerró (y el resto dejó de estar inert).
  useEffect(() => {
    if (activeKey !== null) return;
    const r = returnFocus.current;
    if (!r) return;
    returnFocus.current = null;
    document.getElementById(`campo-${r.key}`)?.focus({ preventScroll: true });
    if (r.y !== null) {
      const y = r.y;
      requestAnimationFrame(() => window.scrollTo({ top: y, behavior: "instant" }));
    }
  }, [activeKey]);

  const goTo = useCallback((key: string) => {
    const el = document.getElementById(`campo-${key}`);
    const instant = prefersReduced() || window.matchMedia(MOBILE_QUERY).matches;
    el?.scrollIntoView({ behavior: instant ? "auto" : "smooth", block: "nearest" });
    openField(key, { keepScroll: true });
  }, [openField]);

  const goApprove = useCallback(() => {
    const el = document.getElementById("aprobacion");
    el?.scrollIntoView({ behavior: prefersReduced() ? "auto" : "smooth", block: "center" });
    document.getElementById("aprob-revisor")?.focus({ preventScroll: true });
  }, []);

  // La URL refleja el expediente preparado y el campo abierto; si la hoja se descarta, vuelve a la portada.
  const shown = packet !== null;
  const url = packet ? caseUrl(packet.personName, packet.folio, activeKey, liso) : home;
  useEffect(() => {
    if (shown || hadPacket.current) window.history.replaceState(null, "", url);
    hadPacket.current = shown;
  }, [url, shown]);

  // Teclado: Esc cierra Rayos X; «]» y «[» pasan al campo siguiente / anterior.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // AltGr llega como ctrl+alt a la vez: solo se descarta meta o exactamente uno de los dos.
      if (e.defaultPrevented || e.metaKey || e.ctrlKey !== e.altKey) return;
      if (document.querySelector("dialog[open]")) return;
      if (e.key === "Escape") {
        if (stateRef.current.activeKey) closeField();
        return;
      }
      if (e.key !== "]" && e.key !== "[") return;
      const t = e.target instanceof HTMLElement ? e.target : null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      const p = stateRef.current.packet;
      if (!p) return;
      const next = adjacentFieldKey(p.fields.map((f) => f.fieldKey), stateRef.current.activeKey, e.key === "]" ? 1 : -1);
      if (next) {
        e.preventDefault();
        goTo(next);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [closeField, goTo, stateRef]);

  const preparedCaseId = packet?.caseId ?? null;
  const stale = packet !== null && state.error?.code === "STALE_REVISION" ? state.error : null;
  const reprocessCurrent = () => {
    if (!packet) return;
    const c = state.matches.find((m) => m.caseId === packet.caseId);
    setConfirmReprocess(c ?? { caseId: packet.caseId, personName: packet.personName, folio: packet.folio, templateName: packet.templateName });
  };

  return (
    <>
      <div className="cabecera-env" inert={overlayOpen}>
        <Header mock={USE_MOCK} compact={!portada} homeHref={home} />
      </div>
      <main className={portada ? "principal portada-main" : "principal"}>
        <div inert={overlayOpen}>
          <SearchPanel
            name={query.name}
            folio={query.folio}
            onName={(name) => setQuery((q) => ({ ...q, name }))}
            onFolio={(folio) => setQuery((q) => ({ ...q, folio }))}
            searching={state.search === "loading"}
            searched={state.search === "done"}
            matches={state.matches}
            preparing={state.preparing}
            preparedCaseId={preparedCaseId}
            portada={portada}
            onCancelPrepare={cancelPrepare}
            onSearch={(n, f) => void onSearch(n, f)}
            onPrepare={(c) => void prepare(c, { autoOpen: true })}
            onReprocess={(c) => setConfirmReprocess(c)}
          >
            {state.error && !stale ? <ErrorNotice error={state.error} /> : null}
          </SearchPanel>
        </div>
        <div role="status" className="anuncio">{state.notice ?? ""}</div>
        {packet ? (
          <div className={state.preparing ? "rejilla ocupada" : "rejilla"} aria-busy={state.preparing} inert={state.preparing}>
            <div className="col-hoja" inert={overlayOpen}>
              <HojaViva
                packet={packet}
                activeKey={activeKey}
                flashKey={flashKey}
                onSelect={(key) => openField(key)}
                onGoTo={goTo}
                onGoApprove={goApprove}
                descarga={<ExportButton packet={packet} onExport={onExport} />}
                aviso={
                  stale ? (
                    <ErrorNotice key={staleSeq} error={stale} onReload={reload} busy={state.preparing} focusOnMount />
                  ) : state.aviso ? (
                    <div className="error" role="status"><p>{state.aviso}</p></div>
                  ) : null
                }
              >
                <ApprovalBar key={packet.revisionId} packet={packet} onApprove={onApprove} />
              </HojaViva>
            </div>
            <RayosX
              packet={packet}
              field={activeField}
              overlay={isMobile}
              quiet={quietRef.current}
              onClose={closeField}
              onReview={onReview}
              onReprocess={reprocessCurrent}
            />
          </div>
        ) : null}
      </main>
      <ReprocessDialog
        open={confirmReprocess !== null}
        onCancel={() => setConfirmReprocess(null)}
        onConfirm={() => {
          const c = confirmReprocess;
          setConfirmReprocess(null);
          if (c) void prepare(c, { force: true, autoOpen: true });
        }}
      />
    </>
  );
}
