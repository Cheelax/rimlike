import { chromium } from "../../../../../../../../../../target/browser/node_modules/playwright/index.mjs";
import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { initSync, WasmSim } from "../../../../../../../../../../apps/client/src/wasm/sim.js";
import { createServer } from "../../../../../../../../../../apps/client/node_modules/vite/dist/node/index.js";
import { WebSocketServer } from "../../../../../../../../../../apps/server/node_modules/ws/wrapper.mjs";
import { Room } from "../../../../../../../../../../apps/server/src/room.ts";
import { decodeClientMessage } from "../../../../../../../../../../packages/protocol/src/codec.ts";

const before = process.argv.includes("--avant");
const base = fileURLToPath(new URL(".", import.meta.url));
const dir = base + "reprise/";
const output = dir + (before ? "avant.json" : "mesures.json");
const { memory } = initSync({ module: readFileSync("apps/client/src/wasm/sim_bg.wasm") });
const vite = await createServer({ root: "apps/client", server: { host: "127.0.0.1", port: 5289, strictPort: true } });
await vite.listen();
const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
const results = process.argv.includes("--suite") ? JSON.parse(readFileSync(output)) : [];

async function run(map, scenario) {
  const lost = scenario.startsWith("echo");
  const disk = scenario==="echo-disque";
  const observed = disk || scenario==="echo-vu";
  let reopened;
  const costs = { extraBytes: 0, proofBytes: 0, cadence: 0 };
  let first, last;
  const desert = map === "desert";
  const sim = WasmSim.restore(readFileSync(base + "../" + map + ".bin"));
  sim.step(120);
  const [,plan,x,y,pawn] = sim.passage_risks();
  const offer = sim.build_post(plan, pawn);
  const initial = sim.snapshot(), start = sim.tick();
  const rows = [], incoming = [], sockets = {}, errors = [];
  const room = new Room({ name: "duo", dayScale: 1, log: () => {},
    restore: { data: initial, tick: start, width: 48, height: 48, seed: desert ? 28 : 16 },
    onBundle(bundle) {
      first ??= { tick: bundle.from, ms: performance.now() };
      last = { tick: bundle.from, ms: performance.now() };
      for (const row of bundle.ticks) if (row.commands.length)
        rows.push({ tick: row.tick, commands: row.commands.map(c => ({ player: c.player, bytes: [...c.payload] })) });
    },
  });
  const wss = new WebSocketServer({ host: "127.0.0.1", port: 0 });
  await new Promise(resolve => wss.once("listening", resolve));
  const two = ["identiques","opposes","inverses","echo-identiques","echo-opposes"].includes(scenario);
  const offline = scenario==="hors-ligne";
  const cut = offline || lost || ["avant","apres"].includes(scenario);
  const delay = scenario === "tard" ? 1200 : 650;
  const control = WasmSim.restore(initial);
  while (control.tick() < start+1000 && new Int32Array(memory.buffer,control.blueprints_ptr(),control.blueprints_len()).some((id,i)=>i%8===0 && id===plan)) control.step(1);
  const end = control.tick();
  control.free();
  wss.on("connection", socket => {
    const current = reopened ?? room;
    let id, mute = false;
    socket.on("close", () => current.leave(id));
    socket.on("message", data => {
      const m = decodeClientMessage(data.toString());
      if (m.type === "join") {
        id = current.join(m.name, text => {
          if (mute) return;
          const msg = JSON.parse(text);
          if (msg.siteHistory) {
            assert.equal(m.name,"Bob");
            costs.proofBytes = Buffer.byteLength(JSON.stringify(msg.siteHistory))+15;
          }
          if (incoming.some(c => c.m.siteKey && text.includes(c.m.siteKey))) throw Error("Clé divulguée");
          if (lost && id===2 && msg.type==="bundle" && msg.ticks.some(t=>t.commands.length)) {
            mute = true;
            if (!observed) socket.close();
            else void (async () => {
              await pages[0].waitForFunction(() => !!trace.removed);
              costs.witness = await pages[0].evaluate(() => trace.removed.tick);
              if (disk) {
                const state = await pages[0].evaluate(async () => [...await window.__rimlike.rpc("snapshot")]);
                writeFileSync("target/reprise.bin",Uint8Array.from(state));
                const data = readFileSync("target/reprise.bin");
                const copy = WasmSim.restore(data);
                reopened = new Room({ name: "duo", dayScale: 1, log: () => {},
                  restore: { data, tick: copy.tick(), width: 48, height: 48, seed: desert ? 28 : 16 } });
                copy.free();
              }
              socket.close();
            })();
            return;
          }
          if (JSON.parse(text).type === "error") errors.push(JSON.parse(text).code);
          socket.send(text);
        }, m.siteResume);
        if (m.siteResume) costs.extraBytes += JSON.stringify(m.siteResume).length+14;
        sockets[m.name] = socket;
      } else if (m.type === "command" && m.payload[0] === 47) {
        if (m.siteKey) costs.extraBytes += JSON.stringify(m.siteKey).length+11;
        incoming.push({ id, m });
        if (incoming.length !== (two ? 2 : 1)) return;
        setTimeout(() => {
          if (scenario === "avant") return socket.close();
          if (scenario === "remplace") {
            for (const payload of [WasmSim.encode_cancel_build(x,y,x,y), WasmSim.encode_build(2,0,x,y,x,y)])
              room.handle(1, { type: "command", payload });
          }
          for (const c of incoming.sort((a,b) => a.id - b.id)) room.handle(c.id, c.m);

        }, delay);
      } else current.handle(id, m);
    });
  });
  const pages = [];
  try {
    for (const name of ["Alice","Bob"]) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 940 } });
      pages.push(page);
      page.setDefaultTimeout(16000);
      page.on("pageerror", e => console.error(e));
      await page.addInitScript(({ plan, pawn, x, y }) => {
        localStorage.setItem("rimlike.storySpeed.v1","1");
        window.trace = { notices: [], replies: [], speeds: [], slowdowns: 0 };
        window.Worker = class extends Worker {
          constructor(...args) {
            super(...args);
            this.addEventListener("message", ({data:d}) => {
              if (d.type === "siteResult") trace.replies.push({ tick:d.tick, result:d.result });
              if (d.type !== "frame") return;
              if (d.slowdown) trace.slowdowns++;
              const speed = window.__rimlike?.speed;
              if (speed && !trace.speeds.includes(speed)) trace.speeds.push(speed);
              const i = d.pawns.findIndex((v,i) => i%12 === 0 && v === pawn);
              const state = { tick:d.tick, x:d.pawns[i+1]>>8, y:d.pawns[i+2]>>8 };
              if (!trace.removed && !d.blueprints.some((v,i) => i%8 === 0 && v === plan)) trace.removed = state;
              for (let j=0;j<d.blueprints.length;j+=8)
                if (d.blueprints[j+3]===x && d.blueprints[j+4]===y && d.blueprints[j]!==plan)
                  trace.replacement ??= d.blueprints[j];
            });
          }
        };
        function observe() {
          const el = document.querySelector(".passage-risk[role=status]");
          if (el?.getClientRects().length && el.textContent !== trace.notices.at(-1)?.text)
            trace.notices.push({ text: el.textContent, ms: Math.round(performance.now()-trace.click) });
          requestAnimationFrame(observe);
        }
        requestAnimationFrame(observe);
      },{plan,pawn,x,y});
      if (offline && name==="Bob") {
        await page.context().route("**/sim.worker.ts*", async route => {
          const response = await route.fetch();
          const body = await response.text();
          await route.fulfill({ response, body: `
            const transmit = WebSocket.prototype.send;
            WebSocket.prototype.send = function(text) {
              if (typeof text==="string" && JSON.parse(text).type==="command") return this.close();
              return transmit.call(this,text);
            };
          ` + body });
        });
      }
      await page.goto("http://127.0.0.1:5289/?server=ws://127.0.0.1:"+wss.address().port+"&room=duo&name="+name);
      await page.waitForFunction(() => window.__rimlike?.frame?.tick > 0);
    }
    const each = fn => Promise.all(pages.map(fn));
    await each(p => p.getByText(/^Finir depuis/).waitFor());
    if (scenario === "tard")
      await pages[1].waitForFunction(t => window.__rimlike.frame.tick >= t, end - 45);
    await each((p,i) => p.evaluate(({active,cancel}) => {
      if (!active) return;
      const button = [...document.querySelectorAll("button")].find(b => b.textContent.startsWith(cancel ? "Annuler ce chantier" : "Finir depuis"));
      trace.click = performance.now();
      trace.clickedAt = window.__rimlike.frame.tick;
      button.click();
      button.click();
    },{active:two || i===1, cancel: scenario==="echo-annulation" || scenario.endsWith("opposes") ? i===1 : scenario==="inverses" ? i===0 : false}));
    const capture = (p, suffix) => p.screenshot({path:dir+map+"-"+scenario+"-"+suffix+".jpg",quality:76});
    if (scenario==="identiques") {
      await pages[1].waitForFunction(() => trace.notices.length >= 1);
      await capture(pages[1],"attente");
    }
    await pages[1].waitForFunction(() => trace.notices.length >= 2);
    if (scenario==="apres") sockets.Bob.close();
    if (cut) await pages[1].waitForFunction(() => window.__rimlike.net?.lastReconnectAt && window.__rimlike.net.lag < 5);
    if (two) await pages[0].waitForFunction(() => trace.notices.length >= 2);
    if (["identiques","inverses"].includes(scenario)) await each((p,i) => capture(p,i));
    if (offline || lost || ["avant","apres","remplace","tard"].includes(scenario)) await capture(pages[1],1);
    await each(p => p.waitForFunction(() => !!trace.removed));
    const traces = await each(p => p.evaluate(() => {
      const {click,...data} = trace;
      return {...data, reconnect:window.__rimlike.net?.lastReconnectAt};
    }));
    assert.equal(incoming.length,offline?0:two?2:1);
    assert.deepEqual(errors,[]);
    const actions = rows.filter(r => r.commands.some(c => c.bytes[0]===47));
    assert.equal(actions.length,offline || scenario==="avant"?0:1);
    if (two) assert.deepEqual(actions[0].commands.map(c => c.player),[1,2]);
    if (cut) assert.equal(traces[1].reconnect,1);
    if (scenario==="tard") {
      assert.ok(traces[1].clickedAt < end);
      assert.ok(actions[0].tick >= end);
    }
    const expected = two ? (scenario==="inverses"?["cancelled","refused"]:["moved","refused"])
      : [null,offline || disk || scenario==="avant" || (lost && before)?"unknown":scenario==="echo-annulation"?"cancelled":["remplace","tard"].includes(scenario)?"refused":"moved"];
    // Contre-épreuve au tick de l’ordre, avec le pas ordinaire sans observation.
    // On compare chaque préfixe avec et sans sa dernière commande.
    const effects = [];
    if (actions.length) {
      const row = actions[0];
      const replay = count => {
        const copy = WasmSim.restore(initial);
        copy.step(row.tick - start);
        row.commands.forEach((c,j) => { if (j<count) copy.apply_encoded(Uint8Array.from(c.bytes)); });
        copy.step(1);
        const hash = copy.hash();
        copy.free();
        return hash;
      };
      row.commands.forEach((c,j) => {
        if (c.bytes[0]!==47) return;
        const full = replay(j+1), without = replay(j);
        effects.push({player:c.player,full,without});
        const expectedChange = ["moved","cancelled"].includes(expected[c.player-1]) || (lost && !two && scenario!=="echo-annulation");
        assert.equal(full!==without,expectedChange);
      });
    }
    const saves = await each(async (p,i) => {
      const t = traces[i];
      assert.deepEqual(t.speeds,[1]);
      assert.equal(t.slowdowns,0);
      assert.deepEqual(t.replies.map(r=>r.result),expected[i]?["pending",expected[i]]:[]);
      if (expected[i]) {
        if (expected[i] !== "unknown") assert.equal(t.replies[1].tick,actions[0].tick+1);
        assert.match(t.notices[0].text,/en attente/);
        assert.ok(t.notices[1].text.includes({moved:"changé le poste",cancelled:"annulé",refused:"refusé",unknown:"non confirmé"}[expected[i]]));
      }
      if (scenario==="remplace") assert.ok(t.replacement && t.replacement!==plan);
      if ((!observed || i===0) && (expected.includes("moved") || (lost && scenario!=="echo-annulation"))) assert.deepEqual([t.removed.x,t.removed.y],[offer[1],offer[2]]);
      const data = await p.evaluate(async () => [...await window.__rimlike.rpc("snapshot")]);
      const path = "target/duo-"+i+".bin";
      writeFileSync(path,Uint8Array.from(data));
      const saved = WasmSim.restore(readFileSync(path));
      const reference = WasmSim.restore(initial);
      for (const row of rows) {
        if (row.tick >= saved.tick()) break;
        reference.step(row.tick-reference.tick());
        for (const c of row.commands) reference.apply_encoded(Uint8Array.from(c.bytes));
        reference.step(1);
      }
      reference.step(saved.tick()-reference.tick());
      assert.equal(reference.hash(),saved.hash());
      const proof = {tick:saved.tick(),hash:saved.hash()};
      saved.free();
      reference.free();
      return proof;
    });
    if (observed) assert.ok(costs.witness > actions[0].tick);
    if (!before) assert.equal(costs.proofBytes>0,lost && !disk);
    costs.cadence = Math.round(10000*(last.tick-first.tick)/(last.ms-first.ms))/10;
    results.push({costs,map,scenario,plan,start,end,delay,rows,effects,traces,saves});
    writeFileSync(output,JSON.stringify(results,null,2)+"\n");
    console.log(map,scenario,expected);
  } catch(e) {
    console.error(JSON.stringify([rows,errors,await Promise.all(pages.map(p=>p.evaluate(()=>[window.trace,document.body.innerText.slice(0,320)])))]));
    throw e;
  } finally {
    reopened?.stop();
    room.stop();
    await Promise.all(pages.map(p => p.close()));
    for (const socket of wss.clients) socket.terminate();
    await new Promise(resolve => wss.close(resolve));
    sim.free();
  }
}

try {
  const scenarios = before ? ["echo-vu","echo","avant","identiques"] : [
    "hors-ligne","echo-vu","echo-disque","echo","echo-annulation","echo-identiques","echo-opposes",
    "remplace","avant","apres","tard","identiques","opposes","inverses",
  ];
  for (const map of ["desert","foret"])
    for (const scenario of scenarios)
      if (!results.some(r=>r.map===map && r.scenario===scenario)) await run(map,scenario);
} finally {
  await browser.close();
  await vite.close();
}
