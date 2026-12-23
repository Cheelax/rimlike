import { chromium } from "playwright";
import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";

const root = "docs/benchmarks/recits/penurie/acces/";
const bytes = [...readFileSync("crates/sim/tests/fixtures/access-v48.bin")];
const browser = await chromium.launch({args:["--enable-unsafe-swiftshader"]});
try {
  const page = await browser.newPage({viewport:{width:1440,height:940}});
  page.setDefaultTimeout(10000);
  page.on("pageerror", e => console.error(e));
  await page.goto(process.env.URL_CAMP ?? "http://localhost:5278");
  await page.getByText("Partie solo", {exact:true}).click();
  await page.waitForFunction(() => window.__rimlike?.frame?.tick > 0);
  await page.evaluate(b => {
    const d = window.__rimlike;
    d.paused = true;
    d.loadSnapshot(new Uint8Array(b));
  }, bytes);
  await page.waitForFunction(() => window.__rimlike.frame.pawns[0] === 6);
  await page.evaluate(() => {
    const d = window.__rimlike;
    d.paused = true;
    d.actions.selectPawn(6);
    d.actions.focusPawn(6);
  });
  const panel = page.getByLabel("Suivi du repas");
  const shot = async name => {
    await panel.scrollIntoViewIfNeeded();
    await page.waitForTimeout(500);
    await page.screenshot({path:root+name+".jpg",quality:88});
  };
  const data = [];
  async function record(n) {
    const row = await page.evaluate(async ticks => {
      const d = window.__rimlike;
      if (ticks) await d.rpc("step",ticks);
      const p = await d.rpc("pawns");
      const {access,plan} = await d.rpc("mealReview",6);
      return {tick:await d.rpc("tick"), hunger:p[4], job:p[7], access:[...access], plan:[...plan]};
    },n);
    console.log(row);
    data.push(row);
    return row;
  }
  await panel.getByText(/Aucun trajet actuel/).waitFor();
  await panel.getByText(/Voir la limite/).click();
  assert.equal((await record(0)).access[8],0);
  await shot("rocher");
  await panel.getByText(/Désigner le rocher/).click();
  await record(100);
  await shot("minage");
  assert.equal((await record(460)).access[8],1);
  await panel.getByText(/Portion disponible/).waitFor();
  await shot("passage");
  assert.equal((await record(1)).access[6],6);
  await panel.getByText(/repas autonome/).waitFor();
  await panel.locator("summary").click();
  await shot("reservation");
  const end = await record(76);
  assert.ok(end.hunger > 200 && (end.access[4] ?? 0) < 6);
  await shot("repas");
  writeFileSync(root+"jeu.json",JSON.stringify(data,null,2)+"\n");
} finally {
  await browser.close();
}
