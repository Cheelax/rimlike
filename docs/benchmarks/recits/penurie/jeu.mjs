import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const bytes = [...readFileSync("crates/sim/tests/fixtures/cache-v48.bin")];
const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
try {
  for (const [choice, name] of ["baies", "pierre"].entries()) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
    page.setDefaultTimeout(15000);
    page.on("pageerror", e => console.error(e));
    const shot = id => page.screenshot({path: "docs/benchmarks/recits/penurie/" + id + ".jpg", quality: 87});
    await page.goto(process.env.URL_CAMP ?? "http://localhost:5173");
    await page.getByText("Partie solo", { exact: true }).click();
    await page.waitForFunction(() => window.__rimlike?.frame?.tick > 0);
    await page.evaluate(b => {
      const d = window.__rimlike;
      d.paused = true;
      d.loadSnapshot(new Uint8Array(b));
    }, bytes);
    await page.waitForFunction(() => window.__rimlike.frame.story[1] === "La cache sous la dalle");
    await page.evaluate(() => { window.__rimlike.paused = true; });
    const card = page.getByLabel("Récit", { exact: true });
    await page.locator("aside.first-steps:visible").first().waitFor();
    for (let i=0; i<6 && !await card.isVisible(); i++) {
      const close = page.getByRole("button", { name: "Fermer", exact: true }).first();
      if (!await close.isVisible()) break;
      await close.click();
      await page.waitForTimeout(200);
    }
    await card.getByText("Voir la dalle").click();
    await page.waitForTimeout(450);
    if (!choice) await shot("offre");
    await card.locator("button.route").nth(choice).click();
    await page.evaluate(() => window.__rimlike.rpc("step", 1));
    await page.waitForFunction(() => !!window.__rimlike.frame.story[6]);
    await card.getByText(/travail restant/).waitFor();
    await shot(name);
    // Arrêter au dépôt avant que le transport ordinaire déplace la pile.
    await page.evaluate(n => window.__rimlike.rpc("step", n), choice ? 1054 : 574);
    await page.waitForFunction(() => !window.__rimlike.frame.story.length);
    const events = await page.evaluate(async () => Array.from(await window.__rimlike.rpc("events")));
    const i = events.findLastIndex((n,i) => i%4 === 2 && n === 53);
    assert(i >= 0);
    assert.equal(events[i+1], 256 * (choice+1) + 31);
    await page.keyboard.press("n");
    const result = await page.locator(".journal-panel").getByText(choice ? /15 pierres au sol/ : /2 baies au sol/).first().innerText();
    console.log(name, events[i-1], result);
    await shot(name + "-journal");
    await page.close();
  }
} finally {
  await browser.close();
}
