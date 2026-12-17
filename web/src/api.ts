/** Lo que comparten las pantallas de los pasos: hablar con el servidor y escribir tiempos. */
export async function api<T = unknown>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(path, init);
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.error ?? `el servidor respondió ${r.status}`), { status: r.status });
  return d;
}

export const json = (method: string, body: unknown): RequestInit => ({ method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** 63,07 → «1:03,07» */
export const reloj = (t: number) => {
  const c = Math.max(0, Math.round(t * 100));
  return `${Math.floor(c / 6000)}:${String(Math.floor(c / 100) % 60).padStart(2, "0")},${String(c % 100).padStart(2, "0")}`;
};
