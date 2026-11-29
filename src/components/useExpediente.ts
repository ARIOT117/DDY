"use client";
import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import type { CasePacket, CaseSummary, ReviewBody } from "@/types/contracts";
import {
  ApiClientError,
  approveCase,
  downloadBlob,
  exportCase,
  isAbortError,
  messageFor,
  prepareCase,
  reviewField,
  searchCases,
} from "@/lib/apiClient";
import { initialState, reducer } from "./state";
import { blockerTargets, discardAction, homeUrl, readCaseUrl, sameFolio, type MutationResult } from "./logic";
import { MOBILE_QUERY } from "./media";

export const isLiso = () => new URLSearchParams(window.location.search).get("fondo") === "liso";
const toError = (e: unknown) => (e instanceof ApiClientError ? e : new ApiClientError("INTERNAL", 0, messageFor(e)));

type OpenOpts = { keepScroll: true; quiet?: boolean };
type Opts = {
  /** Ruta sin expediente a la que se vuelve al limpiar la URL: «/» o «/buscar». */
  base: string;
  /** Abrir Rayos X sin acción del usuario (arranque desde URL, primer bloqueo). */
  onOpen: (key: string, o: OpenOpts) => void;
  /** La revisión quedó obsoleta: el aviso con foco vive en la hoja. */
  onStale: () => void;
  /** La hoja se recarga sola con un campo abierto: el foco debe volver a ese campo. */
  onReloadOpen: (key: string) => void;
  /** Dónde debe quedar el foco cuando la hoja termine de pintarse: Pendientes o el botón de descarga. */
  onFocus: (target: "pend" | "export") => void;
};
type PrepareOpts = { force?: boolean; autoOpen?: boolean; focus?: boolean };

/**
 * Orquestación del expediente: búsqueda, preparación, arranque desde URL y mutaciones.
 * Un solo contador de generación y un solo AbortController: cada operación nueva invalida y aborta la anterior.
 */
