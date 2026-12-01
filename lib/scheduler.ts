/**
 * Moteur de planification déterministe (aucun appel IA).
 *
 * Place les sous-tâches des devoirs dans les disponibilités récurrentes de l'étudiant :
 *  - tâches sans date placées après les autres, sur 4 semaines, 2 h par jour au plus ;
 *  - travail commencé 2 semaines avant l'échéance (plus tôt si nécessaire) ;
 *  - devoirs triés par date de rendu (la plus proche d'abord : plus le rendu est loin, moins
 *    c'est prioritaire), puis urgency_score décroissant en cas d'égalité ;
 *  - sous-tâches placées dans l'ordre `position`, chronologiquement croissantes ;
 *  - sessions de 2h maximum, séparées par une pause ;
 *  - rien dans les 12h précédant la deadline ;
 *  - lissage sur plusieurs jours (plafond quotidien par devoir) plutôt que tout la veille ;
 *  - blocs `done` et blocs `locked` conservés tels quels.
 *
 * Fuseau horaire : les règles ("18:00") sont exprimées en heure murale du client.
 * On travaille avec un décalage fixe `tzOffsetMinutes` (minutes à l'est d'UTC) pour que le
 * résultat soit identique côté serveur et côté navigateur. Un changement d'heure (DST) dans la
 * période planifiée décale les créneaux d'une heure au-delà de la bascule ; replanifier après
 * la bascule corrige ce décalage.
 */
import type {
  AssignmentWithTasks,
  AvailabilityException,
  AvailabilityRule,
  TimeBlock,
} from "./types";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

export interface SchedulerOptions {
  userId?: string;
  /** Durée max d'une session continue (h). Défaut : 2. */
  maxBlockHours?: number;
  /** Pause imposée entre deux sessions dans une même plage libre (min). Défaut : 15. */
  breakMinutes?: number;
  /** Marge de sécurité avant la deadline (h). Défaut : 12. */
  deadlineBufferHours?: number;
  /** On évite de créer des fragments plus courts que ça, sauf pour finir une tâche (min). Défaut : 30. */
  minBlockMinutes?: number;
  /** Décalage du fuseau du client, en minutes à l'est d'UTC. Défaut : fuseau de l'environnement. */
  tzOffsetMinutes?: number;
  idFactory?: () => string;
}

export interface ScheduleInput {
  assignments: AssignmentWithTasks[];
  rules: AvailabilityRule[];
  exceptions?: AvailabilityException[];
  /** Créneaux libres ponctuels en plus des règles hebdomadaires (ex : trous entre deux cours). */
  extraFree?: { starts_at: string; ends_at: string }[];
  /** Planning actuel : les blocs done / locked sont conservés, le reste est régénéré. */
  existingBlocks?: TimeBlock[];
  /** Début de la période (en général : maintenant). */
  from: Date;
  /** Fin de la période. Défaut : deadline la plus lointaine. */
  to?: Date;
  options?: SchedulerOptions;
}

export interface AssignmentPlanReport {
  assignment_id: string;
  title: string;
  required_hours: number;
  scheduled_hours: number;
  unscheduled_hours: number;
  feasible: boolean;
}

export interface ScheduleResult {
  /** Planning complet : blocs conservés + blocs générés, triés chronologiquement. */
  blocks: TimeBlock[];
  /** Uniquement les blocs générés par ce calcul. */
  newBlocks: TimeBlock[];
  hasConflicts: boolean;
  /** Devoirs dont tout le travail n'a pas pu être placé avant (deadline − marge). */
  infeasible: AssignmentPlanReport[];
  reports: AssignmentPlanReport[];
}

interface Interval {
  start: number;
  end: number;
}

interface ResolvedOptions {
  userId: string;
  maxBlockMin: number;
  breakMin: number;
  bufferMs: number;
  minBlockMin: number;
  tzOffsetMinutes: number;
  idFactory: () => string;
}

/* ------------------------------------------------------------------ */
/*  API publique                                                       */
/* ------------------------------------------------------------------ */

