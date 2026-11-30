/**
 * Orchestration côté client : replanification + rafraîchissement des scores d'urgence
 * + diff entre deux plannings (pour le pop-up "X sessions déplacées").
 */
import {
  computeFreeHours,
  DEFAULT_SCHEDULER_OPTIONS,
  scheduleAssignments,
  type ScheduleResult,
} from "./scheduler";
import {
  effectiveHours,
  type Assignment,
  type AssignmentWithTasks,
  type AvailabilityException,
  type AvailabilityRule,
  type CourseEvent,
  type Task,
  type TimeBlock,
} from "./types";
import { calculateUrgencyScore } from "./urgency";
import { normalizeHours } from "./normalize";
import { courseGaps, type FreeInterval, type GapSettings } from "./gaps";

const HOUR = 3_600_000;

export interface PlannerState {
  assignments: Assignment[];
  tasks: Task[];
  blocks: TimeBlock[];
  rules: AvailabilityRule[];
  exceptions: AvailabilityException[];
  /** Cours importés de l'emploi du temps : jamais de travail planifié pendant un cours. */
  courses?: CourseEvent[];
  /** Utilisation des trous entre deux cours comme créneaux de travail. */
  gapSettings?: GapSettings;
}

/** Créneaux libres ponctuels : trous entre deux cours (si activé). */
export function extraFreeIntervals(
  state: Pick<PlannerState, "courses" | "gapSettings">,
  tzOffsetMinutes: number = -new Date().getTimezoneOffset(),
): FreeInterval[] {
  if (!state.gapSettings || !state.courses?.length) return [];
  return courseGaps(state.courses, state.gapSettings, tzOffsetMinutes);
}

/** Indisponibilités effectives : exceptions manuelles + cours de l'emploi du temps. */
export function busyExceptions(state: Pick<PlannerState, "exceptions" | "courses">): AvailabilityException[] {
  return [
    ...state.exceptions,
    ...(state.courses ?? []).map((c) => ({ starts_at: c.starts_at, ends_at: c.ends_at, reason: c.title.slice(0, 120) })),
  ];
}

export function withTasks(assignments: Assignment[], tasks: Task[]): AssignmentWithTasks[] {
  return assignments.map((a) => ({
    ...a,
    tasks: tasks.filter((t) => t.assignment_id === a.id).sort((x, y) => x.position - y.position),
  }));
}

/**
 * Heures déjà réalisées par devoir : sessions marquées faites, et étapes cochées
 * (une étape cochée compte pour toute sa durée, même sans session faite).
 */
export function doneHoursByAssignment(tasks: Task[], blocks: TimeBlock[]): Map<string, number> {
  const byTask = new Map<string, number>();
  for (const b of blocks) {
    if (b.status !== "done") continue;
    const h = (Date.parse(b.ends_at) - Date.parse(b.starts_at)) / HOUR;
    byTask.set(b.task_id, (byTask.get(b.task_id) ?? 0) + h);
  }
  const out = new Map<string, number>();
  for (const t of tasks) {
    const fromBlocks = byTask.get(t.id) ?? 0;
    const h = t.status === "done" ? Math.max(t.hours, fromBlocks) : fromBlocks;
    if (h > 0) out.set(t.assignment_id, (out.get(t.assignment_id) ?? 0) + h);
  }
  return out;
}

/**
 * Coche / décoche une étape. Cochée : ses sessions encore prévues (même épinglées) ou sautées
 * sont retirées pour libérer les créneaux ; les sessions faites restent dans l'historique.
 * À suivre d'un `replan` pour redistribuer le temps libéré.
 */
export function setTaskDone<S extends Pick<PlannerState, "tasks" | "blocks">>(state: S, taskId: string, done: boolean): S {
  return {
    ...state,
    tasks: state.tasks.map((t) => (t.id === taskId ? { ...t, status: done ? "done" : "todo" } : t)),
    blocks: done ? state.blocks.filter((b) => b.task_id !== taskId || b.status === "done") : state.blocks,
  };
}

/**
 * Nouvelle durée totale d'un devoir : seules les étapes non cochées sont redimensionnées,
 * les étapes faites gardent leur durée.
 */
