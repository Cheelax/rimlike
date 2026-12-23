// Deux joueurs, uniquement les commandes de l’interface.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { startServer } from "../../../../apps/server/src/server.ts";
const { chromium } = createRequire(resolve("target/ui/package.json"))("playwright");
const { createServer } = await import("../../../../apps/client/node_modules/vite/dist/node/index.js");
const data = readFileSync("crates/sim/tests/fixtures/pierre-v50.bin");
const vite = await createServer({root:resolve("apps/client"),server:{host:"127.0.0.1",port:5197,strictPort:true}});
let relay, browser;
try {
  await vite.listen();
  relay = await startServer({port:0,host:"127.0.0.1",worldDayScale:1,log:()=>{},
    roomOptions:{restore:{data,tick:46201,width:48,height:48,seed:24}}});
  browser = await chromium.launch({args:["--enable-unsafe-swiftshader"]});
  const pages = [];
  const shot = (page,id) => page.screenshot({path:fileURLToPath(new URL(id+".jpg",import.meta.url)),quality:88});
  const card = p => p.getByLabel("Récit",{exact:true});
  for (const player of ["Lou","Camille"]) {
    const page = await browser.newPage({viewport:{width:1440,height:960}});
    pages.push(page);
    page.on("pageerror", e => console.error(e.message));
    page.setDefaultTimeout(25000);
    await page.goto("http://127.0.0.1:5197/?server="+relay.url+"&room=pierre&name="+player);
    await page.waitForFunction(()=>window.__rimlike?.frame?.story?.[1]==="Les pieds au sec");
    for(let i=0;i<6 && !await card(page).isVisible();i++){
      const close=page.getByRole("button",{name:"Fermer",exact:true}).first();
      if(!await close.isVisible()) break;
      await close.click();
    }
  }
  const [a,b]=pages;
  await card(a).getByText(/Reporter le dallage/).click();
  await b.waitForFunction(()=>window.__rimlike.frame.deferredPaving.length>0);
  await b.getByRole("button",{name:/Seuil ·/}).click();
  await shot(b,"report");
  for (const [page,tool] of [[a,"Miner"],[b,"Stockage"]]) {
    await card(page).getByText("Viser avec "+tool).click();
    assert.deepEqual(await page.evaluate(()=>window.__rimlike.renderer.pickTile(720,480)),{x:21,y:27});
    await page.mouse.move(720,480);
    if (tool==="Stockage") await shot(page,tool);
    await page.mouse.click(720,480);
    await page.keyboard.press("Escape");
  }
  await card(a).getByText("Voir le seuil").click();
  await card(a).getByText("Daller en pierre").click();
  await b.waitForFunction(()=>!!window.__rimlike.frame.deferredPaving[6]);
  await card(b).getByText("Voir le seuil").click();
  await shot(b,"travail");
  for (const [i,page] of pages.entries()) {
    await page.waitForFunction(()=>!window.__rimlike.frame.deferredPaving.length);
    await page.keyboard.press("n");
    const result=await page.locator(".journal-panel").getByText(/Dallage incombustible/).first().innerText();
    console.log(i,result);
    assert(result.includes("−3 pierres"));
    if(i===0) await shot(page,"journal");
  }
} finally {
  await browser?.close();
  await relay?.close();
  await vite.close();
}