export function scheduleAssignments(input: ScheduleInput): ScheduleResult {
  const opts = resolveOptions(input.options, input.from);
  const from = ceilToQuarter(input.from.getTime());
  const existing = input.existingBlocks ?? [];

  const activeAssignments = input.assignments.filter((a) => a.status !== "done");
  const horizon = from + UNDATED_HORIZON_DAYS * 24 * HOUR;
  const maxDeadline = Math.max(from, ...activeAssignments.map((a) => (a.deadline ? Date.parse(a.deadline) : horizon)));
  const to = input.to ? input.to.getTime() : maxDeadline;

  // 1. Blocs conservés : faits, ou épinglés et toujours prévus.
  const preserved = existing.filter(isPreserved);
  const preservedMinutesByTask = new Map<string, number>();
  for (const b of preserved) {
    const m = (Date.parse(b.ends_at) - Date.parse(b.starts_at)) / MINUTE;
    preservedMinutesByTask.set(b.task_id, (preservedMinutesByTask.get(b.task_id) ?? 0) + m);
  }

  // 2. Créneaux disponibles = disponibilités − exceptions − blocs conservés (+ pause autour).
  const busy: Interval[] = [
    ...(input.exceptions ?? []).map((e) => ({ start: Date.parse(e.starts_at), end: Date.parse(e.ends_at) })),
    ...preserved.map((b) => ({
      start: Date.parse(b.starts_at) - opts.breakMin * MINUTE,
      end: Date.parse(b.ends_at) + opts.breakMin * MINUTE,
    })),
  ];
  const free = subtractIntervals(availableIntervals(input.rules, input.extraFree, from, to, opts.tzOffsetMinutes), busy);
  let slots = splitIntoSessions(free, opts.maxBlockMin, opts.breakMin);

  // 3. Ordre de traitement : rendu le plus proche d'abord.
  const ordered = [...activeAssignments].sort(compareByPriority);

  const newBlocks: TimeBlock[] = [];
  const reports: AssignmentPlanReport[] = [];

  for (const assignment of ordered) {
    const work = remainingWork(assignment, preservedMinutesByTask);
    const requiredMin = work.reduce((s, w) => s + w.minutes, 0);
    const dated = assignment.deadline !== null;
    const limit = assignment.deadline ? Date.parse(assignment.deadline) - opts.bufferMs : horizon;

    // Une échéance lointaine ne remplit pas le planning dès aujourd'hui.
    const begin = dated ? Math.max(from, ceilToQuarter(limit - leadDays(requiredMin) * 24 * HOUR)) : from;

    let placed: Placement[] = [];
    let leftover = requiredMin;

    if (requiredMin > 0) {
      // Passe 1 : plafond quotidien → étalement sur tous les jours disponibles.
      const plan = (start: number) => {
        // Sans date : une session par jour au plus, dès que possible.
        const cap = dated ? dailyCap(slots, start, limit, requiredMin, opts) : opts.maxBlockMin;
        // Passe 1 : plafond quotidien → étalement sur tous les jours disponibles.
        const first = placeWork(work, slots, start, limit, cap, opts);
        // Passe 2 : si le lissage ne suffit pas, on lève le plafond.
        return dated && first.leftover > 0 && Number.isFinite(cap)
          ? placeWork(work, slots, start, limit, Infinity, opts)
          : first;
      };
      let attempt = plan(begin);
      // Pas assez de temps dans cette période : on commence plus tôt.
      if (attempt.leftover > 0 && begin > from) attempt = plan(from);
      placed = attempt.placements;
      leftover = attempt.leftover;
      slots = attempt.slots;
    }

    for (const p of placed) {
      newBlocks.push({
        id: opts.idFactory(),
        user_id: opts.userId,
        task_id: p.taskId,
        starts_at: new Date(p.start).toISOString(),
        ends_at: new Date(p.end).toISOString(),
        status: "planned",
        locked: false,
      });
    }

    reports.push({
      assignment_id: assignment.id,
      title: assignment.title,
      required_hours: requiredMin / 60,
      scheduled_hours: (requiredMin - leftover) / 60,
      unscheduled_hours: leftover / 60,
      // Sans échéance, rien n'est jamais « en retard » : le reste sera placé plus tard.
      feasible: !dated || leftover === 0,
    });
  }

  const infeasible = reports.filter((r) => !r.feasible);
  const blocks = [...preserved, ...newBlocks].sort(
    (a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at),
  );

  return { blocks, newBlocks, hasConflicts: infeasible.length > 0, infeasible, reports };
}

