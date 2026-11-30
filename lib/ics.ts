/**
 * iCalendar (RFC 5545), sans dépendance :
 *  - `parseIcs` lit un emploi du temps (ADE, Hyperplanning, Google Agenda, Outlook…) et renvoie
 *    les événements dans une fenêtre de dates, récurrences simples (RRULE) comprises ;
 *  - `buildIcs` produit un fichier .ics / un flux d'abonnement pour le calendrier du téléphone.
 */
import type { CourseEvent } from "./types";

const MINUTE = 60_000;
const DAY = 86_400_000;

/* ------------------------------------------------------------------ */
/*  Lecture                                                            */
/* ------------------------------------------------------------------ */

interface Prop {
  name: string;
  params: Record<string, string>;
  value: string;
}

interface Wall {
  y: number;
  mo: number; // 0..11
  d: number;
  h: number;
  mi: number;
  s: number;
}

interface DateValue {
  wall: Wall;
  /** "UTC", un fuseau IANA, ou null pour une heure "flottante". */
  tz: string | null;
  allDay: boolean;
}

export interface ParseOptions {
  /** Début de la fenêtre (défaut : il y a 7 jours). */
  from?: Date;
  /** Fin de la fenêtre (défaut : dans 180 jours). */
  to?: Date;
  /** Fuseau à utiliser pour les heures flottantes et les TZID inconnus. Défaut : Europe/Paris. */
  defaultTz?: string;
  /** Plafond d'événements renvoyés. */
  limit?: number;
}

/** Fuseaux Windows fréquents dans les exports Outlook / Exchange. */
const WINDOWS_TZ: Record<string, string> = {
  "romance standard time": "Europe/Paris",
  "w. europe standard time": "Europe/Berlin",
  "central europe standard time": "Europe/Budapest",
  "gmt standard time": "Europe/London",
  "utc": "UTC",
};

export function parseIcs(text: string, opts: ParseOptions = {}): CourseEvent[] {
  const now = Date.now();
  const from = opts.from?.getTime() ?? now - 7 * DAY;
  const to = opts.to?.getTime() ?? now + 180 * DAY;
  const defaultTz = opts.defaultTz ?? "Europe/Paris";
  const limit = opts.limit ?? 5000;

  const lines = text.replace(/\r\n|\r/g, "\n").replace(/\n[ \t]/g, "").split("\n");

  const rawEvents: Prop[][] = [];
  let current: Prop[] | null = null;
  let depth = 0; // VALARM imbriqués à ignorer
  for (const line of lines) {
    if (!line) continue;
    if (line === "BEGIN:VEVENT") {
      current = [];
      depth = 0;
      continue;
    }
    if (!current) continue;
    if (line.startsWith("BEGIN:")) depth++;
    else if (line.startsWith("END:")) {
      if (line === "END:VEVENT" && depth === 0) {
        rawEvents.push(current);
        current = null;
      } else depth--;
    } else if (depth === 0) {
      const p = parseProp(line);
      if (p) current.push(p);
    }
  }

  // Occurrences modifiées (RECURRENCE-ID) : on les retire de l'événement maître.
  const overridden = new Map<string, Set<number>>();
  for (const ev of rawEvents) {
    const rid = get(ev, "RECURRENCE-ID");
    const uid = get(ev, "UID")?.value;
    if (!rid || !uid) continue;
    const v = parseDateValue(rid);
    if (!v) continue;
    const set = overridden.get(uid) ?? new Set<number>();
    set.add(toUtc(v, defaultTz));
    overridden.set(uid, set);
  }

  const out: CourseEvent[] = [];
  for (const ev of rawEvents) {
    if (get(ev, "STATUS")?.value.toUpperCase() === "CANCELLED") continue;
    if (get(ev, "TRANSP")?.value.toUpperCase() === "TRANSPARENT") continue;
    const dtstart = get(ev, "DTSTART");
    if (!dtstart) continue;
    const start = parseDateValue(dtstart);
    if (!start || start.allDay) continue; // journées entières (vacances, fériés…) : ignorées

    const startUtc = toUtc(start, defaultTz);
    let durationMs: number | null = null;
    const dtend = get(ev, "DTEND");
    const duration = get(ev, "DURATION");
    if (dtend) {
      const end = parseDateValue(dtend);
      if (end) durationMs = toUtc(end, defaultTz) - startUtc;
    } else if (duration) {
      durationMs = parseDuration(duration.value);
    }
    if (!durationMs || durationMs <= 0 || durationMs > 2 * DAY) continue;

    const uid = get(ev, "UID")?.value ?? `${startUtc}-${out.length}`;
    const title = unescapeText(get(ev, "SUMMARY")?.value ?? "Occupé");
    const location = get(ev, "LOCATION")?.value;
    const isOverride = Boolean(get(ev, "RECURRENCE-ID"));

    const exdates = new Set<number>(isOverride ? [] : overridden.get(uid) ?? []);
    for (const p of ev.filter((x) => x.name === "EXDATE")) {
      for (const part of p.value.split(",")) {
        const v = parseDateValue({ ...p, value: part });
        if (v) exdates.add(toUtc(v, defaultTz));
      }
    }

    const rrule = isOverride ? undefined : get(ev, "RRULE")?.value;
    const starts = rrule ? expandRRule(start, rrule, defaultTz, from - durationMs, to) : [startUtc];
    for (const s of starts) {
      if (exdates.has(s)) continue;
      const e = s + durationMs;
      if (e <= from || s >= to) continue;
      out.push({
        id: `${uid}|${s}`,
        title,
        starts_at: new Date(s).toISOString(),
        ends_at: new Date(e).toISOString(),
        ...(location ? { location: unescapeText(location) } : {}),
      });
      if (out.length >= limit) break;
    }
    if (out.length >= limit) break;
  }

  return out.sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
}

