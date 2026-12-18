import { expect, test } from "bun:test";
import { paraEsteSistema } from "./procesos";

test("paraEsteSistema adapta los comandos a Windows y saca env", () => {
  const e = paraEsteSistema(["env", "SIN_LIMPIAR=1", "A=b=c", "/s/preparar.sh", "x"], false);
  expect(e.cmd).toEqual(["/s/preparar.sh", "x"]);
  expect([e.env?.SIN_LIMPIAR, e.env?.A]).toEqual(["1", "b=c"]);
  expect(paraEsteSistema(["/s/limpiar-voz", "a"], false).cmd).toEqual(["/s/limpiar-voz", "a"]);
  expect(paraEsteSistema(["C:\\s\\limpiar-voz", "C:\\v\\a.mp4"], true).cmd.slice(1)).toEqual(["C:/s/limpiar-voz", "C:/v/a.mp4"]);
  expect(paraEsteSistema(["C:\\s/cortar.sh"], true).cmd[0]).toMatch(/bash/);
  expect(paraEsteSistema(["python3", "build.py"], true).cmd).toEqual(["python", "build.py"]);
  expect(paraEsteSistema(["ffmpeg", "-i", "a.mov"], true).cmd).toEqual(["ffmpeg", "-i", "a.mov"]);
  expect(paraEsteSistema(["/s/palabras.py"], true).cmd).toEqual(["/s/palabras.py"]);
});
