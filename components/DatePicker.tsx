"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, X } from "lucide-react";
import { dayString } from "@/lib/events";
import { useStore } from "@/lib/store";
import { addDays, longDayFmt, monthFmt, sameDay } from "@/lib/ui";

interface Props {
  /** Texte du bouton qui ouvre le calendrier. */
  label: string;
  value: Date;
  onSelect: (day: Date) => void;
}

/** La date affichée, à toucher pour choisir un autre jour dans un mini calendrier. */
export default function DatePicker({ label, value, onSelect }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="btn btn-soft mt-2 !justify-start first-letter:uppercase"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <CalendarDays className="h-4 w-4" aria-hidden />
        <span className="first-letter:uppercase">{label}</span>
        <ChevronDown className="h-4 w-4" aria-hidden />
      </button>
      {open && (
        <Calendar
          value={value}
          onClose={() => setOpen(false)}
          onSelect={(day) => {
            setOpen(false);
            onSelect(day);
          }}
        />
      )}
    </>
  );
}

function Calendar({ value, onSelect, onClose }: { value: Date; onSelect: (day: Date) => void; onClose: () => void }) {
  const { state } = useStore();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  const [month, setMonth] = useState(() => new Date(value.getFullYear(), value.getMonth(), 1));
  const today = new Date();

  const shift = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
  // Un an en arrière, deux ans en avant autour du mois affiché.
  const months = Array.from({ length: 37 }, (_, i) => new Date(month.getFullYear(), month.getMonth() + i - 12, 1));
  const first = addDays(month, -((month.getDay() + 6) % 7));
  const weeks = Math.ceil((((month.getDay() + 6) % 7) + new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()) / 7);
  const days = Array.from({ length: weeks * 7 }, (_, i) => addDays(first, i));

  const worked = new Set(state.blocks.map((b) => dayString(new Date(b.starts_at))));
  const due = new Set(
    state.assignments.flatMap((a) => (a.deadline && !a.month_only && a.status !== "done" ? [dayString(new Date(a.deadline))] : [])),
  );

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-label="Choisir un jour"
      className="m-auto w-[min(24rem,calc(100vw-1.5rem))] rounded-2xl bg-white p-0 text-nuit shadow-2xl backdrop:bg-nuit/60"
    >
      <div className="p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold">Choisir un jour</h2>
          <button type="button" className="btn btn-soft !w-11 !px-0" aria-label="Fermer" onClick={onClose}>
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-3 flex items-center gap-2">
          <button type="button" className="btn btn-primary !w-11 shrink-0 !px-0" aria-label="Mois précédent" onClick={() => shift(-1)}>
            <ChevronLeft className="h-5 w-5" />
          </button>
          <select
            className="field text-center font-semibold"
            aria-label="Mois"
            value={dayString(month)}
            onChange={(e) => setMonth(new Date(`${e.target.value}T00:00:00`))}
          >
            {months.map((m) => (
              <option key={dayString(m)} value={dayString(m)}>
                {monthFmt.format(m)}
              </option>
            ))}
          </select>
          <button type="button" className="btn btn-primary !w-11 shrink-0 !px-0" aria-label="Mois suivant" onClick={() => shift(1)}>
            <ChevronRight className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-7 text-center text-xs text-ardoise" aria-hidden>
          {["lun", "mar", "mer", "jeu", "ven", "sam", "dim"].map((d) => (
            <span key={d} className="py-1">
              {d}
            </span>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-0.5">
          {days.map((d) => {
            const key = dayString(d);
            const selected = sameDay(d, value);
            const outside = d.getMonth() !== month.getMonth();
            return (
              <button
                key={key}
                type="button"
                onClick={() => onSelect(d)}
                aria-current={sameDay(d, today) ? "date" : undefined}
                aria-pressed={selected}
                aria-label={`${longDayFmt.format(d)}${due.has(key) ? ", à rendre" : worked.has(key) ? ", travail prévu" : ""}`}
                className={`flex h-11 cursor-pointer flex-col items-center justify-center rounded-lg text-[15px] ${
                  selected
                    ? "bg-marine font-bold text-white"
                    : sameDay(d, today)
                      ? "bg-menthe font-bold"
                      : outside
                        ? "text-ardoise/50 hover:bg-brume"
                        : "hover:bg-brume"
                } ${due.has(key) ? "ring-2 ring-marine ring-inset" : ""}`}
              >
                {d.getDate()}
                <span className={`h-1.5 w-1.5 rounded-full ${worked.has(key) ? "bg-turquoise" : ""}`} />
              </button>
            );
          })}
        </div>

        <p className="mt-3 flex flex-wrap gap-4 text-xs text-ardoise">
          <span className="flex items-center gap-1.5">
            <span className="h-1.5 w-1.5 rounded-full bg-turquoise" /> travail prévu
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-3 w-3 rounded ring-2 ring-marine ring-inset" /> à rendre
          </span>
        </p>
        <button type="button" className="btn btn-outline mt-3 w-full" onClick={() => onSelect(new Date())}>
          Aujourd&apos;hui
        </button>
      </div>
    </dialog>
  );
}