export function rescaleOpenTasks(tasks: Task[], assignmentId: string, target: number): Task[] {
  const own = tasks.filter((t) => t.assignment_id === assignmentId).sort((x, y) => x.position - y.position);
  const open = own.filter((t) => t.status !== "done");
  if (open.length === 0) return tasks;
  const doneSum = own.reduce((s, t) => s + (t.status === "done" ? t.hours : 0), 0);
  const rescaled = new Map(normalizeHours(open, Math.max(0, target - doneSum)).map((t) => [t.id, t]));
  return tasks.map((t) => rescaled.get(t.id) ?? t);
}

/** Recalcule urgency_score (et feasible) de chaque devoir à l'instant `now`. */
export function refreshUrgency(
  state: Pick<PlannerState, "assignments" | "tasks" | "blocks" | "rules" | "exceptions" | "courses" | "gapSettings">,
  now: Date,
  tzOffsetMinutes?: number,
): Assignment[] {
  const done = doneHoursByAssignment(state.tasks, state.blocks);
  const busy = busyExceptions(state);
  const extra = extraFreeIntervals(state, tzOffsetMinutes);
  return state.assignments.map((a) => {
    if (a.status === "done" || !a.deadline) return { ...a, urgency_score: 0, feasible: true };
    const limit = new Date(Date.parse(a.deadline) - DEFAULT_SCHEDULER_OPTIONS.deadlineBufferHours * HOUR);
    const remaining = Math.max(0, effectiveHours(a) - (done.get(a.id) ?? 0));
    const free = computeFreeHours(state.rules, busy, now, limit, tzOffsetMinutes, extra);
    const u = calculateUrgencyScore({
      remainingHours: remaining,
      freeHoursBeforeDeadline: free,
      deadline: a.deadline,
      priority: a.priority,
      now,
    });
    return { ...a, urgency_score: u.score, feasible: u.feasible };
  });
}

export interface ReplanOutcome {
  assignments: Assignment[];
  blocks: TimeBlock[];
  result: ScheduleResult;
}

/**
 * Pipeline complet : urgence à jour → planification → feasible = urgence ET placement réel
 * (le scheduler voit la concurrence entre devoirs, la formule non).
 */
export function replan(state: PlannerState, now: Date, tzOffsetMinutes?: number): ReplanOutcome {
  const scored = refreshUrgency(state, now, tzOffsetMinutes);
  const result = scheduleAssignments({
    assignments: withTasks(scored, state.tasks),
    rules: state.rules,
    exceptions: busyExceptions(state),
    extraFree: extraFreeIntervals(state, tzOffsetMinutes),
    existingBlocks: state.blocks,
    from: now,
    options: { tzOffsetMinutes },
  });
  const infeasible = new Set(result.infeasible.map((r) => r.assignment_id));
  const assignments = scored.map((a) =>
    infeasible.has(a.id) ? { ...a, feasible: false } : a,
  );
  return { assignments, blocks: result.blocks, result };
}

export interface ScheduleDiff {
  /** Sessions dont l'horaire a changé ou qui sont nouvelles. */
  moved: number;
  /** Sessions de l'ancien planning qui n'existent plus. */
  removed: number;
  /** Devoirs qui ne tiennent plus avant leur deadline. */
  atRisk: { assignment_id: string; title: string; unscheduled_hours: number }[];
}

export function diffSchedules(before: TimeBlock[], after: TimeBlock[], result: ScheduleResult): ScheduleDiff {
  const key = (b: TimeBlock) => `${b.task_id}|${b.starts_at}|${b.ends_at}`;
  const oldPlanned = new Set(before.filter((b) => b.status === "planned").map(key));
  const newPlanned = new Set(after.filter((b) => b.status === "planned").map(key));
  let moved = 0;
  for (const k of newPlanned) if (!oldPlanned.has(k)) moved++;
  let removed = 0;
  for (const k of oldPlanned) if (!newPlanned.has(k)) removed++;
  return {
    moved,
    removed,
    atRisk: result.infeasible.map((r) => ({
      assignment_id: r.assignment_id,
      title: r.title,
      unscheduled_hours: r.unscheduled_hours,
    })),
  };
}
