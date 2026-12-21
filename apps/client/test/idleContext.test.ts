import { expect, it } from "vitest";
import { idleContext } from "../src/idleContext";
import { JOB_LABELS } from "../src/render/terrain";

const one = { id: 1, job: JOB_LABELS[0], downed: false, sleeping: false };
const two = { ...one, id: 2 };

it("compte les colons inactifs sans promettre une rencontre", () => {
  expect(idleContext(1, [one, two], 0)?.label).toBe("2 colons sans tâche");
  for (const other of [{ ...two, job: JOB_LABELS[4] }, { ...two, downed: true }, { ...two, sleeping: true }]) {
    expect(idleContext(1, [one, other], 0)?.label).toBe("seul sans tâche");
    expect(idleContext(2, [one, other], 0)).toBeNull();
  }
  expect(idleContext(99, [one, two], 0)).toBeNull();
});

it("affiche la posture de défense plutôt que le nombre de colons inactifs", () => {
  expect(idleContext(1, [one, two], 1)?.label).toBe("défense à la porte");
  expect(idleContext(1, [one, two], 2)?.label).toBe("veille à l’abri");
});
