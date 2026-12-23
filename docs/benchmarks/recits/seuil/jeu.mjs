// Depuis la racine, avec tsx du serveur et Playwright dans target/ui.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";
import { startServer } from "../../../../apps/server/src/server.ts";
const { chromium } = createRequire(resolve("target/ui/package.json"))("playwright");
const { createServer } = await import("../../../../apps/client/node_modules/vite/dist/node/index.js");
const data = readFileSync("crates/sim/tests/fixtures/seuil-v50.bin");
const vite = await createServer({root:resolve("apps/client"),server:{host:"127.0.0.1",port:5197,strictPort:true}});
let relay, browser;
try {
  await vite.listen();
  relay = await startServer({port:0,host:"127.0.0.1",worldDayScale:1,log:()=>{},
    roomOptions:{restore:{data,tick:102147,width:48,height:48,seed:29}}});
  browser = await chromium.launch({args:["--enable-unsafe-swiftshader"]});
  for (const [choice, name] of ["bois","pierre"].entries()) {
    const pages = [];
    const shot = (page,id) => page.screenshot({path:fileURLToPath(new URL(id+".jpg",import.meta.url)),quality:88});
    const card = p => p.getByLabel("Récit",{exact:true});
    for (const player of ["Lou","Camille"]) {
      const page = await browser.newPage({viewport:{width:1440,height:900}});
      pages.push(page);
      page.on("pageerror",e=>console.error(e.message));
      page.setDefaultTimeout(18000);
      await page.goto("http://127.0.0.1:5197/?server="+relay.url+"&room="+name+"&name="+player);
      await page.waitForFunction(()=>window.__rimlike?.frame?.story?.[1]==="Les pieds au sec");
      for(let i=0;i<6 && !await card(page).isVisible();i++){
        const close=page.getByRole("button",{name:"Fermer",exact:true}).first();
        if(!await close.isVisible()) break;
        await close.click();
      }
      await card(page).getByText("Voir le seuil").click();
    }
    const [a,b]=pages;
    if(!choice) await shot(a,"offre");
    await card(pages[choice]).getByText(choice?"Daller en pierre":"Poser des planches").click();
    await pages[1-choice].waitForFunction(()=>!!window.__rimlike.frame.story[6]);
    await shot(pages[1-choice],name+"-travail");
    for (const [i,page] of pages.entries()) {
      await page.waitForFunction(()=>!window.__rimlike.frame.story.length);
      await page.keyboard.press("n");
      const result=await page.locator(".journal-panel").getByText(choice?/Dallage incombustible/:/Plancher combustible/).first().innerText();
      console.log(name,i,result);
      assert(result.includes(choice?"−3 pierres":"−2 bois"));
      await shot(page,name+"-"+i);
    }
    await a.close();
    await b.close();
  }
} finally {
  await browser?.close();
  await relay?.close();
  await vite.close();
}
