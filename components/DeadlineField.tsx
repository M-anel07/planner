"use client";

import { endOfMonth } from "@/lib/tasks";
import type { Assignment, Repeat } from "@/lib/types";
import { addDays, monthFmt, toDateInput } from "@/lib/ui";
import Choices from "./Choices";

export interface DeadlineValue {
  mode: "date" | "month" | "none";
  /** Valeur d'un champ datetime-local. */
  date: string;
  /** « AAAA-MM » */
  month: string;
  repeat: Repeat | null;
}

const monthKey = (d: Date) => toDateInput(d).slice(0, 7);

/** Les 18 prochains mois, plus celui déjà choisi. */
function monthOptions(selected: string) {
  const now = new Date();
  const keys = Array.from({ length: 18 }, (_, i) => monthKey(new Date(now.getFullYear(), now.getMonth() + i, 1)));
  if (!keys.includes(selected)) keys.unshift(selected);
  return keys.map((key) => ({ key, label: monthFmt.format(new Date(`${key}-15T12:00:00`)) }));
}

export function initialDeadline(task?: Assignment): DeadlineValue {
  const inAWeek = addDays(new Date(), 7);
  inAWeek.setHours(23, 59, 0, 0);
  const current = task?.deadline ? new Date(task.deadline) : null;
  return {
    mode: !task ? "date" : !current ? "none" : task.month_only ? "month" : "date",
    date: toDateInput(current ?? inAWeek),
    month: monthKey(current ?? new Date(new Date().getFullYear(), new Date().getMonth() + 1, 1)),
    repeat: task?.repeat ?? null,
  };
}

/** Valeur saisie → champs de la tâche, ou message d'erreur. */
export function readDeadline(
  v: DeadlineValue,
): { deadline: string | null; month_only: boolean; repeat: Repeat | null } | string {
  if (v.mode === "none") return { deadline: null, month_only: false, repeat: null };
  if (v.mode === "month") return { deadline: endOfMonth(v.month), month_only: true, repeat: null };
  const date = new Date(v.date);
  if (Number.isNaN(date.getTime()) || date.getTime() <= Date.now()) {
    return "Choisis une date à venir, un mois, ou « Sans date ».";
  }
  return { deadline: date.toISOString(), month_only: false, repeat: v.repeat };
}

export default function DeadlineField({ value, onChange }: { value: DeadlineValue; onChange: (v: DeadlineValue) => void }) {
  const set = (patch: Partial<DeadlineValue>) => onChange({ ...value, ...patch });

  return (
    <div className="space-y-3">
      <Choices
        legend="Échéance"
        value={value.mode}
        onChange={(mode) => set({ mode })}
        options={[
          { value: "date", label: "Date précise" },
          { value: "month", label: "Un mois" },
          { value: "none", label: "Sans date" },
        ]}
      />

      {value.mode === "date" && (
        <>
          <input
            type="datetime-local"
            className="field"
            aria-label="Date et heure d'échéance"
            value={value.date}
            onChange={(e) => set({ date: e.target.value })}
          />
          <label className="block">
            <span className="label">Répétition</span>
            <select className="field" value={value.repeat ?? ""} onChange={(e) => set({ repeat: (e.target.value || null) as Repeat | null })}>
              <option value="">Une seule fois</option>
              <option value="daily">Chaque jour</option>
              <option value="weekly">Chaque semaine</option>
              <option value="monthly">Chaque mois</option>
            </select>
          </label>
          {value.repeat && <p className="text-sm text-doux">La suivante est créée quand tu termines celle-ci.</p>}
        </>
      )}

      {value.mode === "month" && (
        <>
          <select className="field first-letter:uppercase" aria-label="Mois d'échéance" value={value.month} onChange={(e) => set({ month: e.target.value })}>
            {monthOptions(value.month).map((m) => (
              <option key={m.key} value={m.key}>
                {m.label}
              </option>
            ))}
          </select>
          <p className="text-sm text-doux">Prévue pour être finie avant la fin du mois. Tu pourras préciser la date plus tard.</p>
        </>
      )}

      {value.mode === "none" && (
        <p className="text-sm text-doux">Placée dans ton temps libre des 4 prochaines semaines, après les tâches datées.</p>
      )}
    </div>
  );
}