function parseProp(line: string): Prop | null {
  // Le ":" séparateur est le premier hors guillemets.
  let inQuote = false;
  let idx = -1;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') inQuote = !inQuote;
    else if (c === ":" && !inQuote) {
      idx = i;
      break;
    }
  }
  if (idx < 0) return null;
  const [name, ...rawParams] = line.slice(0, idx).split(";");
  const params: Record<string, string> = {};
  for (const p of rawParams) {
    const eq = p.indexOf("=");
    if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, "");
  }
  return { name: name.toUpperCase(), params, value: line.slice(idx + 1) };
}

const get = (ev: Prop[], name: string) => ev.find((p) => p.name === name);

function parseDateValue(p: Prop): DateValue | null {
  const m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/.exec(p.value.trim());
  if (!m) return null;
  const wall: Wall = {
    y: Number(m[1]),
    mo: Number(m[2]) - 1,
    d: Number(m[3]),
    h: Number(m[4] ?? 0),
    mi: Number(m[5] ?? 0),
    s: Number(m[6] ?? 0),
  };
  const allDay = !m[4] || p.params.VALUE === "DATE";
  const tz = m[7] ? "UTC" : p.params.TZID ? normalizeTz(p.params.TZID) : null;
  return { wall, tz, allDay };
}

function normalizeTz(tzid: string): string {
  const clean = tzid.replace(/^\/+/, "").trim();
  return WINDOWS_TZ[clean.toLowerCase()] ?? clean;
}

function parseDuration(v: string): number | null {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(v.trim());
  if (!m) return null;
  const ms =
    (Number(m[2] ?? 0) * 7 + Number(m[3] ?? 0)) * DAY +
    Number(m[4] ?? 0) * 60 * MINUTE +
    Number(m[5] ?? 0) * MINUTE +
    Number(m[6] ?? 0) * 1000;
  return m[1] === "-" ? -ms : ms;
}

function unescapeText(v: string): string {
  return v.replace(/\\n/gi, "\n").replace(/\\([,;\\])/g, "$1").trim();
}

/* ---------------------------- Fuseaux ---------------------------- */

const dtfCache = new Map<string, Intl.DateTimeFormat>();

