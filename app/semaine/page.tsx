"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import DayList from "@/components/DayList";
import PageHeader from "@/components/PageHeader";
import WeekGrid from "@/components/WeekGrid";
import { useStore } from "@/lib/store";
import { addDays, longDayFmt, sameDay, shortDayFmt, startOfDay, useNow } from "@/lib/ui";

const mondayOf = (d: Date) => addDays(startOfDay(d), -((d.getDay() + 6) % 7));

export default function WeekPage() {
  const { state } = useStore();
  const now = useNow();
  const [selected, setSelected] = useState(() => startOfDay(new Date()));
  const monday = mondayOf(selected);
  const days = Array.from({ length: 7 }, (_, i) => addDays(monday, i));

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Semaine"
        subtitle={`${shortDayFmt.format(days[0])} au ${shortDayFmt.format(days[6])}`}
        action={
          <div className="flex items-center gap-1">
            <button type="button" className="btn btn-soft !w-11 !px-0" onClick={() => setSelected(addDays(selected, -7))} aria-label="Semaine précédente">
              <ChevronLeft className="h-5 w-5" />
            </button>
            {!days.some((d) => sameDay(d, now)) && (
              <button type="button" className="btn btn-link" onClick={() => setSelected(startOfDay(new Date()))}>
                Revenir
              </button>
            )}
            <button type="button" className="btn btn-soft !w-11 !px-0" onClick={() => setSelected(addDays(selected, 7))} aria-label="Semaine suivante">
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
        }
      />

      {/* Téléphone : un jour à la fois */}
      <div className="lg:hidden">
        <div className="mb-5 grid grid-cols-7 gap-1">
          {days.map((d) => {
            const on = sameDay(d, selected);
            const busy = state.blocks.some((b) => sameDay(new Date(b.starts_at), d));
            return (
              <button
                key={d.getTime()}
                type="button"
                onClick={() => setSelected(d)}
                aria-pressed={on}
                aria-label={`${longDayFmt.format(d)}${busy ? ", travail prévu" : ""}`}
                className={`flex min-h-16 flex-col items-center justify-center rounded-lg ${
                  on ? "bg-action text-white" : sameDay(d, now) ? "bg-sable" : ""
                }`}
              >
                <span className="text-xs">{d.toLocaleDateString("fr-FR", { weekday: "narrow" })}</span>
                <span className="text-lg font-semibold">{d.getDate()}</span>
                <span className={`h-1.5 w-1.5 rounded-full ${busy ? (on ? "bg-white" : "bg-terre") : ""}`} />
              </button>
            );
          })}
        </div>
        <DayList day={selected} />
      </div>

      <div className="hidden lg:block">
        <WeekGrid days={days} />
      </div>
    </div>
  );
}
