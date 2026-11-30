/**
 * Tests : fusion entre deux appareils, chiffrement, report et replanification automatique.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { autoReplan, EMPTY_STATE, postpone, restoreState, type AppState } from "../lib/state";
import { decrypt, deriveKeys, encrypt, generateCode, parseCode } from "../lib/sync/crypto";
import { canonical, merge, stamp, toSnapshot } from "../lib/sync/merge";
import type { Assignment, Task } from "../lib/types";

const at = (n: number) => new Date(Date.UTC(2026, 10, 1, 0, n));

const assignment = (id: string, title = id): Assignment => ({
  id,
  title,
  course: null,
  deadline: "2026-11-20T22:00:00.000Z",
  status: "todo",
  ai_hours: 2,
  user_hours: null,
  complexity: "low",
  priority: 3,
  confidence: 0.5,
  ai_rationale: "",
  urgency_score: 10,
  feasible: true,
  created_at: at(0).toISOString(),
});
const step = (id: string): Task => ({ id: `${id}-1`, assignment_id: id, position: 1, title: "Faire", hours: 2, status: "todo" });

const add = (s: AppState, id: string, minute: number) =>
  stamp(s, { ...s, assignments: [...s.assignments, assignment(id)], tasks: [...s.tasks, step(id)] }, at(minute));
const rename = (s: AppState, id: string, title: string, minute: number) =>
  stamp(s, { ...s, assignments: s.assignments.map((a) => (a.id === id ? { ...a, title } : a)) }, at(minute));
const remove = (s: AppState, id: string, minute: number) =>
  stamp(
    s,
    { ...s, assignments: s.assignments.filter((a) => a.id !== id), tasks: s.tasks.filter((t) => t.assignment_id !== id) },
    at(minute),
  );
const titles = (s: AppState) => s.assignments.map((a) => a.title).sort();
const exchange = (a: AppState, b: AppState) => merge(a, toSnapshot(b));

test("synchro : les ajouts faits sur chaque appareil sont réunis, des deux côtés", () => {
  const phone = add(EMPTY_STATE, "A", 1);
  const computer = add(EMPTY_STATE, "B", 2);
  assert.deepEqual(titles(exchange(phone, computer)), ["A", "B"]);
  assert.equal(canonical(toSnapshot(exchange(phone, computer))), canonical(toSnapshot(exchange(computer, phone))));
});

test("synchro : la modification la plus récente gagne", () => {
  const base = add(EMPTY_STATE, "A", 1);
  const older = rename(base, "A", "ancien", 2);
  const newer = rename(base, "A", "récent", 3);
  assert.deepEqual(titles(exchange(older, newer)), ["récent"]);
  assert.deepEqual(titles(exchange(newer, older)), ["récent"]);
});

test("synchro : une suppression se propage, sauf si la tâche a été modifiée après", () => {
  const base = add(EMPTY_STATE, "A", 1);
  const removed = remove(base, "A", 3);
  assert.deepEqual(titles(exchange(base, removed)), []);
  assert.deepEqual(titles(exchange(removed, base)), []);
  const edited = rename(base, "A", "reprise", 4);
  assert.deepEqual(titles(exchange(removed, edited)), ["reprise"]);
});

test("synchro : les réglages les plus récents sont repris", () => {
  const phone = stamp(EMPTY_STATE, { ...EMPTY_STATE, rules: [] }, at(5));
  assert.deepEqual(exchange(EMPTY_STATE, phone).rules, []);
  assert.deepEqual(exchange(phone, EMPTY_STATE).rules, []);
});

test("synchro : un recalcul du planning ne compte pas comme une modification", () => {
  const s = add(EMPTY_STATE, "A", 1);
  const replanned = autoReplan(s, at(10));
  assert.ok(replanned.blocks.length > 0);
  assert.equal(canonical(toSnapshot(replanned)), canonical(toSnapshot(s)));
});

test("chiffrement : aller-retour, et un autre code ne lit rien", async () => {
  const code = generateCode();
  assert.equal(parseCode(code.toLowerCase().replace(/-/g, " ")), code);
  assert.equal(parseCode("1234"), null);
  const mine = await deriveKeys(code);
  const payload = await encrypt(mine.key, "secret é");
  assert.ok(!payload.includes("secret"));
  assert.equal(await decrypt(mine.key, payload), "secret é");
  const other = await deriveKeys(generateCode());
  assert.notEqual(other.id, mine.id);
  await assert.rejects(decrypt(other.key, payload));
});

test("reporter : le travail est replacé ailleurs", () => {
  const planned = autoReplan(add(EMPTY_STATE, "A", 1), at(10));
  const first = planned.blocks[0];
  const after = autoReplan(postpone(planned, [first.id], at(10)), at(10));
  assert.ok(after.blocks.length > 0);
  assert.ok(after.blocks.every((b) => b.starts_at >= first.ends_at || b.ends_at <= first.starts_at));
});

test("replanification : une session du jour déjà commencée reste en place", () => {
  const planned = autoReplan(add(EMPTY_STATE, "A", 1), at(10));
  const first = planned.blocks[0];
  const later = autoReplan(planned, new Date(Date.parse(first.starts_at) + 30 * 60_000));
  assert.ok(later.blocks.some((b) => b.id === first.id && !b.locked));
});

test("anciennes données : les documents joints rejoignent la consigne", () => {
  const s = restoreState({
    assignments: [{ ...assignment("A"), description: "consigne", documents: [{ name: "sujet.md", markdown: "texte" }] }],
  });
  assert.equal(s.assignments[0].description, "consigne\n\n# sujet.md\ntexte");
  assert.ok(!("documents" in s.assignments[0]));
});
