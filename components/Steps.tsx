"use client";

import { useState } from "react";
import { Paperclip, Pencil, Plus, Trash2 } from "lucide-react";
import { useStore } from "@/lib/store";
import type { Assignment, Task } from "@/lib/types";
import { formatHours } from "@/lib/ui";
import { AddDocument, DocRow } from "./Documents";

const HOURS = [0.25, 0.5, 0.75, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 15, 20];

/** Les étapes d'une tâche : à cocher, à modifier, avec leurs documents. */
export default function Steps({ task, steps }: { task: Assignment; steps: Task[] }) {
  const { toggleStep, editStep, addStep, removeStep, removeFile } = useStore();
  const [editing, setEditing] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const finished = task.status === "done";

  return (
    <section className="mb-8">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="font-semibold">Étapes</h2>
        {!finished && (
          <button type="button" className="btn btn-outline" aria-pressed={editing} onClick={() => setEditing(!editing)}>
            {!editing && <Pencil className="h-4 w-4" aria-hidden />}
            {editing ? "Terminé" : "Modifier les étapes"}
          </button>
        )}
      </div>

      <ol className="border-t border-brume">
        {steps.map((s, i) => {
          const docs = (task.files ?? []).filter((f) => f.step === s.id);
          return (
            <li key={s.id} className="border-b border-brume py-2">
              {editing ? (
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    key={s.title}
                    className="field basis-full"
                    aria-label={`Titre de l'étape ${i + 1}`}
                    defaultValue={s.title}
                    maxLength={120}
                    onBlur={(e) => e.target.value.trim() && e.target.value.trim() !== s.title && editStep(s.id, { title: e.target.value.trim() })}
                    onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                  />
                  <select
                    className="field !w-auto flex-1"
                    aria-label={`Durée de l'étape ${i + 1}`}
                    value={s.hours}
                    onChange={(e) => editStep(s.id, { hours: Number(e.target.value) })}
                  >
                    {[...new Set([...HOURS, s.hours])].sort((a, b) => a - b).map((h) => (
                      <option key={h} value={h}>
                        {formatHours(h)}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    className="btn btn-soft !w-11 !px-0"
                    disabled={steps.length === 1}
                    aria-label={`Supprimer l'étape ${i + 1}`}
                    onClick={() => removeStep(s.id)}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-2">
                    <label className="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3">
                      <input type="checkbox" checked={s.status === "done"} disabled={finished} onChange={() => toggleStep(s.id)} />
                      <span className={`min-w-0 flex-1 break-words ${s.status === "done" ? "text-ardoise line-through" : ""}`}>
                        {s.title}
                      </span>
                      <span className="shrink-0 text-sm text-ardoise tabular-nums">{formatHours(s.hours)}</span>
                    </label>
                    <button
                      type="button"
                      className="btn btn-soft !px-3"
                      aria-expanded={open === s.id}
                      aria-label={`Documents de l'étape ${i + 1} : ${docs.length}`}
                      onClick={() => setOpen(open === s.id ? null : s.id)}
                    >
                      <Paperclip className="h-4 w-4" aria-hidden />
                      {docs.length > 0 && <span>{docs.length}</span>}
                    </button>
                  </div>
                  {(docs.length > 0 || open === s.id) && (
                    <div className="mt-2 space-y-2 pl-8">
                      <ul className="space-y-1">
                        {docs.map((d) => (
                          <DocRow key={d.id} doc={d} onRemove={open === s.id ? () => removeFile(task.id, d.id) : undefined} />
                        ))}
                      </ul>
                      {open === s.id && <AddDocument task={task} stepId={s.id} />}
                    </div>
                  )}
                </>
              )}
            </li>
          );
        })}
      </ol>

      {editing && (
        <button type="button" className="btn btn-soft mt-3" onClick={() => addStep(task.id)}>
          <Plus className="h-4 w-4" aria-hidden /> Ajouter une étape
        </button>
      )}
    </section>
  );
}
