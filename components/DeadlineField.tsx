"use client";

import { dayString } from "@/lib/events";
import { endOfMonth } from "@/lib/tasks";
import type { Assignment } from "@/lib/types";
import { addDays, monthFmt } from "@/lib/ui";
import Choices from "./Choices";

export interface DeadlineValue {
  mode: "date" | "month" | "none";
  /** « AAAA-MM-JJ » */
  date: string;
  /** « AAAA-MM » */
  month: string;
  /** « HH:MM », pour un oral. */
  time: string;
}

const monthKey = (d: Date) => dayString(d).slice(0, 7);

/** Les 18 prochains mois, plus celui déjà choisi. */
function monthOptions(selected: string) {
  const now = new Date();
  const keys = Array.from({ length: 18 }, (_, i) => monthKey(new Date(now.getFullYear(), now.getMonth() + i, 1)));
  if (!keys.includes(selected)) keys.unshift(selected);
  return keys.map((key) => ({ key, label: monthFmt.format(new Date(`${key}-15T12:00:00`)) }));
}

export function initialDeadline(task?: Assignment): DeadlineValue {
  const current = task?.deadline ? new Date(task.deadline) : null;
  const now = new Date();
  return {
    mode: !task ? "date" : !current ? "none" : task.month_only ? "month" : "date",
    date: dayString(current ?? addDays(now, 7)),
    month: monthKey(current ?? new Date(now.getFullYear(), now.getMonth() + 1, 1)),
    time: current && task?.oral ? `${String(current.getHours()).padStart(2, "0")}:${String(current.getMinutes()).padStart(2, "0")}` : "09:00",
  };
}

/** Valeur saisie → champs de la tâche, ou message d'erreur. Une date vaut jusqu'à 23 h 59. */
export function readDeadline(v: DeadlineValue, withTime = false): { deadline: string | null; month_only: boolean } | string {
  if (v.mode === "none") return { deadline: null, month_only: false };
  if (v.mode === "month") return { deadline: endOfMonth(v.month), month_only: true };
  const date = new Date(`${v.date}T${withTime && v.time ? v.time : "23:59"}:00`);
  if (Number.isNaN(date.getTime()) || date.getTime() <= Date.now()) return "Choisis une date à venir.";
  return { deadline: date.toISOString(), month_only: false };
}

export default function DeadlineField({
  value,
  onChange,
  legend = "À rendre",
  withTime = false,
}: {
  value: DeadlineValue;
  onChange: (v: DeadlineValue) => void;
  legend?: string;
  /** Propose aussi l'heure (oral). */
  withTime?: boolean;
}) {
  const set = (patch: Partial<DeadlineValue>) => onChange({ ...value, ...patch });

  return (
    <div className="space-y-2">
      <Choices
        legend={legend}
        value={value.mode}
        onChange={(mode) => set({ mode })}
        options={[
          { value: "date", label: "Une date" },
          { value: "month", label: "Un mois" },
          { value: "none", label: "Sans date" },
        ]}
      />
      {value.mode === "date" && (
        <div className="flex gap-2">
          <input type="date" className="field" aria-label={legend} value={value.date} onChange={(e) => set({ date: e.target.value })} />
          {withTime && (
            <input type="time" className="field !w-36 shrink-0" aria-label="Heure" value={value.time} onChange={(e) => set({ time: e.target.value })} />
          )}
        </div>
      )}
      {value.mode === "month" && (
        <select className="field" aria-label="Mois de rendu" value={value.month} onChange={(e) => set({ month: e.target.value })}>
          {monthOptions(value.month).map((m) => (
            <option key={m.key} value={m.key}>
              {m.label}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
