import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { StatusBar } from "../src/ui/StatusBar";

const labels = createElement("button", null, "Nuit des étoiles");
const alarm = createElement("button", { className: "raid-status danger" }, "Tom · Hémorragie fatale");
const render = (urgent?: typeof alarm | false) => renderToStaticMarkup(createElement(StatusBar, { alarm: urgent, children: labels }));

describe("étiquettes et alertes du bas", () => {
  it("sort l’hémorragie de la rangée qui défile et la place en tête", () => {
    const [first, second, ...rest] = render(alarm).split('<div class="colony-status').slice(1);
    expect(rest).toEqual([]);
    expect(first).toContain("Hémorragie fatale");
    expect(first).not.toContain("Nuit des étoiles");
    expect(second).toContain("Nuit des étoiles");
    expect(second).not.toContain("Hémorragie");
  });

  it("n’ajoute aucune ligne sans urgence", () => {
    for (const none of [undefined, false] as const) {
      expect(render(none).split("colony-status")).toHaveLength(2);
      expect(render(none)).not.toContain("status-alarm");
    }
  });
});
