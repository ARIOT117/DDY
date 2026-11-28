"use client";
import { useEffect, useRef } from "react";
import type { DisplayError } from "./state";

export function errorText(e: DisplayError): string {
  if (e.code === "STALE_REVISION") return "Otra persona o pestaña cambió este expediente. Carga la versión vigente antes de continuar.";
  if (e.code === "NOT_APPROVED") return "La revisión vigente no está aprobada; no se puede descargar.";
  return e.message;
}

type Props = { error: DisplayError; onReload?: () => void; busy?: boolean; focusOnMount?: boolean };

export function ErrorNotice({ error, onReload, busy, focusOnMount }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!focusOnMount || !el) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
    el.focus({ preventScroll: true });
  }, [focusOnMount]);
  return (
    <div className="error" role="alert" tabIndex={-1} ref={ref}>
      <p>{errorText(error)}</p>
      {error.code === "STALE_REVISION" && onReload ? (
        <button type="button" className="secundario" onClick={onReload} disabled={busy}>
          Cargar versión vigente
        </button>
      ) : null}
    </div>
  );
}