/**
 * Ordre de priorité des devoirs : date de rendu la plus proche d'abord,
 * puis score d'urgence décroissant, puis id (ordre stable).
 */
export function compareByPriority(
  a: { deadline: string | null; urgency_score: number; id: string },
  b: { deadline: string | null; urgency_score: number; id: string },
): number {
  const due = (d: string | null) => (d ? Date.parse(d) : Number.MAX_SAFE_INTEGER);
  return (
    due(a.deadline) - due(b.deadline) ||
    b.urgency_score - a.urgency_score ||
    a.id.localeCompare(b.id)
  );
}

/**
 * Heures libres entre `from` et `to` (disponibilités − exceptions − blocs occupés).
 * Sert au calcul de la "pression" du Score d'Urgence.
 */
export function computeFreeHours(
  rules: AvailabilityRule[],
  exceptions: AvailabilityException[],
  from: Date,
  to: Date,
  tzOffsetMinutes = defaultTzOffset(from),
  extraFree: { starts_at: string; ends_at: string }[] = [],
): number {
  if (to.getTime() <= from.getTime()) return 0;
  const free = subtractIntervals(
    availableIntervals(rules, extraFree, from.getTime(), to.getTime(), tzOffsetMinutes),
    exceptions.map((e) => ({ start: Date.parse(e.starts_at), end: Date.parse(e.ends_at) })),
  );
  return free.reduce((s, i) => s + (i.end - i.start), 0) / HOUR;
}

/** Durée sur laquelle les tâches sans date sont planifiées. */
export const UNDATED_HORIZON_DAYS = 28;

/** Jours avant l'échéance où le travail commence : 2 semaines, davantage pour un gros projet. */
export const leadDays = (requiredMin: number) => Math.max(14, Math.ceil((requiredMin / 60) * 1.5));

export const DEFAULT_SCHEDULER_OPTIONS = {
  maxBlockHours: 2,
  breakMinutes: 15,
  deadlineBufferHours: 12,
  minBlockMinutes: 30,
} as const;

/** Décalage du fuseau de l'environnement d'exécution à une date donnée (minutes à l'est d'UTC). */
export function defaultTzOffset(at: Date = new Date()): number {
  return -at.getTimezoneOffset();
}

/* ------------------------------------------------------------------ */
/*  Placement                                                          */
/* ------------------------------------------------------------------ */

interface WorkItem {
  taskId: string;
  minutes: number;
}

interface Placement {
  taskId: string;
  start: number;
  end: number;
}

function isPreserved(b: TimeBlock): boolean {
  return b.status === "done" || (b.locked && b.status === "planned");
}

function remainingWork(a: AssignmentWithTasks, preservedByTask: Map<string, number>): WorkItem[] {
  return [...a.tasks]
    .sort((x, y) => x.position - y.position)
    .filter((t) => t.status !== "done")
    .map((t) => {
      const total = Math.round((t.hours * 60) / 15) * 15;
      const already = preservedByTask.get(t.id) ?? 0;
      return { taskId: t.id, minutes: Math.max(0, floorTo15(total - already)) };
    })
    .filter((w) => w.minutes > 0);
}

/**
 * Plafond de minutes par jour pour un devoir : travail / nb de jours ayant du temps libre
 * avant la limite, arrondi au quart d'heure supérieur, jamais sous la taille minimale de bloc.
 */
