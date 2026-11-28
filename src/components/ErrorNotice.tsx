import type { DisplayError } from "./state";

export function errorText(e: DisplayError): string {
  if (e.code === "STALE_REVISION") return "Otra persona o pestaña cambió este expediente. Carga la versión vigente antes de continuar.";
  if (e.code === "NOT_APPROVED") return "La revisión vigente no está aprobada; no se puede descargar.";
  return e.message;
}

export function ErrorNotice({ error, onReload, busy }: { error: DisplayError; onReload?: () => void; busy?: boolean }) {
  return (
    <div className="error" role="alert">
      <p>{errorText(error)}</p>
      {error.code === "STALE_REVISION" && onReload ? (
        <button type="button" className="secundario" onClick={onReload} disabled={busy}>
          Cargar versión vigente
        </button>
      ) : null}
    </div>
  );
}