export function useExpediente(opts: Opts) {
  const [state, dispatch] = useReducer(reducer, initialState);
  const [query, setQuery] = useState({ name: "", folio: "" });
  const [flashKey, setFlashKey] = useState<string | null>(null);
  const [staleSeq, setStaleSeq] = useState(0);
  const gen = useRef(0);
  const ctrl = useRef<AbortController | null>(null);
  const bootRef = useRef(false);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stateRef = useRef(state);
  const optsRef = useRef(opts);
  useEffect(() => {
    stateRef.current = state;
    optsRef.current = opts;
  });
  const clearUrl = () => window.history.replaceState(null, "", homeUrl(isLiso(), optsRef.current.base));

  // Al desmontar: temporizador y petición en vuelo. (bootRef se reinicia para el doble montaje de desarrollo.)
  useEffect(() => () => {
    if (flashTimer.current) clearTimeout(flashTimer.current);
    ctrl.current?.abort();
    bootRef.current = false;
  }, []);

  const begin = () => {
    ctrl.current?.abort();
    ctrl.current = new AbortController();
    return { g: ++gen.current, signal: ctrl.current.signal };
  };

  // Devuelve las coincidencias (null si se descartó / falló). `exact`: en el arranque solo vale el folio de la URL.
  const onSearch = useCallback(async (name: string, folio: string, o?: { keepUrl?: boolean; exact?: boolean }): Promise<CaseSummary[] | null> => {
    const { g, signal } = begin();
    // La URL solo se limpia si no queda expediente en pantalla (si la hoja se descarta, lo hace el efecto de la página).
    if (!o?.keepUrl && !stateRef.current.packet) clearUrl();
    dispatch({ type: "search_start" });
    try {
      const res = await searchCases(name, folio, { signal });
      if (g !== gen.current) return null;
      const cases = o?.exact && !res.cases.some((c) => sameFolio(c.folio, folio)) ? [] : res.cases;
      dispatch({ type: "search_ok", cases });
      if (cases.length === 0) clearUrl();
      return cases;
    } catch (e) {
      if (g !== gen.current || isAbortError(e)) return null;
      const err = toError(e);
      if (err.code === "NOT_FOUND" || err.code === "IDENTITY_MISMATCH") {
        dispatch({ type: "search_ok", cases: [] });
        clearUrl();
        return [];
      }
      dispatch({ type: "search_fail", error: err });
      return null;
    }
  }, []);

  // Preparación (cancelable: solo se deja de esperar, la SI puede seguir en el servidor)
  const prepare = useCallback(async (c: Pick<CaseSummary, "caseId" | "personName" | "folio">, o?: PrepareOpts): Promise<CasePacket | null> => {
    if (stateRef.current.preparing) return null;
    const { g, signal } = begin();
    dispatch({ type: "prepare_start", caseId: c.caseId });
    try {
      const body = { personName: c.personName, folio: c.folio };
      const p = await prepareCase(c.caseId, o?.force ? { ...body, force: true } : body, { signal });
      if (g !== gen.current) return null;
      const fromPortada = stateRef.current.packet === null;
      dispatch({ type: "prepare_ok", packet: p });
      if (fromPortada) window.scrollTo({ top: 0, behavior: "instant" });
      if (o?.focus) optsRef.current.onFocus("pend");
      // En escritorio el Rayos X ya muestra el primer bloqueo, sin mover el foco.
      if (o?.autoOpen && !window.matchMedia(MOBILE_QUERY).matches) {
        const first = blockerTargets(p).find((b) => b.fieldKey);
        if (first?.fieldKey) optsRef.current.onOpen(first.fieldKey, { keepScroll: true, quiet: true });
      }
      return p;
    } catch (e) {
      if (g !== gen.current || isAbortError(e)) return null;
      const err = toError(e);
      if (err.code === "NOT_FOUND") clearUrl();
      dispatch({ type: "prepare_fail", error: err });
      return null;
    }
  }, []);

  const cancelPrepare = useCallback(() => {
    ctrl.current?.abort();
    ++gen.current;
    dispatch({ type: "prepare_cancel", notice: "Se dejó de esperar. El servidor puede seguir trabajando; el resultado no se aplicará aquí." });
  }, []);

  const reload = useCallback(() => {
    const p = stateRef.current.packet;
    if (p) void prepare(p, { focus: true });
  }, [prepare]);

  // Abre lo que dice la URL (?nombre=…&folio=…#campo=…): al recargar y al volver atrás/adelante. Sin force.
  const openFromUrl = useCallback(async () => {
    const u = readCaseUrl(window.location.search, window.location.hash);
    const cur = stateRef.current;
    if (!u.name || !u.folio) {
      // Atrás hasta la URL sin expediente: se quita la hoja y se limpia la búsqueda (no cuenta como búsqueda del usuario).
      if (cur.packet) {
        setQuery({ name: "", folio: "" });
        dispatch({ type: "home" });
      }
      return;
    }
    const { name, folio, fieldKey } = u;
    if (cur.packet && sameFolio(cur.packet.folio, folio)) {
      if (fieldKey && cur.packet.fields.some((f) => f.fieldKey === fieldKey)) optsRef.current.onOpen(fieldKey, { keepScroll: true });
      else if (cur.activeKey) dispatch({ type: "close" });
      return;
    }
    setQuery({ name, folio });
    const c = (await onSearch(name, folio, { keepUrl: true, exact: true }))?.find((x) => sameFolio(x.folio, folio));
    if (!c) return;
    const p = await prepare(c, { autoOpen: !fieldKey, focus: !fieldKey });
    if (p && fieldKey && p.fields.some((f) => f.fieldKey === fieldKey)) optsRef.current.onOpen(fieldKey, { keepScroll: true });
  }, [onSearch, prepare]);

  useEffect(() => {
    if (bootRef.current) return;
    bootRef.current = true;
    void openFromUrl();
  }, [openFromUrl]);

  useEffect(() => {
    const h = () => void openFromUrl();
    window.addEventListener("popstate", h);
    return () => window.removeEventListener("popstate", h);
  }, [openFromUrl]);

  const open = useCallback((key: string, o?: { quiet?: boolean }) => dispatch({ type: "open", key, quiet: o?.quiet }), []);
  const close = useCallback(() => dispatch({ type: "close" }), []);

  // --- Mutaciones: resultado discriminado para que el componente lo muestre junto al control ---
  const guard = (err: ApiClientError): MutationResult => {
    if (err.code === "NOT_FOUND") {
      clearUrl();
      dispatch({ type: "prepare_fail", error: err });
    }
    if (err.code === "STALE_REVISION") {
      optsRef.current.onStale();
      dispatch({ type: "stale" });
      setStaleSeq((n) => n + 1);
    }
    return { kind: "error", error: err };
  };

  // La hoja cambió mientras se enviaba: no es un éxito. Solo se recarga si sigue el mismo expediente y nada más está en curso.
  const discarded = (started: CasePacket, verb: string): MutationResult => {
    const st = stateRef.current;
    const action = discardAction(st.packet, started, st.preparing || st.search === "loading");
    const lead = `La hoja cambió mientras se ${verb}.`;
    if (action === "reload" && st.packet) {
      if (st.activeKey) optsRef.current.onReloadOpen(st.activeKey);
      void prepare(st.packet).then((p) => {
        if (p) dispatch({ type: "discard", aviso: `${lead} Se cargó la versión vigente; revisa el campo y vuelve a decidir.` });
      });
    } else if (action === "notice") {
      dispatch({ type: "discard", aviso: `${lead} No pudimos confirmar si tu decisión se guardó. Revisa el campo antes de volver a decidir.` });
    }
    return { kind: "discarded" };
  };

  const mutate = async (verb: string, run: (cur: CasePacket) => Promise<CasePacket>, ok: (p: CasePacket) => void): Promise<MutationResult> => {
    const cur = stateRef.current.packet;
    if (!cur) return { kind: "discarded" };
    const g = gen.current;
    try {
      const p = await run(cur);
      if (g !== gen.current) return discarded(cur, verb);
      ok(p);
      return { kind: "ok" };
    } catch (e) {
      if (g !== gen.current) return discarded(cur, verb);
      return guard(toError(e));
    }
  };

  const onReview = (body: ReviewBody) =>
    mutate("guardaba", (cur) => reviewField(cur.caseId, body), (p) => {
      const f = p.fields.find((x) => x.fieldKey === body.fieldKey);
      dispatch({ type: "packet", packet: p, notice: `Guardado: ${f?.selectedValue ?? "—"} · ${body.reviewer} · ${body.reason}` });
      setFlashKey(body.fieldKey);
      if (flashTimer.current) clearTimeout(flashTimer.current);
      flashTimer.current = setTimeout(() => setFlashKey(null), 900);
    });

  const onApprove = (reviewer: string) =>
    mutate("aprobaba", (cur) => approveCase(cur.caseId, { revisionId: cur.revisionId, reviewer }), (p) =>
      {
        dispatch({ type: "packet", packet: p, notice: `Aprobada por ${reviewer}.` });
        optsRef.current.onFocus("export");
      },
    );

  const onExport = async (): Promise<ApiClientError | null> => {
    const cur = stateRef.current.packet;
    if (!cur || cur.status !== "approved") return null;
    const g = gen.current;
    // Solo se descarga (o se avisa) si en pantalla sigue el mismo expediente, la misma revisión y aprobada.
    const sigue = () => {
      const now = stateRef.current.packet;
      return g === gen.current && now !== null && now.caseId === cur.caseId && now.revisionId === cur.revisionId && now.status === "approved";
    };
    try {
      const { blob, filename } = await exportCase(cur.caseId, cur.revisionId);
      if (sigue()) downloadBlob(blob, filename);
      else if (stateRef.current.packet?.caseId === cur.caseId) {
        dispatch({ type: "discard", aviso: "La hoja cambió mientras se descargaba. No se descargó el archivo; revisa la hoja y vuelve a descargar cuando esté aprobada." });
      }
      return null;
    } catch (e) {
      if (!sigue()) return null;
      const r = guard(toError(e));
      return r.kind === "error" ? r.error : null;
    }
  };

  return { state, open, close, query, setQuery, flashKey, staleSeq, onSearch, prepare, cancelPrepare, reload, openFromUrl, onReview, onApprove, onExport };
}
