/**
 * Planning → événements de calendrier (fichier .ics ou abonnement du téléphone).
 * Une session regroupée = un événement ; chaque rendu = un événement « 📌 » avec rappel la veille.
 */
import type { IcsEvent } from "./ics";
import { groupSessions } from "./sessions";
import type { Assignment, CourseEvent, Task, TimeBlock } from "./types";

export interface ExportInput {
  assignments: Assignment[];
  tasks: Task[];
  blocks: TimeBlock[];
  courses?: CourseEvent[];
}

export interface ExportOptions {
  /** Ajoute les cours importés (utile si l'emploi du temps n'est pas déjà sur le téléphone). */
  includeCourses?: boolean;
  /** Rappel avant chaque session de travail (min). Défaut : 10. */
  sessionAlarmMinutes?: number;
}

const timeFmt = (iso: string) =>
  new Date(iso).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Paris" });

export function buildExportEvents(input: ExportInput, opts: ExportOptions = {}): IcsEvent[] {
  const events: IcsEvent[] = [];
  const active = new Map(input.assignments.filter((a) => a.status !== "done").map((a) => [a.id, a]));

  for (const s of groupSessions(input.blocks, input.tasks, input.assignments)) {
    if (s.status === "skipped" || !s.assignment) continue;
    const done = s.status === "done";
    if (!done && !active.has(s.assignment.id)) continue;
    events.push({
      uid: `session-${s.id}@mmi-planner`,
      start: s.starts_at,
      end: s.ends_at,
      summary: `${done ? "✅" : "📚"} ${s.assignment.title}`,
      description: [
        s.taskTitles.map((t) => `• ${t}`).join("\n"),
        s.assignment.course ? `Catégorie : ${s.assignment.course}` : null,
        s.assignment.deadline && !s.assignment.month_only
          ? `Échéance : ${new Date(s.assignment.deadline).toLocaleString("fr-FR", { timeZone: "Europe/Paris" })}`
          : null,
      ]
        .filter(Boolean)
        .join("\n"),
      alarmMinutes: done ? undefined : (opts.sessionAlarmMinutes ?? 10),
    });
  }

  for (const a of active.values()) {
    if (!a.deadline || a.month_only) continue;
    const end = Date.parse(a.deadline);
    events.push({
      uid: `deadline-${a.id}@mmi-planner`,
      start: new Date(end - 30 * 60_000).toISOString(),
      end: a.deadline,
      summary: `📌 Échéance : ${a.title} (${timeFmt(a.deadline)})`,
      description: a.course ? `Catégorie : ${a.course}` : undefined,
      alarmMinutes: 24 * 60,
    });
  }

  if (opts.includeCourses) {
    for (const c of input.courses ?? []) {
      events.push({
        uid: `course-${hash(c.id)}-${Date.parse(c.starts_at).toString(36)}@mmi-planner`,
        start: c.starts_at,
        end: c.ends_at,
        summary: c.title,
        location: c.location,
      });
    }
  }

  return events.sort((x, y) => Date.parse(x.start) - Date.parse(y.start));
}

function hash(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  return h.toString(36);
}
