/**
 * Tâches créées sans estimation (durée choisie) et tâches répétitives.
 */
import { doneHoursByAssignment } from "./planner";
import { effectiveHours, type Assignment, type Repeat, type Task } from "./types";
import type { AppState } from "./state";

/** Échéance « au mois » : dernier instant du mois « AAAA-MM ». */
export function endOfMonth(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(y, m, 0, 23, 59).toISOString();
}

/** Tâche dont la durée est connue : une seule étape, aucun appel à l'IA. */
export function manualTask(
  values: Pick<Assignment, "title" | "deadline" | "course" | "description">,
  hours: number,
  id: string,
  now: Date,
): { assignment: Assignment; tasks: Task[] } {
  return {
    assignment: {
      ...values,
      id,
      status: "todo",
      ai_hours: hours,
      user_hours: null,
      complexity: "low",
      priority: 3,
      confidence: 1,
      ai_rationale: "",
      urgency_score: 0,
      feasible: true,
      created_at: now.toISOString(),
    },
    tasks: [{ id: `${id}-1`, assignment_id: id, position: 1, title: values.title.slice(0, 120), hours, status: "todo" }],
  };
}

export function shiftDate(from: Date, repeat: Repeat): Date {
  const d = new Date(from);
  if (repeat === "daily") d.setDate(d.getDate() + 1);
  else if (repeat === "weekly") d.setDate(d.getDate() + 7);
  else {
    // Le 31 janvier devient le dernier jour de février, pas le 3 mars.
    const day = d.getDate();
    d.setDate(1);
    d.setMonth(d.getMonth() + 1);
    d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
  }
  return d;
}

const seriesId = (a: Assignment) => a.series ?? a.id;

/**
 * À appeler après un changement sur une tâche répétitive.
 *  - Terminée (ou tout son temps fait) : l'occurrence suivante est créée.
 *  - Rouverte : l'occurrence suivante est retirée si rien n'y a été fait.
 * L'identifiant suivant dépend de la date : deux appareils créent la même occurrence.
 */
export function settleRepeat(state: AppState, id: string, now: Date, completed?: boolean): AppState {
  const a = state.assignments.find((x) => x.id === id);
  if (!a?.repeat || !a.deadline) return state;

  const done = doneHoursByAssignment(state.tasks, state.blocks);
  const status =
    (completed ?? (done.get(id) ?? 0) >= effectiveHours(a) - 1e-9) ? ("done" as const) : ("todo" as const);

  let deadline = shiftDate(new Date(a.deadline), a.repeat);
  let previous = new Date(a.deadline);
  // Une occurrence en retard ne génère pas de nouvelles occurrences déjà passées.
  while (deadline <= now) {
    previous = deadline;
    deadline = shiftDate(deadline, a.repeat);
  }
  const prefix = `${seriesId(a)}_r`;
  const assignments = state.assignments.map((x) => (x.id === id ? { ...x, status } : x));

  if (status !== "done") {
    if (a.status !== "done") return { ...state, assignments };
    const untouched = new Set(
      assignments
        .filter((x) => x.id.startsWith(prefix) && x.deadline! > a.deadline! && !done.get(x.id) && x.status !== "done")
        .map((x) => x.id),
    );
    const steps = new Set(state.tasks.filter((t) => untouched.has(t.assignment_id)).map((t) => t.id));
    return {
      ...state,
      assignments: assignments.filter((x) => !untouched.has(x.id)),
      tasks: state.tasks.filter((t) => !steps.has(t.id)),
      blocks: state.blocks.filter((b) => !steps.has(b.task_id)),
    };
  }

  const nextId = `${prefix}${deadline.getTime().toString(36)}`;
  if (assignments.some((x) => x.id === nextId)) return { ...state, assignments };
  const next: Assignment = {
    ...a,
    id: nextId,
    series: seriesId(a),
    status: "todo",
    deadline: deadline.toISOString(),
    // Pas avant que la période précédente soit écoulée.
    start_after: previous.toISOString(),
    created_at: now.toISOString(),
    feasible: true,
  };
  const steps = state.tasks
    .filter((t) => t.assignment_id === id)
    .map((t) => ({ ...t, id: `${nextId}-${t.position}`, assignment_id: nextId, status: "todo" as const }));
  return { ...state, assignments: [...assignments, next], tasks: [...state.tasks, ...steps] };
}
