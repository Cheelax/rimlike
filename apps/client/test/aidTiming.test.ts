import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { aidClock, aidComparison, aidLapsed, aidPhrase, aidRows, aidTime, recordSent } from "../src/aidTiming";
import type { AidAim, SentChoice } from "../src/encounters";

test("un ordre de secours sans preuve d'effet se signale, même si un homonyme ou l'autre joueur a obtenu le sien", () => {
  const at = { tick: 500, shown: 0 };
  // Deux « Marie » : seule l'identité du secouriste les sépare, même avec un texte identique.
  const mine = { ...at, choice: "Marie soigne Maxime", aid: { order: 1, patient: 1, medic: 2 } };
  const other = { ...at, choice: "Marie soigne Maxime", aid: { order: 2, patient: 1, medic: 3 } };
  const cancel = { ...at, choice: aidPhrase.cancel("Luc"), aid: { order: 3, patient: 4, medic: 5, cancel: true } };
  const lost = (...sent: Parameters<typeof aidLapsed>[0][string][]) =>
    aidLapsed({ "story 1": { choice: "0", tick: 500 }, ...Object.fromEntries(sent.map((s, i) => ["aid " + i, s])) }, 621).map((s) => s.aid?.order);
  expect(aidLapsed({ a: mine }, 620)).toEqual([]);
  expect(lost(mine, other, cancel)).toEqual([1, 2, 3]);
  expect(lost(mine, { ...other, effective: true }, cancel)).toEqual([1, 3]);
  expect(lost({ ...mine, effective: true }, other, { ...cancel, effective: true })).toEqual([2]);
  // Redonné aux mêmes colons, l'ordre remplace le premier. Une annulation ne remplace pas un envoi.
  expect(lost(mine, { ...mine, aid: { ...mine.aid, order: 9 }, effective: true })).toEqual([]);
  expect(lost(mine, { ...mine, aid: { ...mine.aid, order: 9, cancel: true }, effective: true })).toEqual([1]);
});

/** Partie jouée à l'horloge contrôlée, par pas de 10 ms : le HUD lit toutes les 500 ms, une pause tombe n'importe quand. */
function game() {
  const clock = aidClock(), live: Record<number, number> = {};
  let sent: Readonly<Record<string, SentChoice>> = {}, now = 0, played = 0, hud = 1000, order = 0;
  /** 60 ticks par seconde réelle et par vitesse. */
  const tick = () => 1000 + Math.floor(played * 60 / 1000);
  const lost = () => aidLapsed(sent, hud).map((s) => s.aid!.order);
  return {
    lost,
    /** Temps réel hors pause passé à l'écran par l'avis de l'ordre `n`, en ms. */
    live: (n: number) => live[n] ?? 0,
    send: (page: string, aid: AidAim) => { sent = recordSent(sent, page, { choice: "", tick: tick(), aid: { ...aid, order: ++order } }); },
    prove: (n: number) => { sent = Object.fromEntries(Object.entries(sent).map(([k, s]) => [k, s.aid?.order === n ? { ...s, effective: true } : s])); },
    /** Avis lus à chaque passage du HUD. `speed` 0 : en pause. */
    play: (seconds: number, speed: number) => {
      const reads: number[][] = [];
      clock.hold(now, speed === 0);
      for (const end = now + Math.round(seconds * 1000); now < end;) {
        if (speed) for (const n of lost()) live[n] = (live[n] ?? 0) + 10;
        now += 10;
        played += 10 * speed;
        if (now % 500) continue;
        hud = tick();
        sent = clock.age(sent, hud, now);
        reads.push(lost());
      }
      return reads;
    },
  };
}
const marie = { patient: 1, medic: 2 }, luc = { patient: 1, medic: 3 };
const seen = (reads: unknown[][]) => reads.filter((r) => r.length).length / 2;

test("un refus à ×10 reste lisible dix secondes réelles après un retour à ×1", () => {
  const g = game();
  g.send("aid 5", marie);
  // Paraît à la première lecture (300 ticks), puis trois secondes à ×10.
  expect(g.play(3.5, 10).every((r) => r.length === 1)).toBe(true);
  expect(g.play(6.5, 1).every((r) => r.length === 1)).toBe(true);
  expect(g.play(0.5, 1)).toEqual([[]]);
});

