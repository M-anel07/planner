/**
 * Disponibilités : une ligne par jour.
 *
 *  - `normalizeRules` fusionne les plages qui se chevauchent ou se touchent sur un même jour
 *    (18h–20h + 19h–22h → 18h–22h) : plus de doublons, et le planning respecte exactement
 *    les horaires saisis.
 *  - `parseDayRanges` lit une saisie libre du type « 11h 15h 18h 22h », « 11-15, 18h30-22h »
 *    ou « 11:00 15:00 » : les heures sont prises deux par deux (début, fin).
 */
import type { AvailabilityRule } from "./types";

export const WEEKDAYS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"] as const;

export interface TimeRange {
  start_time: string;
  end_time: string;
}

const toMinutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

const fromMinutes = (min: number) =>
  `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

/** Fusionne des plages d'une même journée (chevauchement ou contiguïté) et les trie. */
export function mergeRanges(ranges: TimeRange[]): TimeRange[] {
  const sorted = ranges
    .map((r) => ({ s: toMinutes(r.start_time), e: toMinutes(r.end_time) }))
    .filter((r) => r.e > r.s)
    .sort((a, b) => a.s - b.s);
  const out: { s: number; e: number }[] = [];
  for (const r of sorted) {
    const last = out[out.length - 1];
    if (last && r.s <= last.e) last.e = Math.max(last.e, r.e);
    else out.push({ ...r });
  }
  return out.map((r) => ({ start_time: fromMinutes(r.s), end_time: fromMinutes(r.e) }));
}

/** Règles normalisées : une liste triée de plages disjointes par jour. */
export function normalizeRules(rules: AvailabilityRule[]): AvailabilityRule[] {
  const out: AvailabilityRule[] = [];
  for (let weekday = 1; weekday <= 7; weekday++) {
    for (const r of mergeRanges(rules.filter((x) => x.weekday === weekday))) out.push({ weekday, ...r });
  }
  return out;
}

export function rangesForDay(rules: AvailabilityRule[], weekday: number): TimeRange[] {
  return mergeRanges(rules.filter((r) => r.weekday === weekday));
}

/** "18:00" → "18h", "18:30" → "18h30". */
export function formatTime(hhmm: string): string {
  const [h, m] = hhmm.split(":");
  return `${Number(h)}h${m === "00" ? "" : m}`;
}

/** Plages d'un jour en une ligne : "11h–15h · 18h–22h". */
export function formatDayRanges(ranges: TimeRange[]): string {
  return ranges.map((r) => `${formatTime(r.start_time)}–${formatTime(r.end_time)}`).join(" · ");
}

export type ParseResult = { ok: true; ranges: TimeRange[] } | { ok: false; error: string };

/**
 * Saisie libre → plages. Exemples acceptés :
 *   "11h 15h 18h 22h", "11 15 18 22", "11h-15h, 18h30-22h", "11:00 15:00", "" (journée vide).
 */
export function parseDayRanges(input: string): ParseResult {
  const times: number[] = [];
  // Les minutes doivent être collées au "h" / ":" ("18h30"), sinon "11h 15" serait lu 11h15.
  const re = /(\d{1,2})(?:\s*[h:](\d{2})?)?/gi;
  for (const m of input.matchAll(re)) {
    const h = Number(m[1]);
    const min = m[2] ? Number(m[2]) : 0;
    if (h > 24 || min > 59 || (h === 24 && min > 0)) return { ok: false, error: `Heure invalide : « ${m[0].trim()} »` };
    if (min % 15 !== 0) return { ok: false, error: "Les minutes doivent être 00, 15, 30 ou 45." };
    times.push(h * 60 + min);
  }
  if (times.length % 2 !== 0) {
    return { ok: false, error: "Il faut un nombre pair d'heures (début et fin), ex : 11h 15h 18h 22h." };
  }
  const ranges: TimeRange[] = [];
  for (let i = 0; i < times.length; i += 2) {
    const [s, e] = [times[i], times[i + 1]];
    if (e <= s) {
      return { ok: false, error: `${fromMinutes(s).replace(":", "h")} → ${fromMinutes(e).replace(":", "h")} : la fin doit être après le début.` };
    }
    ranges.push({ start_time: fromMinutes(s), end_time: fromMinutes(e) });
  }
  return { ok: true, ranges: mergeRanges(ranges) };
}

/** Remplace les plages d'un jour. */
export function setDayRanges(rules: AvailabilityRule[], weekday: number, ranges: TimeRange[]): AvailabilityRule[] {
  return normalizeRules([...rules.filter((r) => r.weekday !== weekday), ...ranges.map((r) => ({ weekday, ...r }))]);
}

export function totalWeeklyHours(rules: AvailabilityRule[]): number {
  return normalizeRules(rules).reduce((s, r) => s + (toMinutes(r.end_time) - toMinutes(r.start_time)) / 60, 0);
}
