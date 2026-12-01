/**
 * État de l'application et opérations pures dessus (sans React), testables.
 */
import { normalizeRules } from "./availability";
import type { CalendarSource } from "./calendars";
import { allEvents, type ManualEvent } from "./events";
import { DEFAULT_GAP_SETTINGS, type GapSettings } from "./gaps";
import { replan, type PlannerState } from "./planner";
import { DESCRIPTION_MAX, type AvailabilityRule, type CourseEvent, type Task, type TimeBlock } from "./types";

/** Abonnement « sessions dans le calendrier du téléphone ». */
export interface CalendarFeed {
  id: string;
  secret: string;
}

export interface AppState extends PlannerState {
  /** Tout ce qui occupe l'agenda (dérivé de `calendars` et `events`). */
  courses: CourseEvent[];
  /** Événements ajoutés à la main. */
  events: ManualEvent[];
  calendars: CalendarSource[];
  gapSettings: GapSettings;
  feed: CalendarFeed | null;
  /* Suivi des modifications, pour fusionner deux appareils (voir lib/sync/merge.ts). */
  /** Dernière modification de chaque tâche et événement. */
  stamps: Record<string, string>;
  /** Tâches et événements supprimés → date de suppression. */
  deleted: Record<string, string>;
  /** Dernière modification des réglages ("" = jamais touchés). */
  settingsAt: string;
}

const DEFAULT_RULES: AvailabilityRule[] = [
  ...[1, 2, 3, 4, 5].map((weekday) => ({ weekday, start_time: "18:00", end_time: "20:00" })),
  { weekday: 6, start_time: "10:00", end_time: "12:00" },
  { weekday: 6, start_time: "14:00", end_time: "16:00" },
];

export const EMPTY_STATE: AppState = {
  assignments: [],
  tasks: [],
  blocks: [],
  rules: DEFAULT_RULES,
  exceptions: [],
  courses: [],
  events: [],
  calendars: [],
  gapSettings: DEFAULT_GAP_SETTINGS,
  feed: null,
  stamps: {},
  deleted: {},
  settingsAt: "",
};

/** Données enregistrées par les versions précédentes. */
type Saved = Partial<Omit<AppState, "assignments">> & {
  assignments?: (AppState["assignments"][number] & {
    documents?: { name: string; markdown: string }[];
  })[];
  timetable?: Omit<CalendarSource, "id" | "events"> | null;
};

/** Relit des données enregistrées (y compris d'anciens formats). */
export function restoreState(saved: Saved): AppState {
  const calendars =
    saved.calendars ??
    (saved.timetable ? [{ ...saved.timetable, id: "legacy", events: saved.courses ?? [] }] : []);
  // Anciens documents joints : leur texte rejoint les détails de la tâche.
  const assignments = (saved.assignments ?? []).map(({ documents, ...a }) => {
    if (!documents?.length) return a;
    const text = [a.description, ...documents.map((d) => `# ${d.name}\n${d.markdown}`)].filter(Boolean).join("\n\n");
    return { ...a, description: text.slice(0, DESCRIPTION_MAX) };
  });
  return {
    ...EMPTY_STATE,
    ...saved,
    assignments,
    tasks: saved.tasks ?? [],
    // L'ancien statut « sautée » n'existe plus.
    blocks: (saved.blocks ?? []).filter((b) => b.status !== "skipped"),
    rules: normalizeRules(saved.rules ?? DEFAULT_RULES),
    exceptions: saved.exceptions ?? [],
    calendars,
    events: saved.events ?? [],
    courses: allEvents(calendars, saved.events ?? [], new Date()),
    gapSettings: { ...DEFAULT_GAP_SETTINGS, ...saved.gapSettings },
  };
}

const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

/**
 * Replanification automatique. Les sessions d'aujourd'hui déjà commencées restent en place,
 * pour pouvoir les cocher même après leur heure.
 */
export function autoReplan(state: AppState, now: Date): AppState {
  const started = new Set(
    state.blocks
      .filter((b) => {
        const start = new Date(b.starts_at);
        return b.status === "planned" && !b.locked && start <= now && sameDay(start, now);
      })
      .map((b) => b.id),
  );
  const lock = (blocks: TimeBlock[], locked: boolean) =>
    blocks.map((b) => (started.has(b.id) ? { ...b, locked } : b));
  const courses = allEvents(state.calendars, state.events, now);
  const out = replan({ ...state, courses, blocks: lock(state.blocks, true) }, now);
  return { ...state, courses, assignments: out.assignments, blocks: lock(out.blocks, false) };
}

/** Ajoute, modifie ou retire des étapes d'une tâche ; sa durée devient leur somme. */
export function changeSteps(state: AppState, assignmentId: string, change: (steps: Task[]) => Task[]): AppState {
  const own = state.tasks.filter((t) => t.assignment_id === assignmentId).sort((a, b) => a.position - b.position);
  const next = change(own).map((t, i) => ({ ...t, position: i + 1 }));
  if (next.length === 0) return state;
  const before = new Map(own.map((t) => [t.id, t]));
  // Une étape retirée ou raccourcie ne garde pas ses sessions encore prévues.
  const stale = new Set(own.filter((t) => next.find((n) => n.id === t.id)?.hours !== t.hours).map((t) => t.id));
  const removed = new Set([...before.keys()].filter((id) => !next.some((n) => n.id === id)));
  const total = next.reduce((sum, t) => sum + t.hours, 0);
  return {
    ...state,
    tasks: [...state.tasks.filter((t) => t.assignment_id !== assignmentId), ...next],
    blocks: state.blocks.filter(
      (b) => !removed.has(b.task_id) && !(stale.has(b.task_id) && b.status === "planned"),
    ),
    assignments: state.assignments.map((a) => (a.id === assignmentId ? { ...a, user_hours: total } : a)),
  };
}

/** « Reporter » : le créneau devient indisponible, le travail sera replacé ailleurs. */
export function postpone(state: AppState, blockIds: string[], now: Date): AppState {
  const ids = new Set(blockIds);
  const moved = state.blocks.filter((b) => ids.has(b.id));
  const yesterday = now.getTime() - 86_400_000;
  return {
    ...state,
    blocks: state.blocks.filter((b) => !ids.has(b.id)),
    exceptions: [
      ...state.exceptions.filter((e) => Date.parse(e.ends_at) > yesterday),
      ...moved.map((b) => ({ starts_at: b.starts_at, ends_at: b.ends_at, reason: "Reporté" })),
    ],
  };
}
