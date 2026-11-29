"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CaseSummary } from "@/types/contracts";
import { USE_MOCK } from "@/lib/apiClient";
import { Header } from "@/components/Header";
import { Inicio } from "@/components/inicio/Inicio";
import { Pie } from "@/components/inicio/Pie";
import { DEMO } from "@/components/inicio/demo";
import { vistaDe } from "@/components/inicio/logic";
import { SearchPanel } from "@/components/SearchPanel";
import { HojaViva } from "@/components/HojaViva";
import { RayosX } from "@/components/RayosX";
import { ApprovalBar } from "@/components/ApprovalBar";
import { ExportButton } from "@/components/ExportButton";
import { ErrorNotice } from "@/components/ErrorNotice";
import { ReprocessDialog } from "@/components/ReprocessDialog";
import { isLiso, useExpediente } from "@/components/useExpediente";
import { MOBILE_QUERY, prefersReduced, useIsMobile } from "@/components/media";
import { adjacentFieldKey, caseUrl, homeUrl, readCaseUrl, sameFolio, type Reciente } from "@/components/logic";
import { readRecientes, saveReciente } from "@/components/recientes";

/**
 * La aplicación. `modo="inicio"` (`/`): sin expediente ni caso en la URL muestra el Inicio del sitio.
 * `modo="buscar"` (`/buscar`): el buscador. `conCaso`: el servidor vio ?nombre&folio, así que el primer pintado es el de carga y no el Inicio.
 */
