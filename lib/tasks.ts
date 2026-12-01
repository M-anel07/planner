/**
 * Échéance au mois, et tâches créées sans estimation (durée choisie).
 */
import type { Assignment, Task } from "./types";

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
