/**
 * Tests : événements saisis à la main, durée choisie, échéance au mois.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildExportEvents } from "../lib/calendar-export";
import { expandEvents, type ManualEvent } from "../lib/events";
import { autoReplan, EMPTY_STATE, type AppState } from "../lib/state";
import { merge, stamp, toSnapshot } from "../lib/sync/merge";
import { endOfMonth, manualTask } from "../lib/tasks";

const NOW = new Date(2026, 10, 9, 8, 0); // lundi 9 novembre, heure locale
const rules = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, start_time: "18:00", end_time: "20:00" }));

const event: ManualEvent = { id: "e", title: "Sport", date: "2026-11-09", start: "18:00", end: "20:00", weekly: false };

function withTask(deadline: Date | null): AppState {
  const { assignment, tasks } = manualTask(
    { title: "Ménage", deadline: deadline?.toISOString() ?? null, course: null, description: null },
    1,
    "m",
    NOW,
  );
  return { ...EMPTY_STATE, rules, assignments: [assignment], tasks };
}

test("événement : répétition hebdomadaire, date retirée et date de fin", () => {
  const out = expandEvents([{ ...event, weekly: true, until: "2026-11-30", skip: ["2026-11-16"] }], NOW);
  assert.deepEqual(out.map((e) => e.id), ["e|2026-11-09", "e|2026-11-23", "e|2026-11-30"]);
  assert.ok(out.every((e) => new Date(e.starts_at).getHours() === 18));
});

test("événement : aucune tâche n'est placée dessus", () => {
  const s = autoReplan({ ...withTask(new Date(2026, 10, 12, 23, 0)), events: [event] }, NOW);
  assert.equal(s.courses.length, 1);
  assert.ok(s.blocks.length > 0);
  assert.ok(s.blocks.every((b) => b.starts_at >= s.courses[0].ends_at));
});

test("événement : ajouté sur un appareil, supprimé ensuite, synchronisé dans les deux cas", () => {
  const added = stamp(EMPTY_STATE, { ...EMPTY_STATE, events: [event] }, new Date(2026, 10, 9, 9));
  assert.equal(merge(EMPTY_STATE, toSnapshot(added)).events.length, 1);
  const removed = stamp(added, { ...added, events: [] }, new Date(2026, 10, 9, 10));
  assert.equal(merge(added, toSnapshot(removed)).events.length, 0);
});

test("durée choisie : une seule étape de cette durée, planifiée en entier", () => {
  const s = autoReplan(withTask(new Date(2026, 10, 12, 23, 0)), NOW);
  const minutes = s.blocks.reduce((n, b) => n + (Date.parse(b.ends_at) - Date.parse(b.starts_at)) / 60_000, 0);
  assert.equal(minutes, 60);
});

test("échéance au mois : fin du mois, sans événement d'échéance sur le téléphone", () => {
  const end = new Date(endOfMonth("2027-04"));
  assert.deepEqual([end.getFullYear(), end.getMonth(), end.getDate()], [2027, 3, 30]);
  const base = withTask(end);
  const s = autoReplan({ ...base, assignments: base.assignments.map((a) => ({ ...a, month_only: true })) }, NOW);
  assert.ok(s.assignments[0].feasible);
  assert.ok(buildExportEvents(s).every((e) => !e.uid.startsWith("deadline-")));
});

test("échéance lointaine : rien n'est placé avant les deux semaines qui précèdent", () => {
  const due = new Date(2027, 1, 15, 23, 59);
  const s = autoReplan(withTask(due), NOW);
  assert.ok(s.blocks.length > 0);
  assert.ok(s.blocks.every((b) => Date.parse(b.starts_at) >= due.getTime() - 15 * 86_400_000));
});

test("échéance lointaine : commence plus tôt si la période est entièrement occupée", () => {
  const due = new Date(2026, 11, 20, 23, 59);
  const busy = { starts_at: new Date(2026, 11, 1).toISOString(), ends_at: due.toISOString() };
  const s = autoReplan({ ...withTask(due), exceptions: [busy] }, NOW);
  assert.ok(s.blocks.length > 0);
  assert.ok(s.assignments[0].feasible);
});
