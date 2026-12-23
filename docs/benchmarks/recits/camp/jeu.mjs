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
  for (const [id, title] of [[28, "Le coffre à double fond"], [29, "La rigole oubliée"], [30, "La doublure du lit"]]) {
    const bytes = [...readFileSync("camp-" + id + ".bin")];
    for (const choice of [0, 1]) {
      await page.evaluate(b => {
        const d = window.__rimlike;
        d.paused = true;
        d.loadSnapshot(new Uint8Array(b));
      }, bytes);
      await page.waitForFunction(t => window.__rimlike.frame.story[1] === t, title);
      await page.evaluate(() => { window.__rimlike.paused = true; });
      const card = page.getByLabel("Récit", { exact: true });
      const shot = name => page.screenshot({path: id + "-" + name + ".jpg", quality: 85});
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
      if (!choice) await shot("offre");
      await card.locator("button.route").nth(choice).click();
      await page.evaluate(() => window.__rimlike.rpc('step', 1));
      await page.waitForFunction(() => !!window.__rimlike.frame.story[6]);
      const result = await page.evaluate(() => window.__rimlike.frame.story[6]);
      assert(story[3 + choice].startsWith(result));
      await shot(choice);
      // Mesurer la variation sur le seul tick de livraison, avant rangement.
      const [kind, count] = {28: [[0, 5], [16, 2]], 29: [[13, 2], [1, 6]], 30: [[0, 6], [13, 3]]}[id][choice];
      const delta = await page.evaluate(async ([kind, x, y]) => {
        const d = window.__rimlike;
        const stock = async () => {
          const items = await d.rpc("items");
          let n = 0;
          for (let i=0; i<items.length; i+=5) {
            if (items[i+1] === kind && items[i+3] === x && items[i+4] === y) n += items[i+2];
          }
          return n;
        };
        await d.rpc("step", 1199);
        const before = await stock();
        await d.rpc("step", 1);
        return (await stock()) - before;
      }, [kind, Number(story[7]), Number(story[8])]);
      assert.equal(delta, count);
      await page.waitForFunction(() => !window.__rimlike.frame.story.length);
      const note = await page.evaluate(() => Object.values(window.__rimlike.frame.storyNotes).flat().filter(v => v.includes("Dépôt en")).at(-1));
      assert(note);
      await shot(choice + '-depot');
      console.log(id, choice, result, note);
    }
  }
} finally {
  await browser.close();
}
