import { Header } from "@/components/Header";

export default function NotFound() {
  return (
    <>
      <div className="cabecera-env">
        <Header mock={false} />
      </div>
      <main className="principal no-existe">
        <h1>No existe esta página</h1>
        <p className="fino">La dirección que abriste no corresponde a ninguna pantalla de TRAZA.</p>
        <p>
          <a className="enlace" href="/buscar">Volver a buscar expediente</a>
        </p>
      </main>
    </>
  );
}
