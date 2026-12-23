import { chromium } from "playwright";
import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";

const root = "docs/benchmarks/recits/penurie/acces/sortie/";
const bytes = [...readFileSync("crates/sim/tests/fixtures/desert-access-v48.bin")];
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
  await page.waitForFunction(() => window.__rimlike.frame.tick === 103800);
  await page.evaluate(() => {
    const d = window.__rimlike;
    d.paused = true;
    d.actions.selectPawn(3);
    d.actions.focusPawn(3);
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
      const {access,plan} = await d.rpc("mealReview",3);
      return {tick:await d.rpc("tick"), hunger:p[28], job:p[31], access:[...access], plan:[...plan]};
    },n);
    console.log(row.tick,row.hunger,row.plan.slice(0,11));
    data.push(row);
    return row;
  }
  await panel.getByText(/Un rocher à ouvrir/).waitFor();
  await panel.getByText(/Voir la limite/).click();
  assert.deepEqual((await record(0)).plan.slice(0,8),[11,15,22,22,26,1,360,0]);
  await shot("sortie");
  await panel.getByText(/Désigner le rocher/).click();
  assert.equal((await record(600)).plan[7],1);
  await shot("chantier");
  assert.equal((await record(322)).plan[0],1);
  const meal = await record(197);
  assert.equal(meal.plan[3],205);
  await shot("retrait");
  const before = await record(408);
  assert.equal(before.plan[3],205);
  const end = await record(1);
  assert.equal(end.plan[0],6);
  assert.ok(end.hunger > 900);
  await page.evaluate(() => window.__rimlike.actions.focusPawn(3));
  await shot("repas");
  writeFileSync(root+"jeu.json",JSON.stringify(data,null,2)+"\n");
} finally {
  await browser.close();
}
