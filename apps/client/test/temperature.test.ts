import { expect, it } from "vitest";
import { TemperatureNotice } from "../src/temperature";

it("explique le retour de 0 à 17 °C même si le journal a tourné", () => {
  const hud = new TemperatureNotice();
  const cold = { temperature: 0, weather: 2, ticksPerDay: 432000, tick: 20, events: Int32Array.of(1, 10, 24, 100) };
  expect(hud.read(cold, 0)).toBe("Coup de froid −10 °C");
  const clear = { ...cold, temperature: 170, weather: 0, tick: 432010, events: new Int32Array() };
  expect(hud.read(clear, 500)).toBe("0 °C → 17 °C · Fin du coup de froid · Orage → Clair");
  expect(hud.read(clear, 8500)).toBe("");
  expect(new TemperatureNotice().read(clear, 0)).toBe("");
});

it("signale une canicule sans changement de ciel", () => {
  const hud = new TemperatureNotice();
  const f = { temperature: 300, weather: 0, ticksPerDay: 14400, tick: 50, events: Int32Array.of(5, 50, 25, 100) };
  expect(hud.read(f, 0)).toBe("Canicule +10 °C");
  expect(hud.read({ ...f, tick: 14450, temperature: 200 }, 500)).toContain("Fin de canicule");
});
