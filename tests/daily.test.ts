/**
 * Tests : événements saisis à la main, tâches répétitives, durée choisie, échéance au mois.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildExportEvents } from "../lib/calendar-export";
import { expandEvents, type ManualEvent } from "../lib/events";
import { autoReplan, EMPTY_STATE, type AppState } from "../lib/state";
import { merge, stamp, toSnapshot } from "../lib/sync/merge";
import { endOfMonth, manualTask, settleRepeat, shiftDate } from "../lib/tasks";
import type { Repeat } from "../lib/types";

const NOW = new Date(2026, 10, 9, 8, 0); // lundi 9 novembre, heure locale
const rules = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, start_time: "18:00", end_time: "20:00" }));

const event: ManualEvent = { id: "e", title: "Sport", date: "2026-11-09", start: "18:00", end: "20:00", weekly: false };

function withTask(deadline: Date | null, repeat: Repeat | null = null): AppState {
  const { assignment, tasks } = manualTask(
    { title: "Ménage", deadline: deadline?.toISOString() ?? null, course: null, description: null },
    1,
    "m",
    NOW,
  );
  return { ...EMPTY_STATE, rules, assignments: [{ ...assignment, repeat }], tasks };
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

test("répétition : terminer crée la suivante, une seule fois, planifiée après la période", () => {
  const due = new Date(2026, 10, 12, 23, 0);
  const base = withTask(due, "weekly");
  const twice = settleRepeat(settleRepeat(base, "m", NOW, true), "m", NOW, true);
  assert.equal(twice.assignments.length, 2);
  const next = twice.assignments[1];
  assert.equal(new Date(next.deadline!).getDate(), 19);
  assert.equal(next.status, "todo");
  const planned = autoReplan(twice, NOW);
  assert.ok(planned.blocks.length > 0);
  assert.ok(planned.blocks.every((b) => Date.parse(b.starts_at) >= due.getTime()));
});

test("répétition : tout le temps fait suffit, et annuler retire la suivante", () => {
  const planned = autoReplan(withTask(new Date(2026, 10, 12, 23, 0), "weekly"), NOW);
  const checked: AppState = { ...planned, blocks: planned.blocks.map((b) => ({ ...b, status: "done" })) };
  const done = settleRepeat(checked, "m", NOW);
  assert.equal(done.assignments[0].status, "done");
  assert.equal(done.assignments.length, 2);
  const undone = settleRepeat({ ...done, blocks: done.blocks.map((b) => ({ ...b, status: "planned" })) }, "m", NOW);
  assert.equal(undone.assignments.length, 1);
  assert.equal(undone.assignments[0].status, "todo");
  // « Rouvrir » retire aussi la suivante, même si le temps avait été fait.
  assert.equal(settleRepeat(done, "m", NOW, false).assignments.length, 1);
});

test("répétition mensuelle : fin de mois respectée", () => {
  const feb = shiftDate(new Date(2027, 0, 31, 18, 0), "monthly");
  assert.deepEqual([feb.getMonth(), feb.getDate()], [1, 28]);
});

test("échéance au mois : fin du mois, sans événement d'échéance sur le téléphone", () => {
  const end = new Date(endOfMonth("2027-04"));
  assert.deepEqual([end.getFullYear(), end.getMonth(), end.getDate()], [2027, 3, 30]);
  const base = withTask(end);
  const s = autoReplan({ ...base, assignments: base.assignments.map((a) => ({ ...a, month_only: true })) }, NOW);
  assert.ok(s.assignments[0].feasible);
  assert.ok(buildExportEvents(s).every((e) => !e.uid.startsWith("deadline-")));
});
