"use client";
import { useState } from "react";
import type { CaseSummary } from "@/types/contracts";

type Props = {
  searching: boolean;
  searched: boolean;
  matches: CaseSummary[];
  preparing: boolean;
  preparedCaseId: string | null;
  onSearch: (name: string, folio: string) => void;
  onPrepare: (c: CaseSummary) => void;
  onReprocess: (c: CaseSummary) => void;
};

export function SearchPanel({ searching, searched, matches, preparing, preparedCaseId, onSearch, onPrepare, onReprocess }: Props) {
  const [name, setName] = useState("");
  const [folio, setFolio] = useState("");
  return (
    <section className={preparedCaseId ? "busqueda" : "busqueda consulta"} aria-label="Buscar expediente">
      {!preparedCaseId && (
        <div className="consulta-titulo">
          <h1>Buscar <i>expediente.</i></h1>
          <p>Introduce el nombre del titular y el folio para consultar sus documentos.</p>
        </div>
      )}
      <form
        className="busqueda-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (name.trim() && folio.trim()) onSearch(name.trim(), folio.trim());
        }}
      >
        <label>
          Nombre
          <input name="nombre" value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} autoComplete="off" />
        </label>
        <label>
          Folio
          <input name="folio" value={folio} onChange={(e) => setFolio(e.target.value)} required maxLength={32} autoComplete="off" />
        </label>
        <button type="submit" className="primario" disabled={searching}>
          {searching ? "Buscando…" : "Buscar"}
        </button>
      </form>
      {searched && matches.length === 0 ? <p className="vacio" role="status">No hay un expediente con ese nombre y folio.</p> : null}
      {matches.map((c) => (
        <div className="coincidencia" key={c.caseId}>
          <p>
            <strong>{c.personName}</strong> · <span className="mono">{c.folio}</span> · {c.templateName}
          </p>
          <div className="acciones">
            {preparedCaseId === c.caseId ? (
              <button type="button" className="secundario" onClick={() => onReprocess(c)} disabled={preparing} aria-busy={preparing}>
                Reprocesar
              </button>
            ) : (
              <button type="button" className="primario" onClick={() => onPrepare(c)} disabled={preparing} aria-busy={preparing}>
                Preparar documento
              </button>
            )}
          </div>
          {preparing ? <p className="progreso" role="status">Preparando el expediente… La lectura de fuentes puede tomar un momento.</p> : null}
        </div>
      ))}
    </section>
  );
}
