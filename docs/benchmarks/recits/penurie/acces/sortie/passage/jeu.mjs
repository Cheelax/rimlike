import { chromium } from "../../../../../../../target/browser/node_modules/playwright/index.mjs";
import { readFileSync,writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
const root=fileURLToPath(new URL(".",import.meta.url));
const bytes=[...readFileSync("crates/sim/tests/fixtures/bench-v48.bin")];
const browser=await chromium.launch({args:["--enable-unsafe-swiftshader"]});
const data=[];
try {
  for (const cancel of [false,true]) {
    const page=await browser.newPage({viewport:{width:1440,height:940}});
    page.setDefaultTimeout(15000);
    page.on("pageerror",e=>console.error(e));
    await page.goto("http://localhost:5278");
    await page.getByText("Partie solo",{exact:true}).click();
    await page.waitForFunction(()=>window.__rimlike?.frame?.tick>0);
    await page.evaluate(b=>{
      const d=window.__rimlike;
      d.paused=true;
      d.loadSnapshot(new Uint8Array(b));
    },bytes);
    await page.waitForFunction(()=>window.__rimlike.frame.tick===94020);
    const risk=page.locator(".passage-risk");
    await risk.getByText(/Voir la dernière issue/).click();
    const shot=async name=>{
      await page.waitForTimeout(650);
      await page.screenshot({path:root+name+".jpg",quality:88});
    };
    async function record(n){
      const row=await page.evaluate(async ticks=>{
        const d=window.__rimlike;
        if(ticks) await d.rpc("step",ticks);
        const p=await d.rpc("pawns");
        const {plan}=await d.rpc("mealReview",3);
        return {tick:await d.rpc("tick"),x:p[25]>>8,y:p[26]>>8,hunger:p[28],job:p[31],plan:[...plan],risk:[...d.frame.passageRisks]};
      },n);
      data.push({cancel,...row});
      console.log(cancel,row.tick,row.x,row.y,row.hunger,row.job,row.plan[0]);
      return row;
    }
    assert.equal((await record(0)).risk[1],240);
    if(cancel) await risk.getByText("Annuler ce chantier").click();
    else await shot("alerte");
    await record(12);
    const placed=await record(369);
    await risk.waitFor({state:"detached"});
    assert.equal(placed.x===15,!cancel);
    await shot(cancel?"libre":"ferme");
    const before=await record(103780-94401);
    const after=await record(1);
    assert.equal(after.hunger>before.hunger,cancel);
    if(cancel) assert.deepEqual([after.x,after.y,after.hunger],[23,29,1000]);
    else assert.equal((await record(2620)).plan[0],11);
    await page.evaluate(()=>{const d=window.__rimlike;d.actions.selectPawn(3);d.actions.focusPawn(3)});
    await shot(cancel?"repas":"isole");
    await page.close();
  }
  writeFileSync(root+"jeu.json",JSON.stringify(data,null,2)+"\n");
} finally { await browser.close(); }
