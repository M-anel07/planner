/**
 * Événements ajoutés à la main (rendez-vous, soirée, cours manquant…). Comme ceux des agendas
 * importés, ils bloquent leur créneau.
 */
import { flattenEvents, type CalendarSource } from "./calendars";
import type { CourseEvent } from "./types";

export const MANUAL_CALENDAR_ID = "manual";

export interface ManualEvent {
  id: string;
  title: string;
  /** Premier jour, « AAAA-MM-JJ » (heure locale). */
  date: string;
  /** « HH:MM » */
  start: string;
  end: string;
  location?: string;
  /** Se répète chaque semaine, le même jour. */
  weekly: boolean;
  /** Dernier jour possible d'une répétition. */
  until?: string;
  /** Dates retirées d'une répétition. */
  skip?: string[];
}

/** Date locale au format « AAAA-MM-JJ ». */
export function dayString(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const at = (date: string, time: string) => new Date(`${date}T${time}:00`);

/** Occurrences concrètes, d'une semaine avant `now` à six mois après. */
export function expandEvents(events: ManualEvent[], now: Date): CourseEvent[] {
  const from = now.getTime() - 7 * 86_400_000;
  const to = now.getTime() + 180 * 86_400_000;
  const out: CourseEvent[] = [];
  for (const e of events) {
    // On avance de jour calendaire en jour calendaire : l'heure reste juste au changement d'heure.
    const day = at(e.date, "12:00");
    for (; day.getTime() <= to; day.setDate(day.getDate() + 7)) {
      const date = dayString(day);
      if (e.until && date > e.until) break;
      const start = at(date, e.start);
      const end = at(date, e.end);
      const visible = !e.weekly || end.getTime() >= from;
      if (visible && !e.skip?.includes(date)) {
        out.push({
          id: `${e.id}|${date}`,
          title: e.title,
          starts_at: start.toISOString(),
          ends_at: end.toISOString(),
          ...(e.location ? { location: e.location } : {}),
          calendarId: MANUAL_CALENDAR_ID,
        });
      }
      if (!e.weekly) break;
    }
  }
  return out;
}

/** Tout ce qui occupe l'agenda : calendriers importés et événements saisis. */
export function allEvents(calendars: CalendarSource[], events: ManualEvent[], now: Date): CourseEvent[] {
  return [...flattenEvents(calendars), ...expandEvents(events, now)].sort(
    (a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at),
  );
}
