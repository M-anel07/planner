/**
 * Tests du moteur de planification et du score d'urgence.
 * Lancer : npm test   (node:test + tsx, aucune dépendance de test supplémentaire)
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { computeFreeHours, scheduleAssignments } from "../lib/scheduler";
import { calculateUrgencyScore } from "../lib/urgency";
import { normalizeHours } from "../lib/normalize";
import { diffSchedules, replan } from "../lib/planner";
import type { AssignmentWithTasks, AvailabilityRule, TimeBlock } from "../lib/types";

const TZ = 60; // Paris, heure d'hiver (UTC+1)
const H = 3_600_000;
// Lundi 9 novembre 2026, 08:00 heure de Paris.
const MONDAY_8AM = new Date("2026-11-09T07:00:00.000Z");
const everyEvening: AvailabilityRule[] = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
  weekday,
  start_time: "18:00",
  end_time: "20:00",
}));

let seq = 0;
const idFactory = () => `b${++seq}`;
const wallHour = (iso: string) => (new Date(iso).getUTCHours() + TZ / 60) % 24;
const hoursOf = (b: TimeBlock) => (Date.parse(b.ends_at) - Date.parse(b.starts_at)) / H;

function makeAssignment(
  id: string,
  deadline: string,
  taskHours: number[],
  urgency = 50,
): AssignmentWithTasks {
  return {
    id,
    title: `Devoir ${id}`,
    course: null,
    deadline,
    status: "todo",
    ai_hours: taskHours.reduce((s, h) => s + h, 0),
    user_hours: null,
    complexity: "medium",
    priority: 3,
    confidence: 0.7,
    ai_rationale: "",
    urgency_score: urgency,
    feasible: true,
    created_at: MONDAY_8AM.toISOString(),
    tasks: taskHours.map((hours, i) => ({
      id: `${id}-t${i + 1}`,
      assignment_id: id,
      position: i + 1,
      title: `Tâche ${i + 1}`,
      hours,
      status: "todo",
    })),
  };
}

const run = (assignments: AssignmentWithTasks[], extra: Partial<Parameters<typeof scheduleAssignments>[0]> = {}) =>
  scheduleAssignments({
    assignments,
    rules: everyEvening,
    from: MONDAY_8AM,
    options: { tzOffsetMinutes: TZ, idFactory },
    ...extra,
  });

/* ----------------------------- urgency ----------------------------- */

test("urgence : formule exacte", () => {
  // pression 4/8 = 0.5 → 0.55*0.5/1.5 ; proximité 1-7/14 = 0.5 → 0.30*0.5 ; priorité (3-1)/4 = 0.5 → 0.15*0.5
  const r = calculateUrgencyScore({
    remainingHours: 4,
    freeHoursBeforeDeadline: 8,
    deadline: new Date(MONDAY_8AM.getTime() + 7 * 24 * H),
    priority: 3,
    now: MONDAY_8AM,
  });
  assert.equal(r.score, Math.round(100 * (0.55 * (0.5 / 1.5) + 0.3 * 0.5 + 0.15 * 0.5)));
  assert.equal(r.feasible, true);
});

test("urgence : pression plafonnée, bornes 0..100, infaisable", () => {
  const r = calculateUrgencyScore({
    remainingHours: 50,
    freeHoursBeforeDeadline: 2,
    deadline: MONDAY_8AM,
    priority: 5,
    now: MONDAY_8AM,
  });
  assert.equal(r.score, 100);
  assert.equal(r.feasible, false);
  const low = calculateUrgencyScore({
    remainingHours: 0,
    freeHoursBeforeDeadline: 10,
    deadline: new Date(MONDAY_8AM.getTime() + 60 * 24 * H),
    priority: 1,
    now: MONDAY_8AM,
  });
  assert.equal(low.score, 0);
});

/* ---------------------------- normalize ---------------------------- */

test("normalisation : la somme des sous-tâches égale l'estimation", () => {
  const out = normalizeHours([{ hours: 1 }, { hours: 1 }, { hours: 1 }], 10);
  assert.equal(out.reduce((s, x) => s + x.hours, 0), 10);
  out.forEach((x) => assert.equal(x.hours % 0.25, 0));
});

/* ---------------------------- scheduler ---------------------------- */

test("place toutes les heures dans les disponibilités, sessions ≤ 2h", () => {
  const a = makeAssignment("A", "2026-11-16T22:59:00.000Z", [1.5, 3, 1]); // dim 23:59
  const r = run([a]);
  assert.equal(r.hasConflicts, false);
  const total = r.blocks.reduce((s, b) => s + hoursOf(b), 0);
  assert.equal(total, 5.5);
  for (const b of r.blocks) {
    assert.ok(hoursOf(b) <= 2, "session > 2h");
    assert.ok(wallHour(b.starts_at) >= 18 && wallHour(b.ends_at) <= 20, "hors disponibilité");
  }
  // La sous-tâche de 1.5h tient en un seul bloc de 1.5h.
  const t1 = r.blocks.filter((b) => b.task_id === "A-t1");
  assert.equal(t1.length, 1);
  assert.equal(hoursOf(t1[0]), 1.5);
});

test("respecte l'ordre des sous-tâches", () => {
  const r = run([makeAssignment("A", "2026-11-16T22:59:00.000Z", [2, 2, 2])]);
  const lastEnd = (task: string) => Math.max(...r.blocks.filter((b) => b.task_id === task).map((b) => Date.parse(b.ends_at)));
  const firstStart = (task: string) => Math.min(...r.blocks.filter((b) => b.task_id === task).map((b) => Date.parse(b.starts_at)));
  assert.ok(lastEnd("A-t1") <= firstStart("A-t2"));
  assert.ok(lastEnd("A-t2") <= firstStart("A-t3"));
});

