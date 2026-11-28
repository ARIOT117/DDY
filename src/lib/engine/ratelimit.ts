/**
 * Límite de preparaciones: cada una puede llamar al proveedor de SI en la nube y gastar la clave.
 * Por IP (ventana de 10 min) y un tope global por hora que acota el gasto aunque alguien falsifique su IP.
 * shortcut: contadores en memoria de una sola instancia; con varias réplicas haría falta Redis.
 */
const WINDOW_MS = 10 * 60_000;
const GLOBAL_WINDOW_MS = 60 * 60_000;

interface RateState {
  perIp: Map<string, number[]>;
  global: number[];
}
const g = globalThis as unknown as { __trazaRate?: RateState };
const state: RateState = (g.__trazaRate ??= { perIp: new Map(), global: [] });

/** IP del cliente vista por el proxy de la plataforma (no la que el cliente diga de sí mismo). */
export function clientIp(req: Request): string {
  const real = req.headers.get("x-real-ip")?.trim();
  if (real) return real;
  // Con proxies que añaden al final, la última entrada es la que vio el proxy; las anteriores las puede inventar el cliente.
  const forwarded = req.headers.get("x-forwarded-for")?.split(",").map((s) => s.trim()).filter(Boolean);
  return forwarded?.at(-1) ?? "desconocida";
}

const limitFrom = (name: string, fallback: number) => {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && process.env[name] !== undefined && process.env[name] !== "" ? n : fallback;
};

/** true si la preparación puede seguir; la registra. Límite 0 = sin límite. */
export function allowPrepare(ip: string, now = Date.now()): boolean {
  const perIp = limitFrom("TRAZA_PREPARE_LIMIT", 20);
  const global = limitFrom("TRAZA_PREPARE_GLOBAL_LIMIT", 200);
  const recent = (state.perIp.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  state.global = state.global.filter((t) => now - t < GLOBAL_WINDOW_MS);
  if ((perIp > 0 && recent.length >= perIp) || (global > 0 && state.global.length >= global)) {
    state.perIp.set(ip, recent);
    return false;
  }
  recent.push(now);
  state.perIp.set(ip, recent);
  state.global.push(now);
  if (state.perIp.size > 5000) {
    for (const [k, v] of state.perIp) if (!v.some((t) => now - t < WINDOW_MS)) state.perIp.delete(k);
  }
  return true;
}

/** Solo para pruebas. */
export function resetRateLimits() {
  state.perIp.clear();
  state.global = [];
}
