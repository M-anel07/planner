"use client";

import Link from "next/link";
import { groupSessions, type Session } from "@/lib/sessions";
import { useStore } from "@/lib/store";
import { eventHref, sameDay, timeFmt } from "@/lib/ui";
import { Check } from "lucide-react";
import { milestonesOn } from "@/lib/milestones";
import MilestoneChip from "./MilestoneChip";
import SessionDocs from "./SessionDocs";

/** Une journée en liste chronologique : rendez-vous et sessions de travail. */
export default function DayList({ day }: { day: Date }) {
  const { state } = useStore();
  const sessions = groupSessions(
    state.blocks.filter((b) => sameDay(new Date(b.starts_at), day)),
    state.tasks,
    state.assignments,
  );
  const items = [
    ...state.courses
      .filter((e) => sameDay(new Date(e.starts_at), day))
      .map((event) => ({ starts_at: event.starts_at, ends_at: event.ends_at, event, session: undefined })),
    ...sessions.map((session) => ({ starts_at: session.starts_at, ends_at: session.ends_at, event: undefined, session })),
  ].sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));

  const milestones = milestonesOn(state.assignments, day);
  const finished = sessions.length > 0 && sessions.every((s) => s.status === "done");
  const today = sameDay(day, new Date());

  if (items.length === 0 && milestones.length === 0) {
    return <p className="border-t border-brume py-10 text-center text-ardoise">Rien de prévu.</p>;
  }

  return (
    <>
      {milestones.length > 0 && (
        <ul className="mb-4 space-y-2" aria-label="Rendus et oraux">
          {milestones.map((m) => (
            <li key={m.id}>
              <MilestoneChip milestone={m} />
            </li>
          ))}
        </ul>
      )}
      {finished && (
        <p role="status" className="mb-4 flex items-center gap-3 rounded-lg bg-menthe px-4 py-3 font-semibold">
          <Check className="h-5 w-5 shrink-0" aria-hidden />
          {today ? "Tout est terminé pour aujourd'hui. Bien joué !" : "Tout est terminé ce jour-là."}
        </p>
      )}
    <ol className="border-t border-brume">
      {items.map(({ starts_at, ends_at, event, session }) => (
        <li key={event?.id ?? session!.id} className="flex gap-4 border-b border-brume py-4">
          <p className="w-12 shrink-0 text-sm leading-6 tabular-nums">
            <span className="block font-semibold">{timeFmt.format(new Date(starts_at))}</span>
            <span className="block text-ardoise">{timeFmt.format(new Date(ends_at))}</span>
          </p>
          {event ? (
            <Link
              href={eventHref(event)}
              className="min-w-0 flex-1 rounded-lg border-2 border-marine px-3 py-2"
              title="Modifier"
            >
              <span className="block break-words">{event.title}</span>
            </Link>
          ) : (
            <SessionItem session={session!} />
          )}
        </li>
      ))}
    </ol>
    </>
  );
}

function SessionItem({ session: s }: { session: Session }) {
  const done = s.status === "done";
  return (
    <div className={`min-w-0 flex-1 border-l-4 pl-3 ${done ? "border-ligne" : "border-turquoise"}`}>
      <Link href={`/taches/${s.assignment?.id}`} className={`font-semibold break-words ${done ? "text-ardoise line-through" : ""}`}>
        {s.assignment?.title}
      </Link>
      <p className="text-sm break-words text-ardoise">{s.taskTitles.join(", ")}</p>
      <SessionActions session={s} />
      {s.assignment?.exam && (
        <Link href={`/taches/${s.assignment.id}/quiz`} className="btn btn-outline mt-2">
          Me tester
        </Link>
      )}
      {!done && <SessionDocs session={s} />}
    </div>
  );
}

export function SessionActions({ session: s, onAct }: { session: Session; onAct?: () => void }) {
  const { setSessionDone, postponeSession } = useStore();
  const act = (fn: () => void) => () => {
    fn();
    onAct?.();
  };
  if (s.status === "done") {
    return (
      <button type="button" className="btn btn-link -ml-2" onClick={act(() => setSessionDone(s.blockIds, false))}>
        Fait. Annuler
      </button>
    );
  }
  return (
    <div className="mt-2 flex flex-wrap gap-2">
      <button type="button" className="btn btn-primary" onClick={act(() => setSessionDone(s.blockIds, true))}>
        Fait
      </button>
      <button type="button" className="btn btn-soft" onClick={act(() => postponeSession(s.blockIds))}>
        Reporter
      </button>
    </div>
  );
}
