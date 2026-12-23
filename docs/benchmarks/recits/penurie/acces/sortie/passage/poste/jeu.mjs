import { chromium } from "../../../../../../../../target/browser/node_modules/playwright/index.mjs";
import { readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";

const root=fileURLToPath(new URL(".",import.meta.url));
const bytes=[...readFileSync("crates/sim/tests/fixtures/bench-v48.bin")];
const browser=await chromium.launch({args:["--enable-unsafe-swiftshader"]});
const results=[];
try {
  for (const [speed,delay] of [[1,1800],[10,1500],[10,350]]) {
    const page=await browser.newPage({viewport:{width:1440,height:940}});
    page.setDefaultTimeout(18000);
    page.on("pageerror",e=>console.error(e));
    await page.goto("http://localhost:5278");
    await page.getByText("Partie solo",{exact:true}).click();
    await page.waitForFunction(()=>window.__rimlike?.frame?.tick>0);
    await page.getByRole("button",{name:"Vitesse ×"+speed,exact:true}).click();
    await page.evaluate(b=>{
      const d=window.__rimlike;
      d.loadSnapshot(new Uint8Array(b));
    },bytes);
    const button=page.getByRole("button",{name:/Finir depuis/});
    await button.waitFor();
    const start=performance.now();
    const name="x"+speed+"-"+delay;
    const shot=phase=>page.screenshot({path:root+name+"-"+phase+".jpg",quality:86});
    const state=()=>page.evaluate(()=>{
      const d=window.__rimlike;
      const p=d.frame.pawns;
      return {tick:d.frame.tick,speed:d.speed,paused:d.paused,leo:[p[25]>>8,p[26]>>8,p[31]],risk:[...d.frame.passageRisks]};
    });
    const first=await state();
    if(speed===1) { await page.getByText(/Voir la dernière issue/).click(); await page.waitForTimeout(500); }
    const box=await button.boundingBox();
    if(delay>=1000) await shot("alerte");
    await page.waitForTimeout(Math.max(0,delay-(performance.now()-start)));
    const before=await state();
    const clicked=await button.isVisible();
    const elapsed=Math.round(performance.now()-start);
    if(clicked && box) await page.mouse.click(box.x+box.width/2,box.y+box.height/2);
    const after=await state();
    await page.waitForFunction(()=>window.__rimlike.frame.tick>=94470);
    const final=await state();
    await shot("fin");
    const result={name,elapsed,clicked,first,before,after,final};
    console.log(result);
    results.push(result);
    assert([first,before,after,final].every(s=>!s.paused && s.speed===speed));
    await page.close();
  }
} finally {
  writeFileSync(root+"jeu.json",JSON.stringify(results,null,2)+"\n");
  await browser.close();
}
