/**
 * Tests : tâches sans date et disposition des événements simultanés.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildExportEvents } from "../lib/calendar-export";
import { inLanes } from "../lib/lanes";
import { replan } from "../lib/planner";
import { compareByPriority } from "../lib/scheduler";
import type { Assignment, AvailabilityRule, Task } from "../lib/types";

const NOW = new Date("2026-11-09T07:00:00.000Z");
const evenings: AvailabilityRule[] = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, start_time: "18:00", end_time: "21:00" }));

const make = (id: string, deadline: string | null, hours: number): [Assignment, Task] => [
  {
    id,
    title: id,
    course: null,
    deadline,
    status: "todo",
    ai_hours: hours,
    user_hours: null,
    complexity: "low",
    priority: 3,
    confidence: 0.5,
    ai_rationale: "",
    urgency_score: 0,
    feasible: true,
    created_at: NOW.toISOString(),
  },
  { id: `${id}-1`, assignment_id: id, position: 1, title: "Faire", hours, status: "todo" },
];

const plan = (...list: [Assignment, Task][]) =>
  replan(
    { assignments: list.map((l) => l[0]), tasks: list.map((l) => l[1]), blocks: [], rules: evenings, exceptions: [] },
    NOW,
    60,
  );

const minutes = (b: { starts_at: string; ends_at: string }) => (Date.parse(b.ends_at) - Date.parse(b.starts_at)) / 60_000;

test("sans date : planifiée dès que possible, 2 h par jour au plus", () => {
  const out = plan(make("libre", null, 5));
  assert.equal(out.blocks.reduce((s, b) => s + minutes(b), 0), 300);
  assert.equal(out.blocks[0].starts_at.slice(0, 10), "2026-11-09");
  const perDay = new Map<string, number>();
  for (const b of out.blocks) perDay.set(b.starts_at.slice(0, 10), (perDay.get(b.starts_at.slice(0, 10)) ?? 0) + minutes(b));
  assert.ok([...perDay.values()].every((m) => m <= 120));
});

test("sans date : passe après les tâches datées et n'est jamais en retard", () => {
  const dated = make("datée", "2026-11-12T22:00:00.000Z", 2);
  const free = make("libre", null, 100);
  assert.ok(compareByPriority(dated[0], free[0]) < 0);
  const out = plan(free, dated);
  assert.equal(out.blocks[0].task_id, "datée-1");
  assert.equal(out.result.infeasible.length, 0);
  assert.ok(out.assignments.every((a) => a.feasible));
});

test("sans date : pas d'événement d'échéance dans le calendrier du téléphone", () => {
  const [a, t] = make("libre", null, 1);
  const out = plan([a, t]);
  const events = buildExportEvents({ assignments: out.assignments, tasks: [t], blocks: out.blocks });
  assert.equal(events.length, 1);
  assert.ok(events[0].uid.startsWith("session-"));
});

test("semaine : les événements simultanés sont placés côte à côte", () => {
  const ev = (from: number, to: number) => ({
    starts_at: `2026-11-09T${String(from).padStart(2, "0")}:00:00Z`,
    ends_at: `2026-11-09T${String(to).padStart(2, "0")}:00:00Z`,
  });
  const out = inLanes([ev(9, 11), ev(10, 12), ev(11, 13), ev(14, 15)]);
  assert.deepEqual(out.map((o) => [o.lane, o.lanes]), [[0, 2], [1, 2], [0, 2], [0, 1]]);
});
