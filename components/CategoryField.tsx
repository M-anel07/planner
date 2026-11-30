"use client";

import type { Assignment } from "@/lib/types";

const DEFAULTS = ["Cours", "Maison", "Administratif", "Santé", "Sport", "Perso"];

/** Catégories proposées : celles déjà utilisées, puis les courantes. */
export const categoriesOf = (assignments: Assignment[]) => [
  ...new Set([...assignments.flatMap((a) => (a.course ? [a.course] : [])), ...DEFAULTS]),
];

/** Saisie libre, avec des choix à toucher (les listes déroulantes de suggestions passent mal sur iPhone). */
export default function CategoryField({
  value,
  onChange,
  suggestions,
}: {
  value: string;
  onChange: (value: string) => void;
  suggestions: string[];
}) {
  return (
    <div>
      <label className="block">
        <span className="label">
          Catégorie ou matière <span className="font-normal text-doux">(facultatif)</span>
        </span>
        <input className="field" value={value} onChange={(e) => onChange(e.target.value)} maxLength={100} />
      </label>
      <div className="mt-2 flex flex-wrap gap-2">
        {suggestions.slice(0, 8).map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={value === s}
            onClick={() => onChange(value === s ? "" : s)}
            className={`min-h-10 cursor-pointer rounded-full px-4 text-sm ${value === s ? "bg-action text-white" : "bg-sable"}`}
          >
            {s}
          </button>
        ))}
      </div>
    </div>
  );
}
