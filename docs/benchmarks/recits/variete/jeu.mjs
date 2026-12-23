import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.setDefaultTimeout(12000);
  await page.goto(process.env.URL_CAMP ?? "http://localhost:5173");
  await page.getByText("Partie solo", { exact: true }).click();
  await page.waitForFunction(() => window.__rimlike?.frame?.tick > 0);
  for (const [id, before, after] of [
    ["Desert-2-14", "La tente sans mât", "Le théâtre d’ombres"],
    ["TemperateForest-3-8", "Les ruches muettes", "Le théâtre d’ombres"],
  ]) {
    for (const [version, title] of [["avant", before], ["apres", after]]) {
      const bytes = [...readFileSync(version + "/" + id + ".bin")];
      const choice = 0;
      await page.evaluate(b => {
        const d = window.__rimlike;
        d.paused = true;
        d.loadSnapshot(new Uint8Array(b));
      }, bytes);
      await page.waitForFunction(t => window.__rimlike.frame.story[1] === t, title);
      await page.evaluate(() => { window.__rimlike.paused = true; });
      const card = page.getByLabel("Récit", { exact: true });
      const shot = name => page.screenshot({path: version + "-" + id + "-" + name + ".jpg", quality: 85});
      // Les conclusions de la nuit et du premier panier restent ouvertes au chargement.
      await page.locator("aside.first-steps:visible").first().waitFor();
      for (let i=0; i<5 && !await card.isVisible(); i++) {
        const close = page.getByRole("button", { name: "Fermer", exact: true }).first();
        if (!await close.isVisible()) break;
        await close.click();
        await page.waitForTimeout(150);
      }
      await card.getByText("Voir le lieu du dépôt").click();
      const story = await page.evaluate(() => window.__rimlike.frame.story);
      await shot("offre");
      await card.locator("button.route").nth(choice).click();
      await page.evaluate(() => window.__rimlike.rpc('step', 1));
      await page.waitForFunction(() => !!window.__rimlike.frame.story[6]);
      const result = await page.evaluate(() => window.__rimlike.frame.story[6]);
      assert(story[3 + choice].startsWith(result));
      await card.getByText("Dépôt dans", { exact: false }).waitFor();
      await shot(choice);
      await page.evaluate(() => window.__rimlike.rpc("step", 1200));
      await page.waitForFunction(() => !window.__rimlike.frame.story.length);
      const events = await page.evaluate(async () => Array.from(await window.__rimlike.rpc("events")));
      const i = events.findLastIndex((n,i) => i%4 === 2 && n === 53);
      assert(i >= 0);
      assert.equal(events[i+1] & 65535, 256 + (version === "apres" ? 10 : id.startsWith("Desert") ? 12 : 9));
      console.log(version, id, result);
    }
  }
} finally {
  await browser.close();
}
