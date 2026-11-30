"use client";

import { useState } from "react";
import { formatDayRanges, parseDayRanges, rangesForDay, setDayRanges, WEEKDAYS } from "@/lib/availability";
import { useStore } from "@/lib/store";

export default function HoursPage() {
  const { state, setRules, setUseGaps } = useStore();

  return (
    <div className="space-y-8">
      <section>
        <p className="mb-4 text-doux">
          Quand es-tu disponible pour tes tâches ? Écris début et fin, par exemple <strong>11h 15h 18h 22h</strong>. Laisse vide pour un
          jour sans rien de prévu.
        </p>
        <ul className="space-y-2">
          {WEEKDAYS.map((label, i) => {
            const value = formatDayRanges(rangesForDay(state.rules, i + 1));
            return (
              <DayRow
                key={`${label}|${value}`}
                label={label}
                value={value}
                onSave={(ranges) => setRules(setDayRanges(state.rules, i + 1, ranges))}
              />
            );
          })}
        </ul>
      </section>

      <label className="flex cursor-pointer items-start gap-3 border-t border-sable pt-6">
        <input type="checkbox" className="mt-0.5" checked={state.gapSettings.enabled} onChange={(e) => setUseGaps(e.target.checked)} />
        <span>
          <span className="block font-semibold">Utiliser aussi le temps libre entre deux événements</span>
          <span className="text-sm text-doux">
            Les trous d&apos;au moins une heure dans une même journée, hors pause déjeuner (12h à 13h).
          </span>
        </span>
      </label>
    </div>
  );
}

function DayRow({
  label,
  value,
  onSave,
}: {
  label: string;
  value: string;
  onSave: (ranges: { start_time: string; end_time: string }[]) => void;
}) {
  const [draft, setDraft] = useState(value);
  const [error, setError] = useState<string | null>(null);

  const save = () => {
    const parsed = parseDayRanges(draft);
    if (!parsed.ok) return setError(parsed.error);
    setError(null);
    if (formatDayRanges(parsed.ranges) === value) setDraft(value);
    else onSave(parsed.ranges);
  };

  return (
    <li>
      <label className="flex items-center gap-3">
        <span className="w-24 shrink-0 font-medium">{label}</span>
        <input
          className="field"
          value={draft}
          placeholder="Libre ?"
          onChange={(e) => setDraft(e.target.value)}
          onBlur={save}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        />
      </label>
      {error && (
        <p role="alert" className="mt-1 text-sm text-action">
          {error}
        </p>
      )}
    </li>
  );
}
