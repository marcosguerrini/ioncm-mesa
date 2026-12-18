/** J/K/L como en los editores: L reproduce (otra vez: al doble, hasta ×4), K frena, J va hacia atrás (otra vez: más rápido).
 *  El navegador no reproduce al revés: J salta hacia atrás en cada cuadro de pantalla, sin sonido. */
let id = 0, atras = 0;

export function transporte(v: HTMLVideoElement, tecla: string) {
  cancelAnimationFrame(id);
  const antes0 = atras;
  atras = 0;
  if (tecla === "k") { v.pause(); v.playbackRate = 1; return; }
  if (tecla === "l") {
    v.playbackRate = !v.paused && v.playbackRate >= 1 ? Math.min(v.playbackRate * 2, 4) : 1;
    void v.play();
    return;
  }
  v.pause();
  v.playbackRate = 1;
  atras = antes0 ? Math.min(antes0 * 2, 4) : 1;
  const vel = atras;
  let antes = performance.now();
  const paso = (ahora: number) => {
    if (!v.paused || atras !== vel) return; // otra tecla o play: se deja de ir hacia atrás
    v.currentTime = Math.max(0, v.currentTime - ((ahora - antes) / 1000) * vel);
    antes = ahora;
    if (v.currentTime > 0) id = requestAnimationFrame(paso); else atras = 0;
  };
  id = requestAnimationFrame(paso);
}

/** Espacio: reproduce a velocidad normal o pausa. */
export function alternar(v: HTMLVideoElement | null | undefined) {
  if (!v) return;
  cancelAnimationFrame(id);
  atras = 0;
  if (v.paused) { v.playbackRate = 1; void v.play(); } else v.pause();
}

export const JKL = new Set(["j", "k", "l"]);
