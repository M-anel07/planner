/**
 * Fusion de deux appareils.
 *
 * Chaque tâche (avec ses étapes et ses sessions faites) porte la date de sa dernière
 * modification : la plus récente gagne, tâche par tâche. Deux ajouts faits chacun de son côté
 * sont donc conservés. Les réglages (créneaux, agendas) forment un seul bloc daté.
 * Les sessions prévues ne sont pas synchronisées : chaque appareil les recalcule.
 */
import type { CalendarSource } from "../calendars";
import { allEvents, type ManualEvent } from "../events";
import type { AppState } from "../state";

export type Snapshot = Pick<
  AppState,
  "assignments" | "tasks" | "blocks" | "events" | "exceptions" | "rules" | "gapSettings" | "feed" | "calendars" | "stamps" | "deleted" | "settingsAt"
>;

const byKey = <T>(list: T[], key: (x: T) => string) =>
  [...list].sort((a, b) => (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0));

/** Les événements d'un agenda lié ne sont pas envoyés : chaque appareil relit le lien. */
const withoutLinkedEvents = (calendars: CalendarSource[]) =>
  calendars.map((c) => (c.url ? { ...c, events: [], synced_at: new Date(0).toISOString() } : c));

/** Ce qui est envoyé au serveur, dans un ordre stable (comparable). */
export function toSnapshot(s: AppState): Snapshot {
  return {
    assignments: byKey(s.assignments, (a) => a.id).map((a) => ({ ...a, urgency_score: 0, feasible: true })),
    tasks: byKey(s.tasks, (t) => t.id),
    blocks: byKey(s.blocks.filter((b) => b.status === "done"), (b) => b.id),
    events: byKey(s.events, (e) => e.id),
    exceptions: byKey(s.exceptions, (e) => e.starts_at + e.ends_at),
    rules: s.rules,
    gapSettings: s.gapSettings,
    feed: s.feed,
    calendars: byKey(withoutLinkedEvents(s.calendars), (c) => c.id),
    stamps: s.stamps,
    deleted: s.deleted,
    settingsAt: s.settingsAt,
  };
}

/** JSON à clés triées : deux contenus identiques donnent la même chaîne. */
export function canonical(value: unknown): string {
  return JSON.stringify(value, (_k, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1)))
      : v,
  );
}

/** Contenu d'une tâche (hors valeurs recalculées en permanence). */
function signature(s: AppState, id: string): string {
  const a = s.assignments.find((x) => x.id === id);
  const tasks = byKey(s.tasks.filter((t) => t.assignment_id === id), (t) => t.id);
  const taskIds = new Set(tasks.map((t) => t.id));
  const done = byKey(s.blocks.filter((b) => b.status === "done" && taskIds.has(b.task_id)), (b) => b.id);
  return canonical([a && { ...a, urgency_score: 0, feasible: true }, tasks, done]);
}

const settingsSignature = (s: AppState) =>
  canonical([
    s.rules,
    s.gapSettings,
    s.feed,
    byKey(s.calendars, (c) => c.id).map((c) => [c.id, c.url, c.label, c.keepParts, c.names, c.url ? null : c.events]),
  ]);

/** Date les changements faits entre deux états (à appeler après chaque action locale). */
export function stamp(prev: AppState, next: AppState, now: Date): AppState {
  const at = now.toISOString();
  const stamps = { ...next.stamps };
  const deleted = { ...next.deleted };
  const ids = new Set(next.assignments.map((a) => a.id));
  for (const a of prev.assignments) {
    if (ids.has(a.id)) continue;
    deleted[a.id] = at;
    delete stamps[a.id];
  }
  for (const id of ids) if (signature(prev, id) !== signature(next, id)) stamps[id] = at;

  const before = new Map(prev.events.map((e) => [e.id, canonical(e)]));
  for (const e of next.events) {
    if (before.get(e.id) !== canonical(e)) stamps[e.id] = at;
    before.delete(e.id);
  }
  for (const id of before.keys()) {
    deleted[id] = at;
    delete stamps[id];
  }
  const settingsAt = settingsSignature(prev) === settingsSignature(next) ? next.settingsAt : at;
  return { ...next, stamps, deleted, settingsAt };
}

/** Fusionne la version du serveur dans l'état local. À suivre d'une replanification. */
export function merge(local: AppState, remote: Snapshot): AppState {
  const ids = new Set([...local.assignments, ...remote.assignments].map((a) => a.id));
  const deleted = { ...local.deleted };
  for (const [id, at] of Object.entries(remote.deleted)) if (!deleted[id] || at > deleted[id]) deleted[id] = at;

  const out: Pick<AppState, "assignments" | "tasks" | "blocks" | "stamps"> = {
    assignments: [],
    tasks: [],
    blocks: [],
    stamps: {},
  };
  for (const id of ids) {
    const mine = local.assignments.find((a) => a.id === id);
    const theirs = remote.assignments.find((a) => a.id === id);
    const useRemote = !mine || (!!theirs && (remote.stamps[id] ?? "") > (local.stamps[id] ?? ""));
    const side = useRemote ? remote : local;
    const at = side.stamps[id] ?? "";
    if (deleted[id] && deleted[id] >= at) continue;
    const assignment = useRemote ? theirs! : mine;
    const tasks = side.tasks.filter((t) => t.assignment_id === id);
    const taskIds = new Set(tasks.map((t) => t.id));
    out.assignments.push(assignment);
    out.tasks.push(...tasks);
    out.blocks.push(...side.blocks.filter((b) => taskIds.has(b.task_id)));
    if (at) out.stamps[id] = at;
  }

  const events: ManualEvent[] = [];
  const theirEvents = remote.events ?? []; // copie envoyée par une version antérieure
  for (const id of new Set([...local.events, ...theirEvents].map((e) => e.id))) {
    const mine = local.events.find((e) => e.id === id);
    const theirs = theirEvents.find((e) => e.id === id);
    const useRemote = !mine || (!!theirs && (remote.stamps[id] ?? "") > (local.stamps[id] ?? ""));
    const at = (useRemote ? remote : local).stamps[id] ?? "";
    if (deleted[id] && deleted[id] >= at) continue;
    events.push(useRemote ? theirs! : mine);
    if (at) out.stamps[id] = at;
  }

  const exceptions = new Map(
    [...local.exceptions, ...remote.exceptions].map((e) => [e.starts_at + e.ends_at, e]),
  );

  let settings: Pick<AppState, "rules" | "gapSettings" | "feed" | "calendars" | "settingsAt"> = local;
  if (remote.settingsAt > local.settingsAt) {
    settings = {
      rules: remote.rules,
      gapSettings: remote.gapSettings,
      feed: remote.feed,
      settingsAt: remote.settingsAt,
      // Un agenda lié déjà téléchargé ici garde ses événements.
      calendars: remote.calendars.map((c) => {
        const known = c.url ? local.calendars.find((x) => x.url === c.url) : undefined;
        return known ? { ...c, events: known.events, synced_at: known.synced_at } : c;
      }),
    };
  }

  return {
    ...local,
    ...out,
    events,
    deleted,
    exceptions: [...exceptions.values()],
    rules: settings.rules,
    gapSettings: settings.gapSettings,
    feed: settings.feed,
    calendars: settings.calendars,
    settingsAt: settings.settingsAt,
    courses: allEvents(settings.calendars, events, new Date()),
  };
}