export function App({ modo, conCaso = false }: { modo: "inicio" | "buscar"; conCaso?: boolean }) {
  const [confirmReprocess, setConfirmReprocess] = useState<CaseSummary | null>(null);
  const [liso, setLiso] = useState(false);
  const [recientes, setRecientes] = useState<Reciente[]>([]);
  const [vacio, setVacio] = useState<string | null>(null);
  const isMobile = useIsMobile();
  const scrollRef = useRef<number | null>(null);
  const returnFocus = useRef<{ key: string; y: number | null } | null>(null);
  const focusTarget = useRef<"pend" | "export" | null>(null);
  const urlCase = useRef<string | null>(null);
  const [casoEnUrl, setCasoEnUrl] = useState(conCaso);
  const base = modo === "buscar" ? "/buscar" : "/";

  const { state, open, close, query, setQuery, flashKey, staleSeq, onSearch, prepare, cancelPrepare, reload, openFromUrl, onReview, onApprove, onExport } = useExpediente({
    base,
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
    onFocus: (t) => {
      focusTarget.current = t;
    },
  });

  const { packet, activeKey } = state;
  const activeField = packet?.fields.find((f) => f.fieldKey === activeKey) ?? null;
  const overlayOpen = isMobile && activeField !== null;
  const portada = packet === null && !state.opened;
  const home = homeUrl(liso, base);
  const verInicio = modo === "inicio" && !casoEnUrl && !packet && !state.preparing && state.search === "idle" && state.matches.length === 0 && !state.error;
  const caseId = packet?.caseId ?? null;
  const folio = packet?.folio ?? null;
  const revisionId = packet?.revisionId ?? null;

  useEffect(() => {
    setLiso(isLiso());
    setRecientes(readRecientes());
    // Atrás/Adelante: ¿la URL vuelve a llevar un expediente? Si no, vuelve el Inicio.
    const h = () => setCasoEnUrl(vistaDe(window.location.pathname, window.location.search) === "app");
    window.addEventListener("popstate", h);
    return () => window.removeEventListener("popstate", h);
  }, []);

  // El Inicio abre el expediente de ejemplo sin recargar: misma ruta que un enlace pegado (openFromUrl, sin force).
  const abrirDemo = useCallback(() => {
    window.history.pushState(null, "", caseUrl(DEMO.personName, DEMO.folio, DEMO.abreCampo));
    void openFromUrl();
  }, [openFromUrl]);

  // «Recientes»: cada expediente abierto pasa al frente de la lista.
  useEffect(() => {
    if (packet) setRecientes(saveReciente({ personName: packet.personName, folio: packet.folio }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [caseId]);

  // Rayos X: abrir/cerrar con retorno de foco y de posición
  const openField = useCallback((key: string, o?: { keepScroll?: boolean; quiet?: boolean }) => {
    if (activeKey === null) scrollRef.current = o?.keepScroll ? null : window.scrollY;
    open(key, { quiet: o?.quiet === true });
  }, [activeKey, open]);

  const closeField = useCallback(() => {
    if (!activeKey) return;
    returnFocus.current = { key: activeKey, y: scrollRef.current };
    scrollRef.current = null;
    close();
  }, [activeKey, close]);

  // El foco vuelve al campo cuando el panel ya se cerró (y el resto dejó de estar inert).
  useEffect(() => {
    if (activeKey !== null || state.preparing) return;
    const r = returnFocus.current;
    if (!r) return;
    returnFocus.current = null;
    document.getElementById(`campo-${r.key}`)?.focus({ preventScroll: true });
    if (r.y !== null) {
      const y = r.y;
      requestAnimationFrame(() => window.scrollTo({ top: y, behavior: "instant" }));
    }
  }, [activeKey, state.preparing]);

  // Otra revisión: lo que se guardó del campo anterior ya no vale (con un campo abierto se conserva).
  useEffect(() => {
    if (activeKey === null) {
      scrollRef.current = null;
      returnFocus.current = null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revisionId]);

  const focusPend = useCallback(() => {
    const el = document.getElementById("pend-titulo");
    if (!el) return;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: "nearest", behavior: prefersReduced() ? "auto" : "smooth" });
  }, []);

  // Tras recargar, reprocesar o aprobar: el foco no se pierde en <body>.
  useEffect(() => {
    const t = focusTarget.current;
    if (!t || state.preparing || !packet) return;
    focusTarget.current = null;
    const boton = t === "export" ? document.querySelector<HTMLElement>(".descarga button") : null;
    if (!boton) return focusPend();
    boton.focus({ preventScroll: true });
    boton.scrollIntoView({ block: "center", behavior: prefersReduced() ? "auto" : "smooth" });
  }, [state.preparing, packet, focusPend]);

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

  // Historial: cambiar de expediente añade una entrada (Atrás vuelve al anterior); cambiar de campo la reemplaza.
  const url = caseId && folio && packet ? caseUrl(packet.personName, packet.folio, activeKey, liso) : home;
  useEffect(() => {
    if (!caseId || !folio) {
      // Si la hoja salió de pantalla (p. ej. una búsqueda desde ella), la URL del expediente anterior no debe sobrevivir.
      if (urlCase.current !== null) window.history.replaceState(null, "", home);
      urlCase.current = null;
      return;
    }
    const cur = window.location.pathname + window.location.search + window.location.hash;
    const loc = readCaseUrl(window.location.search, window.location.hash);
    const cambio = urlCase.current !== caseId;
    if (cambio && !(loc.folio && sameFolio(loc.folio, folio))) window.history.pushState(null, "", url);
    else if (cur !== url) window.history.replaceState(null, "", url);
    urlCase.current = caseId;
  }, [url, caseId, folio, home]);

  // Teclado: Esc cierra Rayos X; «]» y «[» pasan al campo siguiente / anterior (solo desde la hoja, Rayos X o el fondo).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // AltGr llega como ctrl+alt a la vez: solo se descarta meta o exactamente uno de los dos.
      if (e.defaultPrevented || e.metaKey || e.ctrlKey !== e.altKey) return;
      if (document.querySelector("dialog[open]")) return;
      if (e.key === "Escape") {
        if (activeKey) closeField();
        return;
      }
      if (e.key !== "]" && e.key !== "[") return;
      const t = e.target instanceof HTMLElement ? e.target : null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      const enZona = !t || t === document.body || t === document.documentElement || t.closest(".hoja, #panel-rayosx") !== null;
      if (!enZona || t?.closest("#aprobacion")) return;
      if (!packet) return;
      const next = adjacentFieldKey(packet.fields.map((f) => f.fieldKey), activeKey, e.key === "]" ? 1 : -1);
      if (next) {
        e.preventDefault();
        goTo(next);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [activeKey, closeField, goTo, packet]);

  const preparedCaseId = packet?.caseId ?? null;
  const stale = packet !== null && state.staleRevisionId === packet.revisionId;
  const reprocessCurrent = () => {
    if (!packet) return;
    const c = state.matches.find((m) => m.caseId === packet.caseId);
    setConfirmReprocess(c ?? { caseId: packet.caseId, personName: packet.personName, folio: packet.folio, templateName: packet.templateName });
  };

  // Desde la hoja, una sola coincidencia con el folio exacto se prepara directamente (sin force).
  const search = useCallback(async (name: string, folioQ: string) => {
    const cases = await onSearch(name, folioQ);
    if (portada || cases?.length !== 1) return;
    const c = cases[0];
    if (sameFolio(c.folio, folioQ) && c.caseId !== preparedCaseId) void prepare(c, { autoOpen: true });
  }, [onSearch, portada, prepare, preparedCaseId]);

  // Una sola región viva persistente anuncia lo que aparece ya con texto. La aprobación la dice el banner.
  const aprobada = state.notice?.startsWith("Aprobada por") ?? false;
  const anuncio = (aprobada ? null : state.notice) ?? state.aviso ?? (state.preparing ? "Preparando el expediente…" : vacio);
  const anuncioVisible = state.notice !== null && !aprobada;

  if (verInicio) return <Inicio onAbrir={abrirDemo} />;

  return (
    <>
      <div className="cabecera-env" inert={overlayOpen}>
        <Header mock={USE_MOCK} compact={!portada} inicioHref={homeUrl(liso)} buscarHref={homeUrl(liso, "/buscar")} />
      </div>
      <main className={portada ? "principal portada-main" : "principal"}>
        {!portada && !packet ? <h1 className="sr-only">Buscar expediente</h1> : null}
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
            preparingCaseId={state.preparingCaseId}
            preparedCaseId={preparedCaseId}
            portada={portada}
            recientes={packet ? recientes.filter((r) => !sameFolio(r.folio, packet.folio)) : recientes}
            onRecent={(r) => {
              setQuery({ name: r.personName, folio: r.folio });
              void search(r.personName, r.folio);
            }}
            onVacio={setVacio}
            onCancelPrepare={cancelPrepare}
            onSearch={(n, f) => void search(n, f)}
            onPrepare={(c) => void prepare(c, { autoOpen: true })}
            onReprocess={(c) => setConfirmReprocess(c)}
          >
            {state.error && state.error.code !== "STALE_REVISION" ? <ErrorNotice error={state.error} /> : null}
          </SearchPanel>
        </div>
        <div role="status" className={anuncioVisible ? "anuncio" : "anuncio sr-only"}>{anuncio ?? ""}</div>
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
                    <ErrorNotice key={staleSeq} error={{ code: "STALE_REVISION", message: "" }} onReload={reload} busy={state.preparing} focusOnMount />
                  ) : state.aviso ? (
                    <div className="error"><p>{state.aviso}</p></div>
                  ) : null
                }
              >
                <ApprovalBar key={packet.revisionId} packet={packet} onApprove={onApprove} onBlocked={focusPend} />
              </HojaViva>
            </div>
            <RayosX
              packet={packet}
              field={activeField}
              overlay={isMobile}
              quiet={state.quiet}
              onClose={closeField}
              onReview={onReview}
              onReprocess={reprocessCurrent}
            />
          </div>
        ) : null}
      </main>
      <div inert={overlayOpen}><Pie /></div>
      <ReprocessDialog
        open={confirmReprocess !== null}
        onCancel={() => setConfirmReprocess(null)}
        onConfirm={() => {
          const c = confirmReprocess;
          setConfirmReprocess(null);
          if (c) void prepare(c, { force: true, autoOpen: true, focus: true });
        }}
      />
    </>
  );
}
