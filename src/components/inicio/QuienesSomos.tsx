import "./creditos.css";
const MOTOR = ["Fuentes sintéticas del expediente", "Lectura de escrituras escaneadas (OCR)", "SI local que propone valores", "Verificador de citas", "Revisión con candado de versión", "Exportación a Word (DOCX)"];
const INTERFAZ = ["Hoja Viva", "Rayos X y visor de escrituras", "Revisión y aprobación", "Recorrido y diseño"];

/** Créditos del equipo: página tipográfica, sin tarjetas. */
export function QuienesSomos() {
  return (
    <section id="quienes-somos" className="quienes" aria-labelledby="quienes-titulo">
      <div className="contenedor quienes-in">
        <h2 id="quienes-titulo">Quiénes somos</h2>
        <p className="quienes-intro">Somos DualDynamics, un equipo de dos desarrolladores. Hicimos TRAZA para el reto SI FOR PAPERWORK de Equity Link, en el Super Intelligence Hackathon Chihuahua 2026. Partimos de un problema concreto: para un trámite predial hay que copiar datos desde cinco sistemas y escrituras escaneadas, y revisarlos a mano cuesta mucho.</p>
        <div className="creditos">
          <div className="credito">
            <h3>Adrián Alejandro</h3>
            <p className="rol">Motor</p>
            <ul>{MOTOR.map((t) => <li key={t}>{t}</li>)}</ul>
          </div>
          <div className="credito">
            <h3>Diego</h3>
            <p className="rol">Interfaz</p>
            <ul>{INTERFAZ.map((t) => <li key={t}>{t}</li>)}</ul>
          </div>
        </div>
        <p className="fino quienes-nota">TRAZA es un prototipo de hackathon: trabaja con datos sintéticos y fuentes simuladas.</p>
      </div>
    </section>
  );
}
