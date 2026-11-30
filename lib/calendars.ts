/**
 * Agendas personnels importés (iCloud, Google, Outlook, fichier .ics).
 * Leurs événements bloquent les créneaux : aucune session n'est placée dessus.
 */
import { parseIcs } from "./ics";
import type { CourseEvent } from "./types";

export interface CalendarSource {
  id: string;
  /** Lien ICS, ou null si importé depuis un fichier. */
  url: string | null;
  label: string;
  synced_at: string;
  events: CourseEvent[];
  /** Noms raccourcis : nombre de parties « A - B - C » gardées (absent = nom complet). */
  keepParts?: number;
  /** Noms choisis à la main : nom (éventuellement raccourci) → nouveau nom. */
  names?: Record<string, string>;
}

/** Un agenda importé par lien est relu s'il date de plus d'une heure. */
export const CALENDAR_STALE_MS = 3_600_000;

/**
 * Événements créés par cette app (réimportés via l'agenda perso) : ils doivent être ignorés,
 * sinon les sessions de travail bloqueraient leurs propres créneaux.
 */
const isOwnEvent = (e: CourseEvent) => e.id.includes("@mmi-planner|");

/** « Matière - Enseignant - Groupe - … » → les `keep` premières parties. */
export function shortName(title: string, keep?: number): string {
  const clean = title.replace(/\s+/g, " ").trim();
  if (!keep) return clean;
  return clean.split(/ [-–—|] /).slice(0, keep).join(" - ");
}

/** Matières d'un agenda (après raccourcissement), avec leur nombre d'événements. */
export function subjectsOf(calendar: CalendarSource): { key: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const e of calendar.events) {
    if (isOwnEvent(e)) continue;
    const key = shortName(e.title, calendar.keepParts);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts].map(([key, count]) => ({ key, count })).sort((a, b) => a.key.localeCompare(b.key, "fr"));
}

/**
 * Tous les événements des agendas, sans doublons, dans l'ordre chronologique,
 * sous le nom à afficher. Les noms d'origine restent intacts dans chaque agenda.
 */
export function flattenEvents(calendars: CalendarSource[]): CourseEvent[] {
  const byId = new Map<string, CourseEvent>();
  for (const c of calendars) {
    for (const e of c.events) {
      if (isOwnEvent(e)) continue;
      const key = shortName(e.title, c.keepParts);
      byId.set(e.id, { ...e, title: c.names?.[key] ?? key, calendarId: c.id });
    }
  }
  return [...byId.values()].sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
}

/** Ajoute un agenda, ou remplace celui qui a le même lien (ou le même nom de fichier). */
export function upsertCalendar(calendars: CalendarSource[], next: CalendarSource): CalendarSource[] {
  const same = (c: CalendarSource) =>
    c.id === next.id || (next.url ? c.url === next.url : c.url === null && c.label === next.label);
  return calendars.some(same)
    ? calendars.map((c) => (same(c) ? { ...c, ...next, id: c.id } : c)) // les noms choisis sont gardés
    : [...calendars, next];
}

const localTz = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Europe/Paris";
  } catch {
    return "Europe/Paris";
  }
};

export const parseCalendarText = (text: string) => parseIcs(text, { defaultTz: localTz() });

/** Télécharge un agenda par son lien (via le proxy serveur) et l'analyse. */
export async function fetchCalendar(url: string): Promise<CourseEvent[]> {
  const res = await fetch("/api/timetable", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? `Erreur ${res.status}`);
  }
  return parseCalendarText(await res.text());
}
