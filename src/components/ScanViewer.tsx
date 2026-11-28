"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { BBox } from "@/types/contracts";
import { scaleBBox, visorZoom } from "./logic";
import { MOBILE_QUERY, useIsMobile } from "./media";

export function ScanViewer({ src, bbox, quote, locator, onClose }: { src: string; bbox?: BBox; quote?: string; locator?: string; onClose: () => void }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const marco = useRef<HTMLDivElement>(null);
  const lienzo = useRef<HTMLDivElement>(null);
  const centrado = useRef(false);
  // Móvil: el zoom se ajusta una vez para que el recuadro quepa entero; hasta entonces no se centra.
  const zoomPendiente = useRef(false);
  const movil = useIsMobile();
  const [zoom, setZoom] = useState(2);
  const zoomRef = useRef(2);
  const [dims, setDims] = useState<{ nw: number; nh: number; rw: number; rh: number } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const d = dlg.current;
    if (d && !d.open) d.showModal();
  }, []);

  const measure = useCallback(() => {
    const el = img.current;
    if (!el || el.naturalWidth <= 0) return;
    setDims({ nw: el.naturalWidth, nh: el.naturalHeight, rw: el.clientWidth, rh: el.clientHeight });
    const w = lienzo.current?.clientWidth ?? 0;
    if (bbox && w > 0 && window.matchMedia(MOBILE_QUERY).matches) {
      const z = visorZoom(w, bbox.w, el.naturalWidth);
      zoomPendiente.current = Math.abs(z - zoomRef.current) > 0.005;
      if (zoomPendiente.current) {
        zoomRef.current = z;
        setZoom(z);
      }
    }
  }, [bbox]);

  useEffect(() => {
    const el = img.current;
    if (el?.complete && el.naturalWidth > 0) measure();
    window.addEventListener("resize", measure);
    const ro = typeof ResizeObserver !== "undefined" && el ? new ResizeObserver(measure) : null;
    if (ro && el) ro.observe(el);
    return () => {
      window.removeEventListener("resize", measure);
      ro?.disconnect();
    };
  }, [measure, failed]);

  // El recuadro rodea la línea con 5 px de margen: no la tapa.
  const box = bbox && dims ? scaleBBox(bbox, dims.nw, dims.nh, dims.rw, dims.rh, 5) : null;

  // En móvil la imagen va al 200 %: se centra el recuadro al abrir.
  useEffect(() => {
    if (!box || centrado.current || zoomPendiente.current) return;
    centrado.current = true;
    if (window.matchMedia(MOBILE_QUERY).matches) marco.current?.scrollIntoView({ block: "center", inline: "center" });
  }, [box]);

  return (
    <dialog ref={dlg} className="visor" aria-labelledby="visor-titulo" onClose={onClose}>
      <div className="visor-top">
        <h2 id="visor-titulo">Escritura escaneada</h2>
        <button type="button" className="cerrar" onClick={() => (dlg.current?.open ? dlg.current.close() : onClose())}>Cerrar ×</button>
      </div>
      {failed ? (
        <p role="alert">No se pudo cargar la imagen de la escritura.</p>
      ) : (
        <div
          ref={lienzo}
          className="visor-lienzo"
          {...(movil ? { tabIndex: 0, role: "group", "aria-label": "Imagen ampliada, desplazable" } : {})}
        >
          <div className="visor-hoja" style={{ ["--zoom" as string]: zoom }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img ref={img} src={src} alt={box ? "Escritura ficticia escaneada; el recuadro marca la línea citada" : "Escritura ficticia escaneada"} onLoad={measure} onError={() => setFailed(true)} />
            {box ? <div ref={marco} className="visor-recuadro" style={{ left: box.left, top: box.top, width: box.width, height: box.height }} /> : null}
          </div>
        </div>
      )}
      {quote || locator ? (
        <div className="visor-cita">
          {quote ? <blockquote>{quote}</blockquote> : null}
          {locator ? (
            <details className="ubicacion">
              <summary>Ubicación exacta</summary>
              <p className="localizador mono">{locator}</p>
            </details>
          ) : null}
        </div>
      ) : null}
      <p className="fino">
        <a href={src} target="_blank" rel="noopener noreferrer">Abrir la imagen en una pestaña nueva ↗</a>
      </p>
    </dialog>
  );
}