function dailyCap(
  slots: Interval[],
  from: number,
  limit: number,
  requiredMin: number,
  opts: ResolvedOptions,
): number {
  const days = new Set<string>();
  for (const s of slots) {
    const start = Math.max(s.start, from);
    const end = Math.min(s.end, limit);
    if ((end - start) / MINUTE >= Math.min(opts.minBlockMin, requiredMin)) {
      days.add(dayKey(start, opts.tzOffsetMinutes));
    }
  }
  if (days.size === 0) return Infinity;
  // Arrondi à la demi-heure supérieure : évite les fragments de 15 min.
  return Math.max(opts.minBlockMin, Math.ceil(requiredMin / days.size / 30 - 1e-9) * 30);
}

/**
 * Place les sous-tâches dans l'ordre, chacune strictement après la précédente.
 * Ne modifie pas `slots` : renvoie une nouvelle liste de créneaux restants.
 */
function placeWork(
  work: WorkItem[],
  sourceSlots: Interval[],
  from: number,
  limit: number,
  capMin: number,
  opts: ResolvedOptions,
): { placements: Placement[]; leftover: number; slots: Interval[] } {
  const slots = sourceSlots.map((s) => ({ ...s }));
  const placements: Placement[] = [];
  const usedPerDay = new Map<string, number>();
  let cursor = from;
  let leftover = 0;

  for (let w = 0; w < work.length; w++) {
    let rem = work[w].minutes;

    for (let i = 0; i < slots.length && rem > 0; i++) {
      const slot = slots[i];
      const start = Math.max(slot.start, cursor);
      const end = Math.min(slot.end, limit);
      if (end <= start) continue;

      const day = dayKey(start, opts.tzOffsetMinutes);
      const usedToday = usedPerDay.get(day) ?? 0;
      let dayRoom = capMin - usedToday;
      // Une sous-tâche courte (≤ 1 session) n'est jamais fragmentée par le lissage :
      // sur un jour encore vierge pour ce devoir, elle passe d'un seul bloc.
      if (usedToday === 0 && rem === work[w].minutes && rem <= opts.maxBlockMin) {
        dayRoom = Math.max(dayRoom, rem);
      }
      const usable = floorTo15(Math.min((end - start) / MINUTE, dayRoom));
      const chunk = Math.min(rem, usable);
      if (chunk <= 0) continue;
      // Pas de micro-fragment, sauf s'il termine la sous-tâche.
      if (chunk < opts.minBlockMin && chunk < rem) continue;

      const chunkEnd = start + chunk * MINUTE;
      placements.push({ taskId: work[w].taskId, start, end: chunkEnd });

      // Le créneau est consommé sur [start, chunkEnd] ; on garde ce qui reste avant et après.
      const pieces: Interval[] = [];
      const hasLeft = start - slot.start >= 15 * MINUTE;
      if (hasLeft) pieces.push({ start: slot.start, end: start });
      if (slot.end - chunkEnd >= 15 * MINUTE) pieces.push({ start: chunkEnd, end: slot.end });
      slots.splice(i, 1, ...pieces);
      // La prochaine itération doit examiner le reliquat droit (même session, tâche suivante).
      i += (hasLeft ? 1 : 0) - 1;

      usedPerDay.set(day, (usedPerDay.get(day) ?? 0) + chunk);
      rem -= chunk;
      cursor = chunkEnd;
    }

    if (rem > 0) {
      // Plus de place pour cette sous-tâche : les suivantes ne peuvent pas passer avant.
      leftover += rem + work.slice(w + 1).reduce((s, x) => s + x.minutes, 0);
      break;
    }
  }

  return { placements, leftover, slots };
}

/* ------------------------------------------------------------------ */
/*  Intervalles & heure murale                                         */
/* ------------------------------------------------------------------ */

/** Règles hebdomadaires développées + créneaux ponctuels, fusionnés et bornés à [from, to]. */
function availableIntervals(
  rules: AvailabilityRule[],
  extra: { starts_at: string; ends_at: string }[] | undefined,
  from: number,
  to: number,
  off: number,
): Interval[] {
  const extraIv = (extra ?? [])
    .map((e) => ({ start: Math.max(Date.parse(e.starts_at), from), end: Math.min(Date.parse(e.ends_at), to) }))
    .filter((i) => i.end > i.start);
  return mergeIntervals([...expandRules(rules, from, to, off), ...extraIv]);
}

