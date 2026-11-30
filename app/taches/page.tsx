"use client";

import Link from "next/link";
import { useState } from "react";
import PageHeader from "@/components/PageHeader";
import { compareByPriority } from "@/lib/scheduler";
import { useStore } from "@/lib/store";
import { effectiveHours } from "@/lib/types";
import { formatDue, formatHours, useNow } from "@/lib/ui";

export default function TasksPage() {
  const { state, doneHours } = useStore();
  const now = useNow();
  const [showDone, setShowDone] = useState(false);
  const list = state.assignments.filter((a) => (a.status === "done") === showDone).sort(compareByPriority);

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title="Tâches"
        action={
          <Link href="/taches/nouvelle" className="btn btn-primary lg:hidden">
            Ajouter
          </Link>
        }
      />

      <div className="mb-4 grid grid-cols-2 gap-1 rounded-lg bg-sable p-1">
        {[false, true].map((done) => (
          <button
            key={String(done)}
            type="button"
            aria-pressed={showDone === done}
            onClick={() => setShowDone(done)}
            className={`min-h-10 cursor-pointer rounded-md text-[15px] font-semibold ${showDone === done ? "bg-white" : "text-doux"}`}
          >
            {done ? "Terminées" : "À faire"}
          </button>
        ))}
      </div>

      {list.length === 0 ? (
        <p className="py-10 text-center text-doux">{showDone ? "Aucune tâche terminée." : "Aucune tâche en attente."}</p>
      ) : (
        <ul className="border-t border-sable">
          {list.map((a) => {
            const total = effectiveHours(a);
            const done = Math.min(total, doneHours.get(a.id) ?? 0);
            const due = formatDue(a.deadline, now, a.month_only);
            return (
              <li key={a.id} className="border-b border-sable">
                <Link href={`/taches/${a.id}`} className="block py-4 hover:bg-voile">
                  <span className="block font-semibold break-words">{a.title}</span>
                  <span className="mt-0.5 flex flex-wrap justify-between gap-x-3 text-sm text-doux">
                    <span className={due.late && !showDone ? "font-semibold text-action" : ""}>
                      {[a.course, showDone ? null : due.label].filter(Boolean).join(" · ")}
                    </span>
                    {!showDone && <span>{a.feasible ? `reste ${formatHours(total - done)}` : "manque de temps"}</span>}
                  </span>
                  {!showDone && done > 0 && (
                    <span className="mt-2 block h-1 rounded-full bg-sable">
                      <span className="block h-1 rounded-full bg-terre" style={{ width: `${(done / total) * 100}%` }} />
                    </span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
