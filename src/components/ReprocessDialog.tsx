"use client";
import { useEffect, useRef } from "react";

export function ReprocessDialog({ open, onCancel, onConfirm }: { open: boolean; onCancel: () => void; onConfirm: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} aria-labelledby="reproc-titulo" onClose={onCancel}>
      <h2 id="reproc-titulo">¿Reprocesar el expediente?</h2>
      <p>Reprocesar vuelve a leer las fuentes y BORRA las decisiones del revisor y la aprobación de este expediente.</p>
      <div className="acciones">
        <button type="button" className="secundario" onClick={onCancel}>Cancelar</button>
        <button type="button" className="primario" onClick={onConfirm}>Sí, reprocesar</button>
      </div>
    </dialog>
  );
}