test("un refus expiré ne revient ni en accélérant, ni en ralentissant, ni en pause", () => {
  const g = game();
  g.send("aid 5", marie);
  // 120 ticks : encore en attente du moteur, l'avis ne paraît qu'après.
  expect(seen(g.play(2, 1))).toBe(0);
  expect(seen(g.play(10, 1))).toBe(10);
  for (const speed of [1, 5, 10, 0, 10, 1]) expect(seen(g.play(20, speed))).toBe(0);
});

test("la durée ne dépend d'aucune vitesse, même changée sans arrêt", () => {
  for (const speeds of [[1], [2], [3], [5], [10], [10, 1], [1, 10], [5, 2, 10, 1, 3]]) {
    const g = game();
    g.send("aid 5", marie);
    expect(seen(Array.from({ length: 60 }, (_, i) => g.play(0.5, speeds[i % speeds.length])).flat())).toBe(10);
  }
});

test("la pause suspend l'avis sans rien retirer à ce qu'il lui reste", () => {
  const g = game();
  g.send("aid 5", marie);
  expect(seen(g.play(5, 0))).toBe(0); // ordre donné en pause : il attend la reprise
  g.play(3.5, 10);
  expect(seen(g.play(60, 0))).toBe(60);
  g.play(20, 1);
  expect(g.live(1)).toBe(10_000);
  expect(seen(g.play(20, 0))).toBe(0);
});

test("le nombre de pauses ne change pas la durée, où qu'elles tombent entre deux lectures du HUD", () => {
  for (const [run, pause] of [[0.37, 0.71], [0.5, 0.5], [0.21, 0.04], [0.49, 3.33]]) {
    for (const speed of [1, 10]) {
      for (const pauses of [0, 1, 3, 10, 20]) {
        const g = game();
        g.send("aid 5", marie);
        for (let i = 0; !g.lost().length && i < 10; i++) g.play(0.5, speed);
        for (let i = 0; i < pauses; i++) {
          g.play(run, speed);
          g.play(pause, 0);
        }
        g.play(20, speed);
        // Jamais moins de dix secondes, une seule lecture du HUD de plus en tout.
        expect(g.live(1)).toBeGreaterThanOrEqual(10_000);
        expect(g.live(1)).toBeLessThanOrEqual(10_500);
        g.play(20, 10);
        expect(g.live(1)).toBeLessThanOrEqual(10_500);
      }
    }
  }
});

test("trois refus rapprochés, séparés par des pauses : chacun ses dix secondes", () => {
  const g = game();
  for (const medic of [2, 3, 4]) {
    g.play(0.33, 0);
    g.send("aid 5", { patient: 1, medic });
    g.play(3.21, 1);
  }
  expect(g.lost()).toEqual([1, 2, 3]);
  g.play(30, 1);
  for (const n of [1, 2, 3]) {
    expect(g.live(n)).toBeGreaterThanOrEqual(10_000);
    expect(g.live(n)).toBeLessThanOrEqual(10_500);
  }
  expect(seen(g.play(30, 10))).toBe(0);
});

test("chaque refus a ses dix secondes, même donné depuis la même page", () => {
  const g = game();
  g.send("aid 5", marie);
  g.play(4.5, 10);
  g.send("aid 5", luc);
  expect(g.lost()).toEqual([1]); // le premier reste, le second attend encore le moteur
  const reads = g.play(20, 10);
  expect(reads[0]).toEqual([1, 2]);
  expect(seen(reads.map((r) => r.filter((n) => n === 1)))).toBe(5.5);
  expect(seen(reads.map((r) => r.filter((n) => n === 2)))).toBe(10);
});

test("un ordre redonné remplace le premier, qui ne revient plus", () => {
  const g = game();
  g.send("aid 5", marie);
  g.play(3, 10);
  g.send("aid 5", marie);
  expect(g.lost()).toEqual([]);
  g.prove(2);
  g.send("aid 5", luc); // même page : la preuve du deuxième n'est pas perdue
  g.prove(3);
  expect(seen(g.play(20, 1))).toBe(0);
});

