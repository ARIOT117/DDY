"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { CaseSummary } from "@/types/contracts";
import { formatElapsed, validateSearch } from "./logic";
import { PortadaMedio } from "./PortadaMedio";

type Props = {
  name: string;
  folio: string;
  onName: (v: string) => void;
  onFolio: (v: string) => void;
  searching: boolean;
  searched: boolean;
  matches: CaseSummary[];
  preparing: boolean;
  preparedCaseId: string | null;
  /** true = portada (búsqueda a pantalla); false = barra compacta de la vista de trabajo. */
  portada: boolean;
  onCancelPrepare: () => void;
  onSearch: (name: string, folio: string) => void;
  onPrepare: (c: CaseSummary) => void;
  onReprocess: (c: CaseSummary) => void;
  children?: ReactNode;
};

/** Contador real de segundos; solo existe mientras se prepara. */
function Preparando({ onCancel }: { onCancel: () => void }) {
  const [s, setS] = useState(0);
  useEffect(() => {
    const t0 = Date.now();
    const id = setInterval(() => setS(Math.floor((Date.now() - t0) / 1000)), 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <div className="progreso" role="status">
      <p>Preparando el expediente… La SI local puede tardar decenas de segundos.</p>
      <p className="mono" aria-live="off">Tiempo transcurrido: {formatElapsed(s)}</p>
      <span className="actividad" aria-hidden="true" />
      <button type="button" className="terciario" onClick={onCancel}>Cancelar espera</button>
    </div>
  );
}

export function SearchPanel({ name, folio, onName, onFolio, searching, searched, matches, preparing, preparedCaseId, portada, onCancelPrepare, onSearch, onPrepare, onReprocess, children }: Props) {
  const hasMatch = matches.length > 0;

  const [errors, setErrors] = useState<{ name?: string; folio?: string }>({});
  const [last, setLast] = useState<{ n: string; f: string } | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const folioRef = useRef<HTMLInputElement>(null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const v = validateSearch(name, folio);
    if (v.name || v.folio) {
      setErrors(v);
      (v.name ? nameRef : folioRef).current?.focus();
      return;
    }
    setErrors({});
    setLast({ n: name.trim(), f: folio.trim() });
    onSearch(name.trim(), folio.trim());
  }

  const form = (
    <form className="busqueda-form" onSubmit={submit} noValidate>
      <div className="f-nombre">
        <label>
          Nombre
          <input
            ref={nameRef}
            name="nombre"
            value={name}
            onChange={(e) => { onName(e.target.value); setErrors((x) => ({ ...x, name: undefined })); }}
            required
            maxLength={120}
            autoComplete="off"
            aria-invalid={!!errors.name}
            aria-describedby={errors.name ? "busq-error-nombre" : undefined}
          />
        </label>
        {errors.name ? <p className="campo-error" id="busq-error-nombre">{errors.name}</p> : null}
      </div>
      <div className="f-folio">
        <label>
          Folio
          <input
            ref={folioRef}
            name="folio"
            value={folio}
            onChange={(e) => { onFolio(e.target.value); setErrors((x) => ({ ...x, folio: undefined })); }}
            required
            maxLength={32}
            autoComplete="off"
            aria-invalid={!!errors.folio}
            aria-describedby={errors.folio ? "busq-error-folio" : undefined}
          />
        </label>
        {errors.folio ? <p className="campo-error" id="busq-error-folio">{errors.folio}</p> : null}
      </div>
      <button type="submit" className={hasMatch || !portada ? "secundario" : "primario"} disabled={searching} aria-busy={searching}>
        {searching ? "Buscando…" : "Buscar"}
      </button>
    </form>
  );

  const editedSince = last !== null && (last.n !== name.trim() || last.f !== folio.trim());
  const empty = searched && !hasMatch && !editedSince ? <p className="vacio" role="status">No hay un expediente con ese nombre y folio.</p> : null;

  const results = matches.map((c) => {
    const isPrepared = preparedCaseId === c.caseId;
    // En la vista de trabajo el nombre y el folio ya están en la ficha: la barra solo ofrece Reprocesar.
    return (
      <div className={portada ? "coincidencia hallazgo" : "coincidencia"} key={c.caseId}>
        {isPrepared && !portada ? null : (
          <p className="hallazgo-datos">
            <strong className="hallazgo-nombre">{c.personName}</strong>
            <span className="mono hallazgo-folio">{c.folio}</span>
            {portada ? <span className="hallazgo-plantilla">{c.templateName}</span> : null}
          </p>
        )}
        <div className="acciones">
          {isPrepared ? (
            <button type="button" className="terciario" onClick={() => onReprocess(c)} disabled={preparing} aria-busy={preparing}>
              Reprocesar<span className="sr-only"> el expediente de {c.personName}</span>
            </button>
          ) : (
            <button type="button" className="primario" onClick={() => onPrepare(c)} disabled={preparing} aria-busy={preparing}>
              {preparing ? "Preparando…" : "Preparar documento"}
            </button>
          )}
        </div>
      </div>
    );
  });

  const progress = preparing ? <Preparando onCancel={onCancelPrepare} /> : null;

  if (!portada) {
    return (
      <section className="busqueda" aria-label="Buscar expediente">
        {form}
        {empty}
        {results}
        {progress}
        {children}
      </section>
    );
  }

  return (
    <div className="portada">
      <section className="consulta" aria-label="Buscar expediente">
        <div className="consulta-titulo">
          <h1>Buscar <i>expediente.</i></h1>
          <p className="consulta-ayuda">Escribe el nombre del titular y el folio.</p>
        </div>
        {form}
        {empty}
        {results}
        {progress}
        {children}
        <p className="consulta-pie">Datos sintéticos de demostración · fuentes simuladas</p>
      </section>
      <PortadaMedio />
    </div>
  );
}