/** Développe les règles hebdomadaires en intervalles UTC concrets dans [from, to]. */
function expandRules(rules: AvailabilityRule[], from: number, to: number, off: number): Interval[] {
  if (to <= from || rules.length === 0) return [];
  const out: Interval[] = [];
  const first = wallDate(from, off);
  // On commence la veille pour attraper une plage qui chevaucherait minuit.
  for (let i = -1; ; i++) {
    const dayStartUtc = Date.UTC(first.y, first.m, first.d + i) - off * MINUTE;
    if (dayStartUtc > to) break;
    const weekday = new Date(dayStartUtc + off * MINUTE).getUTCDay() || 7;
    for (const r of rules) {
      if (r.weekday !== weekday) continue;
      const start = Math.max(dayStartUtc + toMinutes(r.start_time) * MINUTE, from);
      const end = Math.min(dayStartUtc + toMinutes(r.end_time) * MINUTE, to);
      if (end > start) out.push({ start, end });
    }
  }
  return mergeIntervals(out);
}

function mergeIntervals(list: Interval[]): Interval[] {
  const sorted = [...list].sort((a, b) => a.start - b.start);
  const out: Interval[] = [];
  for (const iv of sorted) {
    const last = out[out.length - 1];
    if (last && iv.start <= last.end) last.end = Math.max(last.end, iv.end);
    else out.push({ ...iv });
  }
  return out;
}

function subtractIntervals(base: Interval[], cuts: Interval[]): Interval[] {
  const sortedCuts = mergeIntervals(cuts.filter((c) => c.end > c.start));
  const out: Interval[] = [];
  for (const iv of base) {
    let pieces: Interval[] = [{ ...iv }];
    for (const c of sortedCuts) {
      if (c.end <= iv.start || c.start >= iv.end) continue;
      pieces = pieces.flatMap((p) => {
        if (c.end <= p.start || c.start >= p.end) return [p];
        const res: Interval[] = [];
        if (c.start > p.start) res.push({ start: p.start, end: c.start });
        if (c.end < p.end) res.push({ start: c.end, end: p.end });
        return res;
      });
    }
    out.push(...pieces.filter((p) => p.end - p.start >= 15 * MINUTE));
  }
  return out;
}

/** Découpe une plage libre en sessions de `maxMin` max, séparées de `breakMin`. */
function splitIntoSessions(free: Interval[], maxMin: number, breakMin: number): Interval[] {
  const out: Interval[] = [];
  for (const iv of free) {
    let cursor = iv.start;
    while (iv.end - cursor >= 15 * MINUTE) {
      const end = Math.min(cursor + maxMin * MINUTE, iv.end);
      out.push({ start: cursor, end });
      cursor = end + breakMin * MINUTE;
    }
  }
  return out;
}

function wallDate(ms: number, off: number) {
  const d = new Date(ms + off * MINUTE);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate() };
}

function dayKey(ms: number, off: number): string {
  const { y, m, d } = wallDate(ms, off);
  return `${y}-${m + 1}-${d}`;
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

const floorTo15 = (min: number) => Math.floor(min / 15 + 1e-9) * 15;
const ceilToQuarter = (ms: number) => Math.ceil(ms / (15 * MINUTE)) * 15 * MINUTE;

function resolveOptions(o: SchedulerOptions | undefined, from: Date): ResolvedOptions {
  const d = DEFAULT_SCHEDULER_OPTIONS;
  return {
    userId: o?.userId ?? "local-user",
    maxBlockMin: Math.round((o?.maxBlockHours ?? d.maxBlockHours) * 60),
    breakMin: o?.breakMinutes ?? d.breakMinutes,
    bufferMs: (o?.deadlineBufferHours ?? d.deadlineBufferHours) * HOUR,
    minBlockMin: o?.minBlockMinutes ?? d.minBlockMinutes,
    tzOffsetMinutes: o?.tzOffsetMinutes ?? defaultTzOffset(from),
    idFactory: o?.idFactory ?? defaultId,
  };
}

function defaultId(): string {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  return `blk_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
}
