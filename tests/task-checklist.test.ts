/**
 * Tests : étapes cochées (temps déduit, sessions libérées, correction ±30 %).
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { doneHoursByAssignment, replan, rescaleOpenTasks, setTaskDone, type PlannerState } from "../lib/planner";
import type { Assignment, Task, TimeBlock } from "../lib/types";

const TZ = 60;
const MONDAY_8AM = new Date("2026-11-09T07:00:00.000Z");

const assignment: Assignment = {
  id: "A",
  title: "Maquette Figma",
  course: null,
  deadline: "2026-11-20T22:59:00.000Z",
  status: "todo",
  ai_hours: 6,
  user_hours: null,
  complexity: "medium",
  priority: 3,
  confidence: 0.8,
  ai_rationale: "",
  urgency_score: 50,
  feasible: true,
  created_at: MONDAY_8AM.toISOString(),
};

const tasks: Task[] = [
  { id: "t1", assignment_id: "A", position: 1, title: "Wireframes", hours: 2, status: "todo" },
  { id: "t2", assignment_id: "A", position: 2, title: "UI", hours: 3, status: "todo" },
  { id: "t3", assignment_id: "A", position: 3, title: "Prototype", hours: 1, status: "todo" },
];

const block = (id: string, task_id: string, start: string, end: string, status: TimeBlock["status"], locked = false): TimeBlock => ({
  id,
  user_id: "u",
  task_id,
  starts_at: start,
  ends_at: end,
  status,
  locked,
});

function state(): PlannerState {
  return {
    assignments: [assignment],
    tasks,
    blocks: [],
    rules: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, start_time: "18:00", end_time: "20:00" })),
    exceptions: [],
  };
}

test("étape cochée : toute sa durée compte comme faite", () => {
  const s = setTaskDone(state(), "t1", true);
  assert.equal(doneHoursByAssignment(s.tasks, s.blocks).get("A"), 2);
});

test("étape cochée : pas de double comptage avec ses sessions faites", () => {
  const s = setTaskDone(
    { ...state(), blocks: [block("b1", "t1", "2026-11-09T17:00:00.000Z", "2026-11-09T18:00:00.000Z", "done")] },
    "t1",
    true,
  );
  assert.equal(doneHoursByAssignment(s.tasks, s.blocks).get("A"), 2);
});

test("étape cochée : ses sessions prévues (même épinglées) sont libérées, les faites restent", () => {
  const s = setTaskDone(
    {
      ...state(),
      blocks: [
        block("done", "t1", "2026-11-09T17:00:00.000Z", "2026-11-09T18:00:00.000Z", "done"),
        block("pinned", "t1", "2026-11-10T17:00:00.000Z", "2026-11-10T18:00:00.000Z", "planned", true),
        block("other", "t2", "2026-11-11T17:00:00.000Z", "2026-11-11T18:00:00.000Z", "planned", true),
      ],
    },
    "t1",
    true,
  );
  assert.deepEqual(s.blocks.map((b) => b.id), ["done", "other"]);
});

test("étape cochée : le planning ne place plus que le reste", () => {
  const s = setTaskDone(state(), "t2", true);
  const out = replan(s, MONDAY_8AM, TZ);
  const planned = out.blocks.filter((b) => b.status === "planned");
  assert.ok(planned.every((b) => b.task_id !== "t2"));
  const hours = planned.reduce((h, b) => h + (Date.parse(b.ends_at) - Date.parse(b.starts_at)) / 3_600_000, 0);
  assert.equal(hours, 3);
});

test("étape décochée : elle revient dans le planning", () => {
  const s = setTaskDone(setTaskDone(state(), "t2", true), "t2", false);
  assert.equal(doneHoursByAssignment(s.tasks, s.blocks).get("A"), undefined);
  const out = replan(s, MONDAY_8AM, TZ);
  assert.ok(out.blocks.some((b) => b.task_id === "t2"));
});

test("correction ±30 % : les étapes faites gardent leur durée", () => {
  const s = setTaskDone(state(), "t1", true);
  const next = rescaleOpenTasks(s.tasks, "A", 8);
  assert.equal(next.find((t) => t.id === "t1")!.hours, 2);
  assert.equal(next.reduce((h, t) => h + t.hours, 0), 8);
});
