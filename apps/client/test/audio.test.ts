import { afterEach, expect, it, vi } from "vitest";
import { events, Limiter, newInjury, workCue } from "../src/audio/cues";
import { loadSound, saveSound } from "../src/settings";

afterEach(() => { vi.unstubAllGlobals(); });

it("regroupe les deux annonces et les morts simultanées", () => {
  const limiter = new Limiter();
  expect([21, 1, 8, 2, 36, 26, 7, ...Array(10).fill(3)]
    .map(kind => events[kind as keyof typeof events])
    .filter(cue => limiter.allow(cue, 0)))
    .toEqual(["raid", "down", "death", "fire", "trade", "level", "hit"]);
  expect(limiter.allow("raid", 2)).toBe(true);
});

it("espace les coups, même à vitesse élevée, et laisse passer les alertes", () => {
  const limiter = new Limiter();
  expect(limiter.allow("axe", 0)).toBe(true);
  expect(limiter.allow("pick", 0.1)).toBe(false);
  expect(limiter.allow("hammer", 0.5)).toBe(true);
  expect(limiter.allow("fire", 0.5)).toBe(true);
  expect(limiter.allow("axe", 1)).toBe(false);
});

it("ne sonorise que le travail visible et commencé", () => {
  const p = Int32Array.of(1, 512, 512, 4, 0, 0, 0, 2, -1, 0, 0, 1000);
  const read = () => workCue(p, 0, { x0: 1, y0: 1, x1: 3, y1: 3 });
  expect(read()).toBe("axe");
  p[7] = 9;
  expect(read()).toBe("hammer");
  p[7] = 3;
  expect(read()).toBe("pick");
  p[3] = 1;
  expect(read()).toBeUndefined();
  p[3] = 4;
  p[2] = 1024;
  expect(read()).toBeUndefined();
});

it("distingue une blessure nouvelle des anciennes et des blessures animales", () => {
  const f = { health: Int32Array.of(7, 900, 85, 1), skills: Int32Array.of(7) };
  const old = Int32Array.of(7, 1000, 100, 0);
  expect(newInjury(undefined, f)).toBe(false);
  expect(newInjury(f.health, f)).toBe(false);
  expect(newInjury(old, f)).toBe(true);
  expect(newInjury(old, { ...f, skills: new Int32Array() })).toBe(false);
});

it("conserve le niveau en sourdine et accepte le silence à zéro", () => {
  let saved = '{"volume":150}';
  vi.stubGlobal("localStorage", { getItem: () => saved, setItem: (_: string, value: string) => { saved = value; } });
  expect(loadSound().volume).toBe(35);
  for (const settings of [{ volume: 60, muted: true }, { volume: 0, muted: false }]) {
    saveSound(settings);
    expect(loadSound()).toEqual(settings);
  }
});