test("onglet masqué : l'avis attend d'être affiché, puis son temps réel court", () => {
  const clock = aidClock();
  const sent = { "aid 5": { choice: "", tick: 0, aid: { ...marie, order: 1 } } };
  clock.age(sent, 60, 0);
  // Aucune lecture pendant une minute masquée : l'avis naît au retour.
  const back = clock.age(sent, 3660, 60_000);
  expect(aidLapsed(back, 3660)).toHaveLength(1);
  expect(aidLapsed(clock.age(back, 4260, 69_999), 4260)).toHaveLength(1);
  // Partie quittée ou rechargée : le tick repart de zéro, aucun avis d'avant ne s'affiche.
  expect(aidLapsed(back, 0)).toEqual([]);
  const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
  expect(app).toContain("if (!document.hidden) showSent(sentRef.current = aidTimer.age(sentRef.current, f.tick, now));");
  // Bouton, Espace, vitesse, pause automatique : toutes les pauses passent par la même horloge.
  expect(app.match(/bridge\.setPaused\(/g)).toHaveLength(1);
  expect(app).toContain("aidTimer.hold(performance.now(), value);");
  // Coupure, chargement, nouvelle session : les ordres suivis sont oubliés avec leurs avis.
  expect(app.match(/showSent\(sentRef\.current = \{\}\);/g)).toHaveLength(3);
});

test("les phrases de secours se lisent avec tout prénom, à voyelle, à accent ou à consonne", () => {
  for (const name of ["Antoine", "Élise", "Inès", "Hugo", "Yann", "Rosa"]) {
    const phrases = [aidPhrase.treat(name, name), aidPhrase.meet(name, name), aidPhrase.replace(name, name, name),
      aidPhrase.cancel(name), aidPhrase.finishing(name), aidPhrase.dropped(name)];
    for (const phrase of phrases) {
      expect(phrase).toContain(name);
      // Aucun mot qui devrait s'élider juste avant le prénom.
      expect(phrase).not.toMatch(new RegExp(`(^|[\\s’])(de|que|jusque|le|la|se|ne) ${name}`, "i"));
    }
  }
  expect(aidPhrase.cancel("Antoine")).toBe("annuler l’ordre donné à Antoine");
  expect(aidPhrase.replace("Rosa", "Luc", "Bo")).toBe("Rosa remplace Luc pour soigner Bo");
  // Fiche, étiquette et urgence n'écrivent plus « de » devant un prénom ; la réservation de vivres n'est pas un secours.
  const app = readFileSync(new URL("../src/App.tsx", import.meta.url), "utf8");
  expect(app).not.toMatch(/(?<!réservation )\b(de|que) (\$?\{|" \+ )stats\.names\[/);
  // L'annulation et le refus d'annuler lisent la même phrase.
  expect(app).toContain("cancel ? aidPhrase.cancel(stats.names[h.id])");
  // Une fiche donne l'heure de la partie, pas le numéro du pas.
  expect(app).not.toContain("{e.tick} ·");
});

test("la marge suit la vitesse et distingue les égalités", () => {
  expect(aidTime(90, 1)).toBe("1,5 s");
  expect(aidComparison(220, 90, 10)).toContain("0,2 s trop tard");
  expect(aidComparison(90, 90, 1)).toContain("même instant");
  expect(aidComparison(89, 90, 10)).toContain("< 0,1 s de marge");
  expect(aidComparison(undefined, 90, 1)).toContain("Aucun");
  expect(aidComparison(0xffffffff, 90, 1)).toContain("inconnu");
});

test("le titulaire précède les alternatives et chaque motif reste hors du trajet", () => {
  const rows = aidRows(Uint32Array.of(0, 60, 3, 800,
    1, 17, 0, 100, 1, 50, 110, 290, 2, 0, 4, 8, 5, 8,
    2, 0, 7, 100, 2, 0, 60, 240, 1, 4, 6, 8));
  expect(rows.map(h => [h.id, h.reason, ...h.points])).toEqual([[1, 0, 4, 8, 5, 8], [2, 4, 6, 8]]);
  const [chosen] = aidRows(Uint32Array.of(1, 61, 2, 799, 2, 17, 7, 100, 0, 0, 60, 240, 1, 6, 8));
  expect(chosen.reason).toBeUndefined();
  expect([...chosen.points]).toEqual([6, 8]);
});

test("le point de repli distingue la marche du renfort sans masquer un refus", () => {
  const [offer, refused] = aidRows(Uint32Array.of(0, 60, 5, 800, 1, 180,
    2, 12, 0, 100, 1, 50, 110, 290, 3, 1 << 8, 4, 8, 5, 8, 6, 8,
    4, 0, 7, 100, 2, 0, 60, 240, 1, 4, 6, 8));
  expect(offer.reason).toBe(0);
  expect([...offer.points.slice(offer.cover * 2)]).toEqual([5, 8, 6, 8]);
  expect([refused.cover, refused.reason]).toEqual([0, 4]);
});
