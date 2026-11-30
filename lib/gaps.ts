/**
 * Créneaux libres entre deux cours.
 *
 * Quand l'emploi du temps est importé, chaque « trou » entre deux cours d'une même journée
 * (ex : cours jusqu'à 10h, reprise à 13h) devient un créneau de travail, même s'il n'est pas
 * dans les disponibilités hebdomadaires. On garde une marge après / avant chaque cours
 * (déplacement, pause) et, au choix, la pause déjeuner.
 */
import type { CourseEvent } from "./types";

const MINUTE = 60_000;

export interface GapSettings {
  enabled: boolean;
  /** Durée minimale d'un trou pour être utilisé (min). */
  minMinutes: number;
  /** Marge laissée après la fin et avant le début d'un cours (min). */
  marginMinutes: number;
  /** Ne pas planifier pendant la pause déjeuner. */
  keepLunch: boolean;
  /** Pause déjeuner, heure murale "HH:MM". */
  lunchStart: string;
  lunchEnd: string;
}

export const DEFAULT_GAP_SETTINGS: GapSettings = {
  enabled: true,
  minMinutes: 60,
  marginMinutes: 10,
  keepLunch: true,
  lunchStart: "12:00",
  lunchEnd: "13:00",
};

export interface FreeInterval {
  starts_at: string;
  ends_at: string;
}

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/** Clé du jour en heure murale. */
function dayKey(ms: number, off: number): string {
  const d = new Date(ms + off * MINUTE);
  return `${d.getUTCFullYear()}-${d.getUTCMonth()}-${d.getUTCDate()}`;
}

/** Minuit (heure murale) du jour contenant `ms`, en UTC. */
function wallMidnight(ms: number, off: number): number {
  const d = new Date(ms + off * MINUTE);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - off * MINUTE;
}

/**
 * Trous entre deux cours consécutifs d'une même journée.
 * @param tzOffsetMinutes fuseau du client (minutes à l'est d'UTC), pour découper les journées.
 */
export function courseGaps(
  courses: CourseEvent[],
  settings: GapSettings,
  tzOffsetMinutes: number,
  from?: Date,
): FreeInterval[] {
  if (!settings.enabled || courses.length < 2) return [];
  const sorted = courses
    .map((c) => ({ start: Date.parse(c.starts_at), end: Date.parse(c.ends_at) }))
    .filter((c) => c.end > c.start)
    .sort((a, b) => a.start - b.start);

  // Fusion des cours qui se chevauchent (groupes TD en parallèle…).
  const merged: { start: number; end: number }[] = [];
  for (const c of sorted) {
    const last = merged[merged.length - 1];
    if (last && c.start <= last.end) last.end = Math.max(last.end, c.end);
    else merged.push({ ...c });
  }

  const margin = settings.marginMinutes * MINUTE;
  const out: { start: number; end: number }[] = [];
  for (let i = 0; i + 1 < merged.length; i++) {
    const a = merged[i];
    const b = merged[i + 1];
    if (dayKey(a.end, tzOffsetMinutes) !== dayKey(b.start, tzOffsetMinutes)) continue;
    let pieces = [{ start: a.end + margin, end: b.start - margin }];

    if (settings.keepLunch) {
      const midnight = wallMidnight(a.end, tzOffsetMinutes);
      const ls = midnight + toMin(settings.lunchStart) * MINUTE;
      const le = midnight + toMin(settings.lunchEnd) * MINUTE;
      pieces = pieces.flatMap((p) => {
        if (le <= p.start || ls >= p.end) return [p];
        const res = [];
        if (ls > p.start) res.push({ start: p.start, end: ls });
        if (le < p.end) res.push({ start: le, end: p.end });
        return res;
      });
    }
    for (const p of pieces) {
      // Alignement au quart d'heure (début arrondi au-dessus, fin au-dessous).
      const q = 15 * MINUTE;
      const start = Math.ceil(p.start / q) * q;
      const end = Math.floor(p.end / q) * q;
      if (end - start >= settings.minMinutes * MINUTE) out.push({ start, end });
    }
  }

  const min = from?.getTime() ?? -Infinity;
  return out
    .filter((g) => g.end > min)
    .map((g) => ({ starts_at: new Date(g.start).toISOString(), ends_at: new Date(g.end).toISOString() }));
}
