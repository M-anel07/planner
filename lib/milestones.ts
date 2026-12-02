/** Jalons du calendrier : jours de rendu, oraux et évaluations. */
import type { Assignment } from "./types";

export type MilestoneKind = "rendu" | "oral" | "evaluation";

export interface Milestone {
  id: string;
  title: string;
  kind: MilestoneKind;
  /** « Jour du rendu », « Oral », « Évaluation » */
  label: string;
  /** Heure à afficher (oral, évaluation), si elle a été précisée. */
  time: string | null;
}

const LABELS: Record<MilestoneKind, string> = { rendu: "Jour du rendu", oral: "Oral", evaluation: "Évaluation" };

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();
const pad = (n: number) => String(n).padStart(2, "0");

/** Jalons des tâches en cours dont l'échéance tombe ce jour-là (les échéances « au mois » n'en ont pas). */
export function milestonesOn(assignments: Assignment[], day: Date): Milestone[] {
  return assignments
    .filter((a) => a.status !== "done" && a.deadline && !a.month_only && sameDay(new Date(a.deadline), day))
    .map((a) => {
      const at = new Date(a.deadline!);
      const kind: MilestoneKind = a.oral ? "oral" : a.exam ? "evaluation" : "rendu";
      const time = `${pad(at.getHours())}:${pad(at.getMinutes())}`;
      return { id: a.id, title: a.title, kind, label: LABELS[kind], time: kind !== "rendu" && time !== "23:59" ? time : null };
    })
    .sort((a, b) => (a.time ?? "99").localeCompare(b.time ?? "99") || a.title.localeCompare(b.title, "fr"));
}
