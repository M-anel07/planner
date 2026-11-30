"use client";

import Link from "next/link";
import { useState } from "react";
import { rangesForDay } from "@/lib/availability";
import { inLanes } from "@/lib/lanes";
import { extraFreeIntervals } from "@/lib/planner";
import { groupSessions } from "@/lib/sessions";
import { useStore } from "@/lib/store";
import { eventHref, longDayFmt, sameDay, timeFmt, useNow } from "@/lib/ui";
import { SessionActions } from "./DayList";

const PX_PER_HOUR = 48;

const hourOf = (d: Date) => d.getHours() + d.getMinutes() / 60;
const toHour = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h + m / 60;
};
/** Fin d'un événement, ramenée à minuit s'il déborde sur le lendemain. */
const endHour = (start: string, end: string) =>
  sameDay(new Date(start), new Date(end)) ? hourOf(new Date(end)) : 24;

/** Calendrier de la semaine (ordinateur). Le fond teinté indique le temps libre. */
export default function WeekGrid({ days }: { days: Date[] }) {
  const { state } = useStore();
  const now = useNow(60_000);
  const [selected, setSelected] = useState<string | null>(null);

  const inWeek = (iso: string) => days.some((d) => sameDay(d, new Date(iso)));
  const sessions = groupSessions(
    state.blocks.filter((b) => inWeek(b.starts_at)),
    state.tasks,
    state.assignments,
  );
  const events = state.courses.filter((e) => inWeek(e.starts_at));
  const gaps = extraFreeIntervals(state);
  const current = sessions.find((s) => s.id === selected);

  const shown = [...sessions, ...events];
  const min = Math.min(8, ...state.rules.map((r) => Math.floor(toHour(r.start_time))), ...shown.map((x) => Math.floor(hourOf(new Date(x.starts_at)))));
  const max = Math.max(21, ...state.rules.map((r) => Math.ceil(toHour(r.end_time))), ...shown.map((x) => Math.ceil(endHour(x.starts_at, x.ends_at))));
  const hours = Array.from({ length: max - min }, (_, i) => min + i);
  const box = (from: number, to: number) => ({ top: (from - min) * PX_PER_HOUR, height: (to - from) * PX_PER_HOUR });

  return (
    <>
      {current && (
        <div className="sticky top-0 z-30 mb-3 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-lg bg-sable px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="truncate font-semibold">{current.assignment?.title}</p>
            <p className="truncate text-sm text-doux">
              {longDayFmt.format(new Date(current.starts_at))}, {timeFmt.format(new Date(current.starts_at))} à{" "}
              {timeFmt.format(new Date(current.ends_at))} · {current.taskTitles.join(", ")}
            </p>
          </div>
          <SessionActions session={current} onAct={() => setSelected(null)} />
          <Link href={`/taches/${current.assignment?.id}`} className="btn btn-link">
            Voir la tâche
          </Link>
        </div>
      )}

      <div className="grid grid-cols-[3rem_repeat(7,minmax(0,1fr))]">
        <div />
        {days.map((d) => (
          <div key={d.getTime()} className="border-b border-sable pb-2 text-center">
            <span className={`inline-block rounded-md px-2 py-1 text-sm ${sameDay(d, now) ? "bg-action font-semibold text-white" : ""}`}>
              {d.toLocaleDateString("fr-FR", { weekday: "short", day: "numeric" })}
            </span>
          </div>
        ))}

        <div className="relative" style={{ height: hours.length * PX_PER_HOUR }}>
          {hours.slice(1).map((h) => (
            <span key={h} className="absolute right-2 -translate-y-1/2 text-xs text-doux tabular-nums" style={{ top: (h - min) * PX_PER_HOUR }}>
              {h}h
            </span>
          ))}
        </div>

        {days.map((day, i) => (
          <div key={day.getTime()} className="relative border-l border-sable" style={{ height: hours.length * PX_PER_HOUR }}>
            {rangesForDay(state.rules, i + 1).map((r) => (
              <div key={r.start_time} className="absolute inset-x-0 bg-voile" style={box(toHour(r.start_time), toHour(r.end_time))} />
            ))}
            {gaps
              .filter((g) => sameDay(new Date(g.starts_at), day))
              .map((g) => (
                <div key={g.starts_at} className="absolute inset-x-0 bg-voile" style={box(hourOf(new Date(g.starts_at)), endHour(g.starts_at, g.ends_at))} />
              ))}
            {hours.map((h) => (
              <div key={h} className="absolute inset-x-0 border-t border-sable/60" style={{ top: (h - min) * PX_PER_HOUR }} />
            ))}

            {/* Événements simultanés côte à côte ; un espace sépare ceux qui se suivent. */}
            {inLanes(events.filter((e) => sameDay(new Date(e.starts_at), day))).map(({ item: e, lane, lanes }) => {
              const { top, height } = box(hourOf(new Date(e.starts_at)), endHour(e.starts_at, e.ends_at));
              const label = `${e.title}, ${timeFmt.format(new Date(e.starts_at))} à ${timeFmt.format(new Date(e.ends_at))}`;
              return (
                <Link
                  key={e.id}
                  href={eventHref(e)}
                  className="absolute z-[5] overflow-hidden rounded-md border-2 border-bordeaux bg-white px-1.5 py-0.5 text-xs break-words hover:bg-voile"
                  style={{
                    top: top + 2,
                    height: Math.max(18, height - 4),
                    left: `calc(${(lane / lanes) * 100}% + 3px)`,
                    width: `calc(${100 / lanes}% - 6px)`,
                  }}
                  title={label}
                  aria-label={label}
                >
                  <span className="font-semibold">{e.title}</span>
                  {height >= 70 && e.location && <span className="block text-doux">{e.location}</span>}
                </Link>
              );
            })}

            {sessions
              .filter((s) => sameDay(new Date(s.starts_at), day))
              .map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setSelected(s.id === selected ? null : s.id)}
                  aria-pressed={s.id === selected}
                  className={`absolute inset-x-1 z-10 flex cursor-pointer flex-col items-start overflow-hidden rounded-md border-l-4 px-1.5 py-0.5 text-left text-xs ${
                    s.status === "done" ? "border-rose bg-white text-doux line-through" : "border-brique bg-peche"
                  } ${s.id === selected ? "ring-2 ring-action" : ""}`}
                  style={box(hourOf(new Date(s.starts_at)), endHour(s.starts_at, s.ends_at))}
                >
                  <span className="w-full truncate font-semibold">{s.assignment?.title}</span>
                </button>
              ))}

            {sameDay(day, now) && hourOf(now) >= min && hourOf(now) <= max && (
              <div className="pointer-events-none absolute inset-x-0 z-20 border-t-2 border-terre" style={{ top: (hourOf(now) - min) * PX_PER_HOUR }} />
            )}
          </div>
        ))}
      </div>
    </>
  );
}
