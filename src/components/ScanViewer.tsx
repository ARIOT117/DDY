"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { BBox } from "@/types/contracts";
import { scaleBBox } from "./logic";

export function ScanViewer({ src, bbox, onClose }: { src: string; bbox?: BBox; onClose: () => void }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const [dims, setDims] = useState<{ nw: number; nh: number; rw: number; rh: number } | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const d = dlg.current;
    if (d && !d.open) d.showModal();
  }, []);

  const measure = useCallback(() => {
    const el = img.current;
    if (el && el.naturalWidth > 0) setDims({ nw: el.naturalWidth, nh: el.naturalHeight, rw: el.clientWidth, rh: el.clientHeight });
  }, []);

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

  const box = bbox && dims ? scaleBBox(bbox, dims.nw, dims.nh, dims.rw, dims.rh) : null;

  return (
    <dialog ref={dlg} className="visor" aria-labelledby="visor-titulo" onClose={onClose}>
      <div className="visor-top">
        <h2 id="visor-titulo">Escritura escaneada</h2>
        <button type="button" className="cerrar" onClick={onClose}>Cerrar ×</button>
      </div>
      {failed ? (
        <p role="alert">No se pudo cargar la imagen de la escritura.</p>
      ) : (
        <div className="visor-lienzo">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img ref={img} src={src} alt="Escritura ficticia escaneada; el recuadro marca la línea citada" onLoad={measure} onError={() => setFailed(true)} />
          {box ? <div className="visor-recuadro" style={{ left: box.left, top: box.top, width: box.width, height: box.height }} /> : null}
        </div>
      )}
      <p className="fino">
        <a href={src} target="_blank" rel="noopener noreferrer">Abrir la imagen en una pestaña nueva ↗</a>
      </p>
    </dialog>
  );
}
