"use client";

/**
 * Données de l'application, partagées entre toutes les pages : stockage local, actions,
 * relecture des agendas, synchronisation et abonnement calendrier.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { normalizeRules } from "./availability";
import { buildExportEvents } from "./calendar-export";
import { CALENDAR_STALE_MS, fetchCalendar, upsertCalendar, type CalendarSource } from "./calendars";
import type { ManualEvent } from "./events";
import { removeLocalFiles } from "./files";
import { manualTask } from "./tasks";
import { busyExceptions, doneHoursByAssignment, extraFreeIntervals, rescaleOpenTasks, setTaskDone } from "./planner";
import { UNDATED_HORIZON_DAYS } from "./scheduler";
import { autoReplan, changeSteps, EMPTY_STATE, postpone, restoreState, type AppState } from "./state";
import { deleteRemote, syncOnce } from "./sync/client";
import { deriveKeys, generateCode, parseCode } from "./sync/crypto";
import { canonical, stamp, toSnapshot } from "./sync/merge";
import type { Assignment, AvailabilityRule, CreateAssignmentResponse, TaskDocLink } from "./types";

const STORAGE_KEY = "mmi-planner:v1";
const SYNC_CODE_KEY = "agenda:sync-code";

export interface TaskInput {
  title: string;
  exam?: boolean;
  oral?: boolean;
  /** ISO 8601 (UTC), ou null : sans date. */
  deadline: string | null;
  course: string | null;
  description: string | null;
}

/** Précisions sur l'échéance. */
export interface DueOptions {
  month_only?: boolean;
  exam?: boolean;
  oral?: boolean;
}

const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");

export type SyncStatus = { state: "off" | "syncing" } | { state: "ok"; at: Date } | { state: "error"; message: string };

function load(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? restoreState(JSON.parse(raw)) : EMPTY_STATE;
  } catch {
    return EMPTY_STATE;
  }
}

