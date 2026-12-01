"use client";

/** Choix exclusif présenté en boutons : une rangée qui passe à la ligne si besoin. */
export default function Choices<T extends string | number | boolean>({
  legend,
  options,
  value,
  onChange,
}: {
  legend: string;
  options: { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset>
      <legend className="label">{legend}</legend>
      <div className="flex flex-wrap gap-1 rounded-lg bg-brume p-1">
        {options.map((o) => (
          <button
            key={String(o.value)}
            type="button"
            aria-pressed={value === o.value}
            onClick={() => onChange(o.value)}
            className={`min-h-10 flex-auto cursor-pointer rounded-md px-3 text-[15px] font-semibold whitespace-nowrap ${
              value === o.value ? "bg-white" : "text-ardoise"
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