function offsetMs(utcMs: number, tz: string): number {
  if (tz === "UTC") return 0;
  let dtf = dtfCache.get(tz);
  if (!dtf) {
    dtf = new Intl.DateTimeFormat("en-US", {
      timeZone: tz,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    dtfCache.set(tz, dtf);
  }
  const parts = dtf.formatToParts(new Date(utcMs));
  const n = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return Date.UTC(n("year"), n("month") - 1, n("day"), n("hour") % 24, n("minute"), n("second")) - utcMs;
}

function isValidTz(tz: string): boolean {
  try {
    offsetMs(0, tz);
    return true;
  } catch {
    return false;
  }
}

/** Heure murale dans `tz` → instant UTC (gère les changements d'heure). */
export function zonedToUtc(w: Wall, tz: string): number {
  const guess = Date.UTC(w.y, w.mo, w.d, w.h, w.mi, w.s);
  const off1 = offsetMs(guess, tz);
  const res = guess - off1;
  const off2 = offsetMs(res, tz);
  return off2 === off1 ? res : guess - off2;
}

function toUtc(v: DateValue, defaultTz: string): number {
  const tz = v.tz && isValidTz(v.tz) ? v.tz : defaultTz;
  return zonedToUtc(v.wall, tz);
}

/* -------------------------- Récurrences -------------------------- */

const BYDAY_INDEX: Record<string, number> = { MO: 0, TU: 1, WE: 2, TH: 3, FR: 4, SA: 5, SU: 6 };

/**
 * Développe une RRULE simple : FREQ=DAILY|WEEKLY|MONTHLY|YEARLY, INTERVAL, COUNT, UNTIL,
 * BYDAY (hebdomadaire). Suffisant pour les emplois du temps universitaires.
 */
function expandRRule(start: DateValue, rule: string, defaultTz: string, from: number, to: number): number[] {
  const r: Record<string, string> = {};
  for (const part of rule.split(";")) {
    const [k, v] = part.split("=");
    if (k && v) r[k.toUpperCase()] = v.toUpperCase();
  }
  const tz = start.tz && isValidTz(start.tz) ? start.tz : defaultTz;
  const interval = Math.max(1, Number(r.INTERVAL ?? 1));
  const count = r.COUNT ? Number(r.COUNT) : Infinity;
  let until = Infinity;
  if (r.UNTIL) {
    const u = parseDateValue({ name: "UNTIL", params: {}, value: r.UNTIL });
    if (u) until = u.allDay ? zonedToUtc({ ...u.wall, h: 23, mi: 59, s: 59 }, tz) : toUtc(u, tz);
  }
  const end = Math.min(to, until);
  const w = start.wall;
  const base = Date.UTC(w.y, w.mo, w.d); // jour de départ, arithmétique en "heure murale"
  const timeOfDay = (wallMs: number): Wall => {
    const d = new Date(wallMs);
    return { y: d.getUTCFullYear(), mo: d.getUTCMonth(), d: d.getUTCDate(), h: w.h, mi: w.mi, s: w.s };
  };

  const out: number[] = [];
  let emitted = 0;
  const push = (wallDay: number): boolean => {
    const utc = zonedToUtc(timeOfDay(wallDay), tz);
    if (utc > end) return false;
    emitted++;
    if (utc >= from) out.push(utc);
    return emitted < count;
  };

  const MAX_ITER = 5000;
  const freq = r.FREQ;
  if (freq === "WEEKLY") {
    const startDow = (new Date(base).getUTCDay() + 6) % 7; // 0 = lundi
    const days = (r.BYDAY ? r.BYDAY.split(",").map((d) => BYDAY_INDEX[d.slice(-2)]) : [startDow])
      .filter((d) => d !== undefined)
      .sort((a, b) => a - b);
    const weekStart = base - startDow * DAY;
    for (let wk = 0; wk < MAX_ITER; wk += interval) {
      for (const dow of days) {
        const day = weekStart + (wk * 7 + dow) * DAY;
        if (day < base) continue;
        if (!push(day)) return out;
      }
      if (weekStart + wk * 7 * DAY > end + DAY) break;
    }
  } else if (freq === "DAILY") {
    for (let i = 0; i < MAX_ITER; i++) if (!push(base + i * interval * DAY)) break;
  } else if (freq === "MONTHLY" || freq === "YEARLY") {
    for (let i = 0; i < MAX_ITER; i++) {
      const months = freq === "MONTHLY" ? i * interval : i * interval * 12;
      const day = Date.UTC(w.y, w.mo + months, w.d);
      if (new Date(day).getUTCDate() !== w.d) continue; // 31 février → ignoré
      if (!push(day)) break;
    }
  } else {
    out.push(zonedToUtc(w, tz));
  }
  return out;
}

/* ------------------------------------------------------------------ */
/*  Écriture                                                           */
/* ------------------------------------------------------------------ */

export interface IcsEvent {
  uid: string;
  start: string;
  end: string;
  summary: string;
  description?: string;
  location?: string;
  /** Rappel N minutes avant le début. */
  alarmMinutes?: number;
}

export function buildIcs(events: IcsEvent[], opts: { name: string; now?: Date }): string {
  const stamp = formatUtc(opts.now ?? new Date());
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Mon Agenda//FR",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeText(opts.name)}`,
    "X-WR-TIMEZONE:Europe/Paris",
    // Indique aux applis de recharger l'abonnement toutes les heures.
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
  ];
  for (const e of events) {
    lines.push(
      "BEGIN:VEVENT",
      `UID:${escapeText(e.uid)}`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${formatUtc(new Date(e.start))}`,
      `DTEND:${formatUtc(new Date(e.end))}`,
      `SUMMARY:${escapeText(e.summary)}`,
    );
    if (e.description) lines.push(`DESCRIPTION:${escapeText(e.description)}`);
    if (e.location) lines.push(`LOCATION:${escapeText(e.location)}`);
    if (e.alarmMinutes !== undefined) {
      lines.push(
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        `DESCRIPTION:${escapeText(e.summary)}`,
        `TRIGGER:-PT${Math.max(0, Math.round(e.alarmMinutes))}M`,
        "END:VALARM",
      );
    }
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}

function formatUtc(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

function escapeText(v: string): string {
  return v.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Plie les lignes à 75 octets maximum (RFC 5545 §3.1), sans couper un caractère UTF-8. */
function fold(line: string): string {
  const enc = new TextEncoder();
  if (enc.encode(line).length <= 75) return line;
  const parts: string[] = [];
  let cur = "";
  let bytes = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    const max = parts.length === 0 ? 75 : 74; // la suite commence par une espace
    if (bytes + n > max) {
      parts.push(cur);
      cur = "";
      bytes = 0;
    }
    cur += ch;
    bytes += n;
  }
  parts.push(cur);
  return parts.join("\r\n ");
}
