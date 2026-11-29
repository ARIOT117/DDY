"use client";
import { useCallback, useSyncExternalStore } from "react";

/** Único lugar de las consultas de medios y del punto de corte móvil. */
export const MOBILE_QUERY = "(max-width: 800px)";
export const REDUCED_QUERY = "(prefers-reduced-motion: reduce)";

export const prefersReduced = () => window.matchMedia(REDUCED_QUERY).matches;

/** Suscripción a una consulta de medios; en el servidor devuelve `server`. */
export function useMedia(queries: string[], read: () => boolean, server: boolean): boolean {
  const key = queries.join("|");
  const subscribe = useCallback(
    (cb: () => void) => {
      const mqs = key.split("|").map((q) => window.matchMedia(q));
      mqs.forEach((m) => m.addEventListener("change", cb));
      return () => mqs.forEach((m) => m.removeEventListener("change", cb));
    },
    [key],
  );
  return useSyncExternalStore(subscribe, read, () => server);
}

export const useIsMobile = () => useMedia([MOBILE_QUERY], () => window.matchMedia(MOBILE_QUERY).matches, false);
