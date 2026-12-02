"use client";

import Link from "next/link";
import { useState } from "react";
import { Plus, X } from "lucide-react";
import NewTaskForm from "@/components/NewTaskForm";
import PageHeader from "@/components/PageHeader";
import { compareByPriority } from "@/lib/scheduler";
import { useStore } from "@/lib/store";
import { effectiveHours } from "@/lib/types";
import { formatDue, formatHours, useNow } from "@/lib/ui";

export default function TasksPage() {
  const { state, doneHours } = useStore();
  const now = useNow();
  const [showDone, setShowDone] = useState(false);
  const [adding, setAdding] = useState(false);
  const list = state.assignments.filter((a) => (a.status === "done") === showDone).sort(compareByPriority);

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title="Tâches"
        action={
          <button
            type="button"
            className="btn btn-primary !h-12 !w-12 !rounded-full !px-0"
            aria-expanded={adding}
            aria-label={adding ? "Fermer" : "Ajouter une tâche"}
            onClick={() => {
              setAdding(!adding);
              setShowDone(false);
            }}
          >
            {adding ? <X className="h-6 w-6" /> : <Plus className="h-6 w-6" />}
          </button>
        }
      />

      {adding && <NewTaskForm onDone={() => setAdding(false)} />}

      <div className="mb-4 grid grid-cols-2 gap-1 rounded-lg bg-brume p-1">
        {[false, true].map((done) => (
          <button
            key={String(done)}
            type="button"
            aria-pressed={showDone === done}
            onClick={() => setShowDone(done)}
            className={`min-h-10 cursor-pointer rounded-md text-[15px] font-semibold ${showDone === done ? "bg-white" : "text-ardoise"}`}
          >
            {done ? "Terminées" : "À faire"}
          </button>
        ))}
      </div>

      {list.length === 0 ? (
        <p className="py-10 text-center text-ardoise">{showDone ? "Aucune tâche terminée." : "Aucune tâche en attente."}</p>
      ) : (
        <ul className="border-t border-brume">
          {list.map((a) => {
            const total = effectiveHours(a);
            const done = Math.min(total, doneHours.get(a.id) ?? 0);
            const due = formatDue(a.deadline, now, a.month_only);
            return (
              <li key={a.id} className="border-b border-brume">
                <Link href={`/taches/${a.id}`} className="block py-4 hover:bg-givre">
                  <span className="block font-semibold break-words">{a.title}</span>
                  <span className="mt-0.5 flex flex-wrap justify-between gap-x-3 text-sm text-ardoise">
                    <span className={due.late && !showDone ? "font-semibold text-marine" : ""}>
                      {[a.exam ? "Évaluation" : a.oral ? "Oral" : null, a.course, showDone ? null : due.label].filter(Boolean).join(" · ")}
                    </span>
                    {!showDone && <span>{a.feasible ? `reste ${formatHours(total - done)}` : "manque de temps"}</span>}
                  </span>
                  {!showDone && done > 0 && (
                    <span className="mt-2 block h-1 rounded-full bg-brume">
                      <span className="block h-1 rounded-full bg-turquoise" style={{ width: `${(done / total) * 100}%` }} />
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
