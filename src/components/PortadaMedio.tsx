"use client";
import { useRef, useState, useSyncExternalStore } from "react";
import poster from "./portada/portada.jpg";

const REDUCED = "(prefers-reduced-motion: reduce)";
const MOBILE = "(max-width: 800px)";

/** true si no debe montarse el video: movimiento reducido, móvil o ahorro de datos. */
function useSoloPoster(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const a = window.matchMedia(REDUCED);
      const b = window.matchMedia(MOBILE);
      a.addEventListener("change", cb);
      b.addEventListener("change", cb);
      return () => {
        a.removeEventListener("change", cb);
        b.removeEventListener("change", cb);
      };
    },
    () => {
      const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;
      return window.matchMedia(REDUCED).matches || window.matchMedia(MOBILE).matches || saveData;
    },
    // Hasta confirmar en el cliente que se puede animar, solo la foto.
    () => true,
  );
}

type Reproduccion = "inicial" | "reproduciendo" | "pausado";

/** Medio visual de la portada: imagen siempre; video solo si el cliente lo permite y carga. */
export function PortadaMedio() {
  const soloPoster = useSoloPoster();
  const [failed, setFailed] = useState(false);
  const [estado, setEstado] = useState<Reproduccion>("inicial");
  const video = useRef<HTMLVideoElement>(null);
  const showVideo = !soloPoster && !failed;

  function toggle() {
    const v = video.current;
    if (!v) return;
    if (v.paused) void v.play().catch(() => setEstado("pausado"));
    else v.pause();
  }

  return (
    <div className="portada-medio">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className="medio-imagen" src={poster.src} width={poster.width} height={poster.height} alt="" />
      {showVideo ? (
        <>
          <video
            ref={video}
            className="medio-video"
            muted
            loop
            playsInline
            autoPlay
            preload="metadata"
            poster={poster.src}
            aria-hidden="true"
            tabIndex={-1}
            onPlay={() => setEstado("reproduciendo")}
            onPause={() => setEstado("pausado")}
            onError={() => setFailed(true)}
          >
            <source src="/media/portada.webm" type="video/webm" />
            <source src="/media/portada.mp4" type="video/mp4" onError={() => setFailed(true)} />
          </video>
          {estado !== "inicial" ? (
            <button type="button" className="medio-pausa" onClick={toggle}>
              {estado === "reproduciendo" ? "Pausar animación" : "Reanudar animación"}
            </button>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
