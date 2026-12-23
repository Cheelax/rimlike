import { chromium } from "../../../../../../../../../target/browser/node_modules/playwright/index.mjs";
import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { initSync, WasmSim } from "../../../../../../../../../apps/client/src/wasm/sim.js";
import { createServer } from "../../../../../../../../../apps/client/node_modules/vite/dist/node/index.js";

const dir = fileURLToPath(new URL(".", import.meta.url));
initSync({ module: readFileSync("apps/client/src/wasm/sim_bg.wasm") });
const server = await createServer({ root: "apps/client", server: { host: "127.0.0.1", port: 5289, strictPort: true } });
await server.listen();
const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
const results = [];
const timed = process.argv.includes("--dom");

async function run(map, loaded, help, delay, lag = 0) {
  const desert = map === "desert";
  const name = [map, loaded ? "charge" : "avant", help ? "aide" : "libre", delay, lag].join("-");
  const sim = WasmSim.restore(readFileSync(dir + map + ".bin"));
  if (loaded) sim.step(120);
  const bytes = [...sim.snapshot()];
  const start = sim.tick();
  const plan = desert ? 240 : 43;
  assert.equal(sim.passage_risks()[1], loaded ? plan : undefined);
  if (loaded && desert) assert.deepEqual(Buffer.from(bytes), readFileSync("crates/sim/tests/fixtures/bench-v48.bin"));
  sim.free();
  const page = await browser.newPage({ viewport: { width: 1440, height: 940 } });
  page.setDefaultTimeout(15000);
  page.on("pageerror", e => console.error(e));
  await page.addInitScript(({ help, lag, desert, plan }) => {
    localStorage.setItem("rimlike.storySpeed.v1", help ? "1" : "0");
    window.log = {};
    window.Worker = class extends Worker {
      constructor(...args) {
        super(...args);
        this.addEventListener("message", ({ data }) => {
          if (data.type === "frame" && log.signal && !log.pose &&
              !data.blueprints.some((id,i) => i % 8 === 0 && id === plan)) {
            const o = desert ? 24 : 0;
            log.pose = { time: performance.now(), tick: data.tick, x: data.pawns[o+1] >> 8, y: data.pawns[o+2] >> 8 };
          }
          if (data.type === "siteResult") log.response = { ...data, time: performance.now() };
          if (data.type === "frame" && data.passageRisks.length > 1 && !log.signal)
            log.signal = { tick: data.tick, time: performance.now(), reason: data.slowdown?.reason };
        });
      }
      postMessage(data, ...args) {
        if (data.site !== undefined && lag) {
          setTimeout(() => super.postMessage(data, ...args), lag);
        } else super.postMessage(data, ...args);
      }
    };
    document.addEventListener("click", e => {
      if (e.target.textContent.startsWith("Finir depuis"))
        log.click = { time: performance.now(), tick: window.__rimlike.frame.tick };
    }, true);
  }, { help, lag, desert, plan });
  await page.goto("http://127.0.0.1:5289");
  await page.getByText("Partie solo", { exact: true }).click();
  await page.waitForFunction(() => window.__rimlike?.frame?.tick > 0);
  const worker = page.workers().at(-1);
  await worker.evaluate(() => {
    self.addEventListener("message", e => {
      if (e.data.site !== undefined) self.received = performance.timeOrigin + performance.now();
    }, true);
  });
  const button = label => page.getByRole("button", { name: label, exact: true });
  await button("Vitesse ×10").click();
  await page.evaluate(({ b, timed, delay, lag }) => new Promise((resolve, reject) => {
    const d = window.__rimlike;
    d.loadSnapshot(new Uint8Array(b));
    function paint() {
      if (performance.now() > 16000) return reject(Error("Bouton absent"));
      const action = [...document.querySelectorAll(".passage-risk button")].find(el => el.textContent.startsWith("Finir depuis"));
      if (!action) return requestAnimationFrame(paint);
      log.display = { time: performance.now(), tick: d.frame.tick, speed: d.speed, paused: d.paused };
      const [, , x, y] = d.frame.passageRisks;
      if (timed || (!lag && delay === 1500)) d.renderer.focusOn(x + 0.5, y + 0.5);
      if (!timed) return resolve();
      setTimeout(() => {
        log.attempt = { time: performance.now(), tick: d.frame.tick };
        const target = [...document.querySelectorAll(".passage-risk button")].find(el => el.textContent.startsWith("Finir depuis"));
        target?.click();
        resolve();
      }, delay);
    }
    requestAnimationFrame(paint);
  }), { b: bytes, timed, delay, lag });
  const shot = phase => page.screenshot({ path: dir + name + "-" + phase + ".jpg", quality: 84 });
  if (!timed) {
    if (help && delay === 1500 && loaded) { await page.waitForTimeout(500); await shot("alerte"); }
    const remaining = await page.evaluate(ms => ms + log.display.time - performance.now(), delay);
    if (remaining > 0) await page.waitForTimeout(remaining);
    const target = await page.evaluate(() => {
      log.attempt = { time: performance.now(), tick: window.__rimlike.frame.tick };
      const action = [...document.querySelectorAll(".passage-risk button")].find(el => el.textContent.startsWith("Finir depuis"));
      if (!action) return null;
      const r = action.getBoundingClientRect();
      const x = r.x + r.width / 2, y = r.y + r.height / 2;
      return document.elementFromPoint(x, y) === action ? { x, y } : null;
    });
    if (target) await page.mouse.click(target.x, target.y);
  }
  if (await page.evaluate(() => !!log.click)) await page.waitForFunction(() => !!log.response);
  if (lag) {
    await page.evaluate(() => window.__rimlike.renderer.focusOn(16.5, 21.5));
    await page.getByText(/Trop tard · ordre/).waitFor();
    await shot("retard");
  }
  if (help) {
    await page.getByRole("button", { name: /Reprendre ×10/ }).click();
    await page.waitForFunction(() => window.__rimlike.speed === 10);
  }
  await page.waitForFunction(t => window.__rimlike.frame.tick >= t, desert ? 94470 : 10820);
  const received = await worker.evaluate(() => self.received);
  const row = await page.evaluate(({ received, desert, plan }) => {
    const d = window.__rimlike, f = d.frame;
    const p = f.pawns, o = desert ? 24 : 0;
    const final = { tick: f.tick, speed: d.speed, paused: d.paused, pawn: p[o], x: p[o+1] >> 8, y: p[o+2] >> 8,
      plan: f.blueprints.some((id,i) => i % 8 === 0 && id === plan) };
    const t = log.display.time;
    for (const event of Object.values(log)) event.time = Math.round(event.time - t);
    if (received) log.receivedMs = Math.round(received - performance.timeOrigin - t);
    return { ...log, final };
  }, { received, desert, plan });
  if (!timed && loaded && delay === 1500) await shot("fin");
  console.log(name, JSON.stringify(row));
  results.push({ name, start, ...row });
  assert.equal(row.display.speed, help ? 1 : 10);
  assert(!row.display.paused && !row.final.paused && !row.final.plan && row.final.speed === 10);
  assert.equal(row.final.pawn, desert ? 3 : 1);
  const trapped = row.pose.x === (desert ? 15 : 17) && row.pose.y === (desert ? 21 : 18);
  assert.equal(trapped, row.response?.result !== "queued");
  if (help) assert(!trapped);
  await page.close();
}