function useStoreValue() {
  const [state, setState] = useState<AppState>(EMPTY_STATE);
  const [loaded, setLoaded] = useState(false);
  /** Copie toujours à jour, lisible par les traitements asynchrones. */
  const ref = useRef(state);

  const write = useCallback((next: AppState) => {
    ref.current = next;
    setState(next);
    try {
      // `courses` est reconstruit au chargement : inutile de le stocker deux fois.
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...next, courses: undefined }));
    } catch {
      /* stockage plein ou désactivé : l'app reste utilisable en mémoire */
    }
  }, []);

  /** Toute action de l'utilisateur : modifier, replanifier, dater le changement. */
  const update = useCallback(
    (change: (s: AppState) => AppState) => {
      const prev = ref.current;
      const now = new Date();
      write(stamp(prev, autoReplan(change(prev), now), now));
    },
    [write],
  );

  const [syncCode, setSyncCode] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>({ state: "off" });

  useEffect(() => {
    write(autoReplan(load(), new Date()));
    setSyncCode(localStorage.getItem(SYNC_CODE_KEY));
    setLoaded(true);
  }, [write]);

  /* --------------------------- Synchronisation --------------------------- */

  /** Fusion de données distantes : replanifie seulement si quelque chose a changé. */
  const apply = useCallback(
    (merger: (s: AppState) => AppState) => {
      const prev = ref.current;
      const next = merger(prev);
      if (canonical(toSnapshot(next)) !== canonical(toSnapshot(prev))) write(autoReplan(next, new Date()));
      return ref.current;
    },
    [write],
  );

  const syncing = useRef(false);
  /** Une demande arrivée pendant un échange en cours est rejouée ensuite. */
  const again = useRef(false);
  const syncNow = useCallback(async () => {
    if (!syncCode) return;
    if (syncing.current) {
      again.current = true;
      return;
    }
    syncing.current = true;
    setSyncStatus({ state: "syncing" });
    try {
      const keys = await deriveKeys(syncCode);
      do {
        again.current = false;
        await syncOnce(keys, apply);
      } while (again.current);
      setSyncStatus({ state: "ok", at: new Date() });
    } catch (err) {
      setSyncStatus({ state: "error", message: err instanceof Error ? err.message : "Échec" });
    } finally {
      syncing.current = false;
    }
  }, [syncCode, apply]);

  // Après chaque modification (regroupées sur 2 s)…
  const content = useMemo(() => canonical(toSnapshot(state)), [state]);
  useEffect(() => {
    if (!loaded || !syncCode) return;
    const t = setTimeout(syncNow, 2000);
    return () => clearTimeout(t);
  }, [loaded, syncCode, content, syncNow]);

  const startSync = useCallback(async () => {
    const code = generateCode();
    // Les réglages de cet appareil font référence pour ceux qui le rejoindront.
    write({ ...ref.current, settingsAt: ref.current.settingsAt || new Date().toISOString() });
    await syncOnce(await deriveKeys(code), apply);
    localStorage.setItem(SYNC_CODE_KEY, code);
    setSyncCode(code);
    setSyncStatus({ state: "ok", at: new Date() });
  }, [apply, write]);

  const joinSync = useCallback(
    async (input: string) => {
      const code = parseCode(input);
      if (!code) throw new Error("Ce code est incomplet ou mal recopié.");
      const keys = await deriveKeys(code);
      // En rejoignant, les réglages déjà synchronisés l'emportent sur ceux de cet appareil.
      const before = ref.current.settingsAt;
      write({ ...ref.current, settingsAt: "" });
      const found = await syncOnce(keys, apply, false).catch((err) => {
        write({ ...ref.current, settingsAt: before });
        throw err;
      });
      if (!found) {
        write({ ...ref.current, settingsAt: before });
        throw new Error("Aucune donnée pour ce code.");
      }
      localStorage.setItem(SYNC_CODE_KEY, code);
      setSyncCode(code);
      setSyncStatus({ state: "ok", at: new Date() });
    },
    [apply, write],
  );

  const stopSync = useCallback(
    async (erase: boolean) => {
      if (erase && syncCode) await deleteRemote(await deriveKeys(syncCode));
      localStorage.removeItem(SYNC_CODE_KEY);
      setSyncCode(null);
      setSyncStatus({ state: "off" });
    },
    [syncCode],
  );

  /* -------------------------------- Agendas ------------------------------- */

  const saveCalendar = useCallback(
    (source: CalendarSource) =>
      update((s) => ({ ...s, calendars: upsertCalendar(s.calendars, source) })),
    [update],
  );

  const refreshCalendars = useCallback(
    (force = false) => {
      for (const source of ref.current.calendars) {
        if (!source.url || (!force && Date.now() - Date.parse(source.synced_at) < CALENDAR_STALE_MS)) continue;
        fetchCalendar(source.url)
          .then((events) => {
            // L'agenda a pu être retiré pendant le téléchargement.
            const current = ref.current.calendars.find((c) => c.id === source.id);
            if (current) saveCalendar({ ...current, events, synced_at: new Date().toISOString() });
          })
          .catch(() => {
            /* hors ligne : on garde la dernière version */
          });
      }
    },
    [saveCalendar],
  );

  // À l'ouverture, au retour sur l'app, puis chaque minute tant qu'elle est visible.
  const links = state.calendars.map((c) => c.url).join();
  useEffect(() => {
    if (!loaded) return;
    const wake = () => {
      if (document.visibilityState !== "visible") return;
      refreshCalendars();
      syncNow();
    };
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      write(autoReplan(ref.current, new Date()));
      wake();
    };
    refreshCalendars();
    const timer = setInterval(wake, 60_000);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [loaded, links, write, refreshCalendars, syncNow]);

  /* ---------------------- Abonnement du téléphone ------------------------- */

  const [feedError, setFeedError] = useState<string | null>(null);
  const pushed = useRef("");
  useEffect(() => {
    const feed = state.feed;
    if (!loaded || !feed) return;
    const body = JSON.stringify({ name: "Mon Agenda", events: buildExportEvents(state) });
    if (body === pushed.current) return;
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/calendar/${feed.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json", "x-calendar-secret": feed.secret },
          body,
        });
        if (!res.ok) throw new Error(`Erreur ${res.status}`);
        pushed.current = body;
        setFeedError(null);
      } catch (err) {
        setFeedError(err instanceof Error ? err.message : "Échec");
      }
    }, 1500);
    return () => clearTimeout(t);
  }, [loaded, state]);

  const setFeed = useCallback(
    async (enabled: boolean) => {
      const current = ref.current.feed;
      if (!enabled && current) {
        await fetch(`/api/calendar/${current.id}`, {
          method: "DELETE",
          headers: { "x-calendar-secret": current.secret },
        }).catch(() => null);
      }
      pushed.current = "";
      const token = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, "0")).join("");
      update((s) => ({ ...s, feed: enabled ? { id: token(), secret: token() } : null }));
    },
    [update],
  );

  /* --------------------------------- Tâches ------------------------------- */

  const estimate = useCallback(async (values: TaskInput) => {
    const s = ref.current;
    const now = Date.now();
    const deadline = values.deadline ? Date.parse(values.deadline) : now + UNDATED_HORIZON_DAYS * 86_400_000;
    const before = (list: { starts_at: string; ends_at: string }[]) =>
      list.filter((e) => Date.parse(e.ends_at) > now && Date.parse(e.starts_at) < deadline).slice(0, 2000);
    const res = await fetch("/api/assignments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...values,
        availability: s.rules,
        exceptions: before(busyExceptions(s)),
        extra_free: before(extraFreeIntervals(s)),
        tz_offset_minutes: -new Date().getTimezoneOffset(),
      }),
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      throw new Error(body?.error ?? `Erreur serveur (${res.status})`);
    }
    return (await res.json()) as CreateAssignmentResponse;
  }, []);

  const actions = useMemo(
    () => ({
      /** @param hours durée choisie ; null pour la faire estimer. */
      async addTask({ month_only, ...values }: TaskInput & DueOptions, hours: number | null): Promise<string> {
        const data = hours === null ? await estimate(values) : manualTask(values, hours, newId(), new Date());
        const assignment = { ...data.assignment, month_only, exam: values.exam, oral: values.oral };
        update((s) => ({ ...s, assignments: [...s.assignments, assignment], tasks: [...s.tasks, ...data.tasks] }));
        return assignment.id;
      },
      addEvent(event: Omit<ManualEvent, "id">) {
        update((s) => ({ ...s, events: [...s.events, { ...event, id: newId() }] }));
      },
      editEvent(id: string, patch: Partial<Omit<ManualEvent, "id">>) {
        update((s) => ({ ...s, events: s.events.map((e) => (e.id === id ? { ...e, ...patch } : e)) }));
      },
      removeEvent(id: string) {
        update((s) => ({ ...s, events: s.events.filter((e) => e.id !== id) }));
      },
      /** Titre, échéance, catégorie ou détails. */
      editTask(id: string, patch: Partial<TaskInput> & DueOptions) {
        update((s) => ({
          ...s,
          assignments: s.assignments.map((a) => (a.id === id ? { ...a, ...patch } : a)),
        }));
      },
      /** Nouvelles étapes d'après les détails (seulement si rien n'est encore fait). */
      async reestimate(id: string) {
        const a = ref.current.assignments.find((x) => x.id === id);
        if (!a) return;
        const data = await estimate({
          title: a.title,
          deadline: a.deadline,
          course: a.course,
          description: a.description ?? null,
          exam: a.exam,
          oral: a.oral,
        });
        update((s) => {
          const old = new Set(s.tasks.filter((t) => t.assignment_id === id).map((t) => t.id));
          const { ai_hours, complexity, priority, confidence, ai_rationale } = data.assignment;
          return {
            ...s,
            assignments: s.assignments.map((x) =>
              x.id === id ? { ...x, ai_hours, complexity, priority, confidence, ai_rationale, user_hours: null } : x,
            ),
            tasks: [...s.tasks.filter((t) => !old.has(t.id)), ...data.tasks.map((t) => ({ ...t, assignment_id: id }))],
            blocks: s.blocks.filter((b) => !old.has(b.task_id)),
          };
        });
      },
      setHours(id: string, hours: number) {
        update((s) => ({
          ...s,
          assignments: s.assignments.map((a) => (a.id === id ? { ...a, user_hours: hours } : a)),
          tasks: rescaleOpenTasks(s.tasks, id, hours),
        }));
      },
      editStep(stepId: string, patch: { title?: string; hours?: number }) {
        update((s) => {
          const step = s.tasks.find((t) => t.id === stepId);
          if (!step) return s;
          return changeSteps(s, step.assignment_id, (list) => list.map((t) => (t.id === stepId ? { ...t, ...patch } : t)));
        });
      },
      addStep(id: string) {
        const stepId = newId();
        update((s) =>
          changeSteps(s, id, (list) => [
            ...list,
            { id: stepId, assignment_id: id, position: list.length + 1, title: "Nouvelle étape", hours: 0.5, status: "todo" },
          ]),
        );
      },
      removeStep(stepId: string) {
        update((s) => {
          const step = s.tasks.find((t) => t.id === stepId);
          return step ? changeSteps(s, step.assignment_id, (list) => list.filter((t) => t.id !== stepId)) : s;
        });
      },
      addFiles(id: string, files: TaskDocLink[]) {
        update((s) => ({
          ...s,
          assignments: s.assignments.map((a) => (a.id === id ? { ...a, files: [...(a.files ?? []), ...files] } : a)),
        }));
      },
      removeFile(id: string, fileId: string) {
        if (ref.current.assignments.find((a) => a.id === id)?.files?.some((f) => f.id === fileId && f.local)) {
          removeLocalFiles([fileId]).catch(() => undefined);
        }
        update((s) => ({
          ...s,
          assignments: s.assignments.map((a) =>
            a.id === id ? { ...a, files: (a.files ?? []).filter((f) => f.id !== fileId) } : a,
          ),
        }));
      },
      saveQuizScore(id: string, score: number, total: number) {
        const quiz = { score, total, at: new Date().toISOString() };
        update((s) => ({ ...s, assignments: s.assignments.map((a) => (a.id === id ? { ...a, quiz } : a)) }));
      },
      /** Vide le dossier d'une tâche : ses fichiers locaux sont effacés, ceux de Drive restent chez Google. */
      deleteFolder(id: string) {
        const local = (ref.current.assignments.find((a) => a.id === id)?.files ?? []).filter((f) => f.local).map((f) => f.id);
        removeLocalFiles(local).catch(() => undefined);
        update((s) => ({
          ...s,
          assignments: s.assignments.map((a) => (a.id === id ? { ...a, files: [], folder: undefined } : a)),
        }));
      },
      setFolder(id: string, folder: NonNullable<Assignment["folder"]>) {
        const current = ref.current.assignments.find((a) => a.id === id)?.folder;
        if (current?.id === folder.id) return;
        update((s) => ({ ...s, assignments: s.assignments.map((a) => (a.id === id ? { ...a, folder } : a)) }));
      },
      toggleStep(stepId: string) {
        update((s) => {
          const step = s.tasks.find((t) => t.id === stepId);
          return step ? setTaskDone(s, stepId, step.status !== "done") : s;
        });
      },
      toggleDone(id: string) {
        update((s) => ({
          ...s,
          assignments: s.assignments.map((a) => (a.id === id ? { ...a, status: a.status === "done" ? "todo" : "done" } : a)),
        }));
      },
      remove(id: string) {
        update((s) => {
          const steps = new Set(s.tasks.filter((t) => t.assignment_id === id).map((t) => t.id));
          return {
            ...s,
            assignments: s.assignments.filter((a) => a.id !== id),
            tasks: s.tasks.filter((t) => !steps.has(t.id)),
            blocks: s.blocks.filter((b) => !steps.has(b.task_id)),
          };
        });
      },
      setSessionDone(blockIds: string[], done: boolean) {
        const ids = new Set(blockIds);
        update((s) => ({
          ...s,
          blocks: s.blocks.map((b) => (ids.has(b.id) ? { ...b, status: done ? "done" : "planned" } : b)),
        }));
      },
      postponeSession(blockIds: string[]) {
        update((s) => postpone(s, blockIds, new Date()));
      },
      setRules(rules: AvailabilityRule[]) {
        update((s) => ({ ...s, rules: normalizeRules(rules) }));
      },
      setUseGaps(enabled: boolean) {
        update((s) => ({ ...s, gapSettings: { ...s.gapSettings, enabled } }));
      },
      /** Nom de l'agenda et noms affichés de ses événements. */
      editCalendar(id: string, patch: Partial<Pick<CalendarSource, "label" | "keepParts" | "names">>) {
        update((s) => ({ ...s, calendars: s.calendars.map((c) => (c.id === id ? { ...c, ...patch } : c)) }));
      },
      removeCalendar(id: string) {
        update((s) => ({ ...s, calendars: s.calendars.filter((c) => c.id !== id) }));
      },
    }),
    [estimate, update],
  );

  const doneHours = useMemo(() => doneHoursByAssignment(state.tasks, state.blocks), [state.tasks, state.blocks]);

  return {
    state,
    loaded,
    doneHours,
    ...actions,
    saveCalendar,
    refreshCalendars,
    syncCode,
    syncStatus,
    syncNow,
    startSync,
    joinSync,
    stopSync,
    setFeed,
    feedError,
  };
}

const StoreContext = createContext<ReturnType<typeof useStoreValue> | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const value = useStoreValue();
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const value = useContext(StoreContext);
  if (!value) throw new Error("useStore doit être utilisé dans StoreProvider");
  return value;
}
