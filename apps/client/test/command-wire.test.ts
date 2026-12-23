import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { COMMAND_VARIANT_COUNT, MUTUAL_AID_COMMAND, isWellFormedCommand } from "@rimlike/protocol";
import { initSync, WasmSim as W } from "../src/wasm/sim.js";

it("accepte chaque variante WASM et refuse toute troncature ou suffixe", () => {
  initSync({ module: readFileSync(new URL("../src/wasm/sim_bg.wasm", import.meta.url)) });
  const sim = new W(42n, 64, 64);
  sim.step(500);
  const form = W.encode_form_caravan(Uint32Array.of(1), Uint8Array.of(1), Uint32Array.of(200));
  sim.apply_encoded(form);
  sim.step(1);
  expect(sim.departures_count()).toBe(1);
  const manifest = sim.departure(0);
  sim.free();
  const commands = [
    W.encode_nop(), W.encode_move_to(0xffffffff, 2, 1), W.encode_designate(3, 0, 0, 4, 5),
    W.encode_set_zone(2, 5, 6, 8, 9), W.encode_build(9, 1, 0, 1, 2, 3),
    W.encode_cancel_build(2, 3, 4, 5), W.encode_attack(1, 2), W.encode_set_priority(1, 6, 4),
    W.encode_trigger_raid(), form, W.encode_clear_departures(1), W.encode_arrive_caravan(manifest),
    W.encode_fast_forward(864000), W.encode_set_craft_target(18, 123), W.encode_set_climate(-2000, 1000),
    W.encode_hunt(12, true), W.encode_set_difficulty(3), W.encode_set_calendar(59),
    W.encode_trade(18, 1, 17, 3), W.encode_trigger_trader_visit(), W.encode_set_research(255),
    W.encode_ignite(1, 2), W.encode_tame(12, false), W.encode_slaughter(13),
    W.encode_gift(2, 18, 100), W.encode_set_goodwill(-100, 0, 100), W.encode_aid_traveler(2, 300), W.encode_host_traveler(300, 10, 11), W.encode_choose_story(300, 1), W.encode_gathering(true, 12, 13), W.encode_relieve(1, 2, 300, 24, true),
    W.encode_assign_butcher(0, 380, 2, 37, 23, 24, false),
    W.encode_portion(300, 2, 380, 6, true),
    W.encode_first_aid(1, 200, 1, 2, 12, false),
  ];
  expect(isWellFormedCommand(W.encode_host_traveler(1, 64, 0), 64, 64)).toBe(false);
  expect(isWellFormedCommand(W.encode_gathering(false, 0, 0))).toBe(true);
  expect(isWellFormedCommand(W.encode_gathering(true, 64, 0), 64, 64)).toBe(false);
  expect(isWellFormedCommand(W.encode_assign_butcher(1, 380, 2, 64, 23, 21, true), 64, 64)).toBe(false);
  expect(commands).toHaveLength(MUTUAL_AID_COMMAND);
  commands.push(W.encode_bring_meal(300, 2, 380, 24, 3, 10));
  for (const phase of [8, 9, 10]) expect(isWellFormedCommand(W.encode_beacon(phase, 1, 0, false))).toBe(true);
  for (const phase of [4, 7, 11]) expect(isWellFormedCommand(W.encode_beacon(phase, 1, 0, false))).toBe(false);
  commands.push(W.encode_beacon(2, 300, 24, false));
  commands.push(W.encode_frost(2, 300, 24));
  commands.push(W.encode_bring_fodder(300, 24, 380, 5));
  for (const n of [0, 6]) expect(isWellFormedCommand(W.encode_bring_fodder(1, 0, 1, n))).toBe(false);
  expect(isWellFormedCommand(W.encode_frost(4, 1, 0))).toBe(false);
  commands.push(W.encode_harvest_meal(true));
  commands.push(W.encode_teach_build(true));
  commands.push(W.encode_assign_build(300));
  commands.push(W.encode_watch_stars(2));
  commands.push(W.encode_seek_stone(3));
  commands.push(W.encode_ration(true));
  expect(isWellFormedCommand(W.encode_replace_medic(1, 1965, 3, 1, 2, 12, 370, 0x80000001))).toBe(true);
  commands.push(W.encode_replace_medic(1, 28971, 3, 1, 2, 0, 464, 1));
  expect(isWellFormedCommand(W.encode_replace_medic(0, 1, 2, 3, 4, 34, 5, 0))).toBe(false);
  expect(isWellFormedCommand(W.encode_ration(false))).toBe(true);
  expect(isWellFormedCommand(Uint8Array.of(44, 2))).toBe(false);
  expect(isWellFormedCommand(Uint8Array.of(43, 4))).toBe(false);
  expect(isWellFormedCommand(W.encode_assign_build())).toBe(true);
  expect(isWellFormedCommand(Uint8Array.of(41, 2))).toBe(false);
  expect(isWellFormedCommand(Uint8Array.of(40, 2))).toBe(false);
  expect(isWellFormedCommand(Uint8Array.of(39, 2))).toBe(false);
  expect(isWellFormedCommand(W.encode_choose_story(300, 2))).toBe(true);
  for (const choice of [3, 4, 5]) expect(isWellFormedCommand(W.encode_choose_story(300, choice))).toBe(true);
  expect(isWellFormedCommand(W.encode_choose_story(300, 6))).toBe(false);
  commands.push(W.encode_reunion(1, 2, 1));
  expect(isWellFormedCommand(W.encode_reunion(1, 2, 2))).toBe(false);
  commands.push(W.encode_secure_build(240, 3, 16, 20, false));
  expect(isWellFormedCommand(W.encode_secure_build(240, 3, 0, 0, true))).toBe(true);
  expect(commands.length + 1).toBe(COMMAND_VARIANT_COUNT);
  expect(isWellFormedCommand(Uint8Array.of(MUTUAL_AID_COMMAND))).toBe(false);
  commands.forEach((bytes, index) => {
    expect(bytes[0]).toBe(index < MUTUAL_AID_COMMAND ? index : index + 1);
    expect(isWellFormedCommand(bytes), "variante " + index).toBe(true);
    for (let i = 0; i < bytes.length; i++) expect(isWellFormedCommand(bytes.subarray(0, i))).toBe(false);
    expect(isWellFormedCommand(Uint8Array.of(...bytes, 0))).toBe(false);
  });
  expect(isWellFormedCommand(W.encode_arrive_caravan(manifest.slice(0, -1)))).toBe(false);
});