async function controls() {
  const page = await browser.newPage({ viewport: { width: 1440, height: 940 } });
  page.setDefaultTimeout(10000);
  await page.addInitScript(() => localStorage.setItem("rimlike.storySpeed.v1", "1"));
  await page.goto("http://127.0.0.1:5289");
  await page.getByText("Partie solo", { exact: true }).click();
  await page.waitForFunction(() => window.__rimlike?.frame?.tick > 0);
  const click = name => page.getByRole("button", { name, exact: true }).click();
  const load = async (map, plan) => {
    const sim = WasmSim.restore(readFileSync(dir + map + ".bin"));
    sim.step(120);
    await page.evaluate(b => window.__rimlike.loadSnapshot(new Uint8Array(b)), [...sim.snapshot()]);
    sim.free();
    await page.waitForFunction(id => window.__rimlike.frame.passageRisks[1] === id, plan);
  };
  const state = () => page.evaluate(() => {
    const d = window.__rimlike;
    return [d.frame.tick, d.speed, d.paused];
  });
  await click("Vitesse ×10");
  await load("desert", 240);
  await click("Mettre en pause");
  await load("foret", 43);
  await page.getByRole("button", { name: /Reprendre ×10/ }).click();
  assert.deepEqual(await state(), [10420, 10, true]);
  await page.getByText("Finir depuis (18, 19)").waitFor();
  await click("Vitesse ×2");
  await page.waitForFunction(() => window.__rimlike.frame.tick >= 10445);
  assert.deepEqual((await state()).slice(1), [2, false]);
  await load("desert", 240);
  await page.getByRole("button", { name: /Reprendre ×2/ }).waitFor();
  await click("Vitesse ×3");
  await page.waitForFunction(() => window.__rimlike.frame.tick >= 94120);
  assert.deepEqual((await state()).slice(1), [3, false]);
  assert.equal(await page.locator(".contract-clock").filter({ hasText: "Reprendre" }).count(), 0);
  await page.close();
  console.log("Pause, changement de sauvegarde et vitesses vérifiés.");
}

try {
  if (!timed) {
    await controls();
    await run("desert", true, false, 80, 750);
  }
  for (const map of ["foret", "desert"]) {
    for (const loaded of [true, false]) for (const help of [false, true])
      for (const delay of [350, 1500]) await run(map, loaded, help, delay);
  }
} finally {
  writeFileSync(dir + (timed ? "dom.json" : "jeu.json"), JSON.stringify(results, null, 2) + "\n");
  await browser.close();
  await server.close();
}
