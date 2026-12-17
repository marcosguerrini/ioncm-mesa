import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { POR_SEGUNDO } from "../web/src/tramos";

/** Picos del audio (0–255, 100 por segundo) para dibujar la onda. Se guardan junto a la fecha del video: si el video
 *  cambia, se recalculan. */
export async function onda(video: string, cache: string): Promise<number[]> {
  const ms = statSync(video).mtimeMs;
  try {
    const c = JSON.parse(readFileSync(cache, "utf8"));
    if (c.ms === ms) return c.picos;
  } catch { /* no hay o está viejo */ }
  const p = Bun.spawn(["ffmpeg", "-v", "error", "-i", video, "-map", "0:a:0", "-ac", "1", "-ar", String(POR_SEGUNDO * 80), "-f", "s16le", "-"], { stdout: "pipe", stderr: "pipe" });
  const crudo = new Int16Array(await new Response(p.stdout).arrayBuffer());
  if ((await p.exited) !== 0) throw new Error(`ffmpeg no pudo leer el audio: ${(await new Response(p.stderr).text()).trim()}`);
  const picos: number[] = [];
  for (let i = 0; i < crudo.length; i += 80) {
    let m = 0;
    for (let j = i; j < Math.min(i + 80, crudo.length); j++) m = Math.max(m, Math.abs(crudo[j]));
    picos.push(Math.round((m / 32768) * 255));
  }
  mkdirSync(dirname(cache), { recursive: true });
  writeFileSync(cache, JSON.stringify({ ms, picos }));
  return picos;
}
