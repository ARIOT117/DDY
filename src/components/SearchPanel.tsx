"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { CaseSummary } from "@/types/contracts";
import { caseUrl, formatElapsed, validateSearch, type Reciente } from "./logic";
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
  /** Caso que se está preparando: solo su botón dice «Preparando…». */
  preparingCaseId: string | null;
  preparedCaseId: string | null;
  recientes: Reciente[];
  onRecent: (r: Reciente) => void;
  /** Texto del mensaje «no hay expediente» (o null si no se muestra): la región viva de la página lo anuncia. */
  onVacio: (text: string | null) => void;
  /** true = portada (búsqueda a pantalla); false = barra compacta de la vista de trabajo. */
  portada: boolean;
  onCancelPrepare: () => void;
  onSearch: (name: string, folio: string) => void;
  onPrepare: (c: CaseSummary) => void;
  onReprocess: (c: CaseSummary) => void;
  children?: ReactNode;
};

const VACIO = "No hay un expediente con ese nombre y folio. Revisa el folio (formato EXP-AAAA-NNN) y el nombre completo.";

/** Contador real de segundos; solo existe mientras se prepara. */
function Preparando({ onCancel }: { onCancel: () => void }) {
  const [s, setS] = useState(0);
  useEffect(() => {
    const t0 = Date.now();
    const id = setInterval(() => setS(Math.floor((Date.now() - t0) / 1000)), 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <div className="progreso">
      <p>Preparando el expediente… Puede tardar decenas de segundos.</p>
      <p className="mono" aria-live="off">Tiempo transcurrido: {formatElapsed(s)}</p>
      <span className="actividad" aria-hidden="true" />
      <button type="button" className="terciario" onClick={onCancel}>Cancelar espera</button>
    </div>
  );
}

export function SearchPanel({ name, folio, onName, onFolio, searching, searched, matches, preparing, preparingCaseId, preparedCaseId, recientes, onRecent, onVacio, portada, onCancelPrepare, onSearch, onPrepare, onReprocess, children }: Props) {
  const hasMatch = matches.length > 0;

  const [errors, setErrors] = useState<{ name?: string; folio?: string }>({});
  const [last, setLast] = useState<{ n: string; f: string } | null>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const folioRef = useRef<HTMLInputElement>(null);

  // `last` también recoge la búsqueda del arranque desde la URL: así el mensaje se oculta al editar.
  useEffect(() => {
    if (searching) setLast({ n: name.trim(), f: folio.trim() });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searching]);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const v = validateSearch(name, folio);
    if (v.name || v.folio) {
      setErrors(v);
      (v.name ? nameRef : folioRef).current?.focus();
      return;
    }
    setErrors({});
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
  const vacioText = searched && !hasMatch && !editedSince ? VACIO : null;
  useEffect(() => onVacio(vacioText), [vacioText, onVacio]);
  const empty = vacioText ? <p className="vacio">{vacioText}</p> : null;
  const reciente = recientes.length > 0 ? (
    <nav className="recientes" aria-label="Recientes">
      <span className="meta">Recientes</span>
      <ul>
        {recientes.map((r) => (
          <li key={r.folio}>
            <a
              href={caseUrl(r.personName, r.folio)}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                e.preventDefault();
                onRecent(r);
              }}
            >
              {r.personName} <span className="mono">{r.folio}</span>
            </a>
          </li>
        ))}
      </ul>
    </nav>
  ) : null;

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
              {preparing && preparingCaseId === c.caseId ? "Preparando…" : "Preparar documento"}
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
        {reciente}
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
        {reciente}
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
