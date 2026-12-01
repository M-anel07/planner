"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import type { Session } from "@/lib/sessions";
import { longDayFmt, timeFmt } from "@/lib/ui";
import { SessionActions } from "./DayList";
import SessionDocs from "./SessionDocs";

/** Détail d'une session, dans une fenêtre au premier plan (Échap pour fermer). */
export default function SessionDialog({ session, onClose }: { session: Session; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      // Un clic sur le fond (hors du contenu) ferme la fenêtre.
      onClick={(e) => e.target === ref.current && onClose()}
      aria-labelledby="session-title"
      className="m-auto w-[min(30rem,calc(100vw-2rem))] rounded-2xl border-t-8 border-turquoise bg-white p-0 text-nuit shadow-2xl backdrop:bg-nuit/60"
    >
      <div className="p-5">
        <div className="flex items-start justify-between gap-3">
          <h2 id="session-title" className="text-xl font-bold break-words">
            {session.assignment?.title}
          </h2>
          <button type="button" className="btn btn-soft !w-11 shrink-0 !px-0" aria-label="Fermer" onClick={onClose}>
            <X className="h-5 w-5" />
          </button>
        </div>
        <p className="mt-1 text-ardoise first-letter:uppercase">
          {longDayFmt.format(new Date(session.starts_at))}, {timeFmt.format(new Date(session.starts_at))} à{" "}
          {timeFmt.format(new Date(session.ends_at))}
        </p>
        <p className="mt-3 rounded-lg bg-menthe px-3 py-2 font-semibold">{session.taskTitles.join(", ")}</p>
        <div className="mt-2">
          <SessionActions session={session} onAct={onClose} />
        </div>
        {session.assignment?.exam && (
          <Link href={`/taches/${session.assignment.id}/quiz`} className="btn btn-outline mt-3 w-full">
            Me tester
          </Link>
        )}
        <SessionDocs session={session} />
        <Link href={`/taches/${session.assignment?.id}`} className="btn btn-outline mt-4 w-full">
          Voir la tâche
        </Link>
      </div>
    </dialog>
  );
}