test("marge de 12h : rien dans les 12h précédant la deadline", () => {
  const deadline = "2026-11-12T07:00:00.000Z"; // jeudi 08:00 → limite mercredi 20:00
  const r = run([makeAssignment("A", deadline, [6])]);
  for (const b of r.blocks) assert.ok(Date.parse(b.ends_at) <= Date.parse(deadline) - 12 * H);
  // lun, mar, mer soir = 6h disponibles → faisable pile.
  assert.equal(r.hasConflicts, false);
});

test("lissage : un devoir de 4h sur 7 soirs n'est pas tassé la veille", () => {
  const r = run([makeAssignment("A", "2026-11-16T22:59:00.000Z", [4])]);
  const days = new Set(r.blocks.map((b) => new Date(Date.parse(b.starts_at) + TZ * 60_000).getUTCDate()));
  assert.ok(days.size >= 4, `attendu ≥ 4 jours, obtenu ${days.size}`);
  for (const b of r.blocks) assert.ok(hoursOf(b) <= 1, "plafond quotidien dépassé");
});

test("priorité à l'urgence la plus forte", () => {
  // Deux devoirs qui se disputent les 2 seuls soirs disponibles.
  const urgent = makeAssignment("U", "2026-11-11T22:59:00.000Z", [4], 90);
  const calm = makeAssignment("C", "2026-11-11T22:59:00.000Z", [4], 20);
  const r = run([calm, urgent]);
  assert.deepEqual(r.infeasible.map((x) => x.assignment_id), ["C"]);
  assert.equal(r.reports.find((x) => x.assignment_id === "U")!.scheduled_hours, 4);
});

test("infaisable : signale les heures non placées", () => {
  const r = run([makeAssignment("A", "2026-11-10T22:59:00.000Z", [10])]);
  assert.equal(r.hasConflicts, true);
  // Deadline mardi 23:59 → limite mardi 11:59 : seul lundi soir (2h) est utilisable.
  assert.equal(r.infeasible[0].unscheduled_hours, 8);
});

test("conserve les blocs done et locked, ne les écrase pas", () => {
  const a = makeAssignment("A", "2026-11-16T22:59:00.000Z", [2, 2]);
  const done: TimeBlock = {
    id: "done1", user_id: "u", task_id: "A-t1",
    starts_at: "2026-11-09T17:00:00.000Z", ends_at: "2026-11-09T19:00:00.000Z", // lun 18-20
    status: "done", locked: false,
  };
  const locked: TimeBlock = {
    id: "lock1", user_id: "u", task_id: "A-t2",
    starts_at: "2026-11-10T17:00:00.000Z", ends_at: "2026-11-10T18:00:00.000Z", // mar 18-19
    status: "planned", locked: true,
  };
  const r = run([a], { existingBlocks: [done, locked] });
  assert.ok(r.blocks.some((b) => b.id === "done1"));
  assert.ok(r.blocks.some((b) => b.id === "lock1"));
  // t1 entièrement fait → aucun nouveau bloc ; t2 : reste 1h.
  assert.equal(r.newBlocks.filter((b) => b.task_id === "A-t1").length, 0);
  assert.equal(r.newBlocks.filter((b) => b.task_id === "A-t2").reduce((s, b) => s + hoursOf(b), 0), 1);
  // Aucun chevauchement.
  const sorted = [...r.blocks].sort((x, y) => Date.parse(x.starts_at) - Date.parse(y.starts_at));
  for (let i = 1; i < sorted.length; i++) assert.ok(Date.parse(sorted[i].starts_at) >= Date.parse(sorted[i - 1].ends_at));
});

test("exceptions : une soirée bloquée n'est pas utilisée", () => {
  const r = run([makeAssignment("A", "2026-11-16T22:59:00.000Z", [6])], {
    exceptions: [{ starts_at: "2026-11-09T00:00:00.000Z", ends_at: "2026-11-11T00:00:00.000Z" }],
  });
  for (const b of r.blocks) assert.ok(Date.parse(b.starts_at) >= Date.parse("2026-11-11T00:00:00.000Z"));
});

test("heures libres : 2h × 7 soirs", () => {
  const free = computeFreeHours(everyEvening, [], MONDAY_8AM, new Date("2026-11-16T07:00:00.000Z"), TZ);
  assert.equal(free, 14);
});

test("recalcul après session sautée : les heures sont replanifiées", () => {
  const a = makeAssignment("A", "2026-11-16T22:59:00.000Z", [3]);
  const { tasks, ...assignment } = a;
  const first = replan({ assignments: [assignment], tasks, blocks: [], rules: everyEvening, exceptions: [] }, MONDAY_8AM, TZ);
  const skipped = first.blocks.map((b, i) => (i === 0 ? { ...b, status: "skipped" as const } : b));
  // On recalcule le lendemain matin : la session de lundi est passée et sautée.
  const tuesday = new Date(MONDAY_8AM.getTime() + 24 * H);
  const second = replan({ assignments: first.assignments, tasks, blocks: skipped, rules: everyEvening, exceptions: [] }, tuesday, TZ);
  const total = second.blocks.reduce((s, b) => s + hoursOf(b), 0);
  assert.equal(total, 3);
  assert.ok(second.blocks.every((b) => Date.parse(b.starts_at) >= tuesday.getTime()));
  const diff = diffSchedules(skipped, second.blocks, second.result);
  assert.ok(diff.moved > 0);
  assert.equal(diff.atRisk.length, 0);
});
