/**
 * Regroupement d'affichage : les blocs contigus d'un même devoir (une sous-tâche se termine à 19h,
 * la suivante commence à 19h) forment une seule session « 18h–20h ». Les actions (fait, sauté,
 * épingler) s'appliquent à tous les blocs de la session.
 */
import type { Assignment, Task, TimeBlock, TimeBlockStatus } from "./types";

export interface Session {
  /** Id stable : celui du premier bloc. */
  id: string;
  blockIds: string[];
  assignment: Assignment | undefined;
  taskTitles: string[];
  /** Étapes travaillées pendant la session. */
  stepIds: string[];
  starts_at: string;
  ends_at: string;
  status: TimeBlockStatus;
  locked: boolean;
}

export function groupSessions(blocks: TimeBlock[], tasks: Task[], assignments: Assignment[]): Session[] {
  const taskById = new Map(tasks.map((t) => [t.id, t]));
  const assignmentById = new Map(assignments.map((a) => [a.id, a]));
  const sorted = [...blocks].sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));

  const out: Session[] = [];
  const lastByAssignment = new Map<string, Session>();
  for (const b of sorted) {
    const task = taskById.get(b.task_id);
    const assignmentId = task?.assignment_id ?? `orphan:${b.task_id}`;
    const prev = lastByAssignment.get(assignmentId);
    const title = task?.title ?? "Sous-tâche supprimée";
    if (prev && prev.ends_at === b.starts_at && prev.status === b.status && prev.locked === b.locked) {
      prev.blockIds.push(b.id);
      prev.ends_at = b.ends_at;
      if (!prev.taskTitles.includes(title)) prev.taskTitles.push(title);
      if (!prev.stepIds.includes(b.task_id)) prev.stepIds.push(b.task_id);
      continue;
    }
    const s: Session = {
      id: b.id,
      blockIds: [b.id],
      assignment: task ? assignmentById.get(task.assignment_id) : undefined,
      taskTitles: [title],
      stepIds: [b.task_id],
      starts_at: b.starts_at,
      ends_at: b.ends_at,
      status: b.status,
      locked: b.locked,
    };
    out.push(s);
    lastByAssignment.set(assignmentId, s);
  }
  return out;
}
