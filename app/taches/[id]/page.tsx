"use client";

import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import ConfirmButton from "@/components/ConfirmButton";
import PageHeader from "@/components/PageHeader";
import DeadlineField, { initialDeadline, readDeadline } from "@/components/DeadlineField";
import PdfImport from "@/components/PdfImport";
import { useStore, type DueOptions } from "@/lib/store";
import { DESCRIPTION_MAX, effectiveHours, type Assignment } from "@/lib/types";
import { formatDue, formatHours, useNow } from "@/lib/ui";

export default function TaskPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const store = useStore();
  const now = useNow();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const task = store.state.assignments.find((a) => a.id === id);
  const back = { href: "/taches", label: "Tâches" };
  if (!task) return <PageHeader title="Tâche introuvable" back={back} />;

  const steps = store.state.tasks.filter((t) => t.assignment_id === id).sort((a, b) => a.position - b.position);
  const total = effectiveHours(task);
  const done = store.doneHours.get(id) ?? 0;
  const finished = task.status === "done";

  const recompute = async () => {
    setBusy(true);
    setError(null);
    try {
      await store.reestimate(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Estimation impossible.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title={task.title}
        subtitle={[task.course, finished ? "Terminée" : formatDue(task.deadline, now, task.month_only).label].filter(Boolean).join(" · ")}
        back={back}
      />

      {!task.feasible && !finished && (
        <p role="alert" className="mb-6 rounded-lg bg-peche px-4 py-3">
          Il manque du temps libre avant l&apos;échéance. Ajoute des horaires dans les réglages ou réduis le temps prévu.
        </p>
      )}

      <section className="mb-8">
        <h2 className="mb-2 font-semibold">Étapes</h2>
        <ul className="border-t border-sable">
          {steps.map((s) => (
            <li key={s.id} className="border-b border-sable">
              <label className="flex min-h-14 cursor-pointer items-center gap-3 py-2">
                <input type="checkbox" checked={s.status === "done"} disabled={finished} onChange={() => store.toggleStep(s.id)} />
                <span className={`min-w-0 flex-1 break-words ${s.status === "done" ? "text-doux line-through" : ""}`}>{s.title}</span>
                <span className="shrink-0 text-sm text-doux tabular-nums">{formatHours(s.hours)}</span>
              </label>
            </li>
          ))}
        </ul>
      </section>

      <section className="mb-8 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">Temps prévu</h2>
          <p className="text-sm text-doux">{formatHours(done)} déjà faites</p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            className="btn btn-soft !w-11 !px-0 text-xl"
            aria-label="Enlever 30 minutes"
            disabled={finished || total <= 0.25}
            onClick={() => store.setHours(id, Math.max(0.25, total - 0.5))}
          >
            −
          </button>
          <span className="min-w-20 text-center text-lg font-semibold tabular-nums">{formatHours(total)}</span>
          <button
            type="button"
            className="btn btn-soft !w-11 !px-0 text-xl"
            aria-label="Ajouter 30 minutes"
            disabled={finished || total >= 200}
            onClick={() => store.setHours(id, Math.min(200, total + 0.5))}
          >
            +
          </button>
        </div>
      </section>

      <details className="border-t border-sable">
        <summary className="flex min-h-14 cursor-pointer items-center font-semibold">Changer l&apos;échéance</summary>
        <DueEditor
          key={`${task.deadline}|${task.month_only}|${task.repeat}`}
          task={task}
          onSave={(due) => store.editTask(id, due)}
        />
      </details>

      <details className="mb-8 border-y border-sable">
        <summary className="flex min-h-14 cursor-pointer items-center font-semibold">Modifier la tâche</summary>
        <div className="space-y-5 pb-5">
          {/* `key` : le champ se met à jour si la valeur change ailleurs (autre appareil, PDF). */}
          <label className="block">
            <span className="label">Titre</span>
            <input
              key={task.title}
              className="field"
              defaultValue={task.title}
              maxLength={200}
              onBlur={(e) => e.target.value.trim().length >= 2 && store.editTask(id, { title: e.target.value.trim() })}
            />
          </label>
          <label className="block">
            <span className="label">Catégorie</span>
            <input
              key={task.course}
              className="field"
              defaultValue={task.course ?? ""}
              maxLength={100}
              onBlur={(e) => store.editTask(id, { course: e.target.value.trim() || null })}
            />
          </label>
          <div>
            <label className="block">
              <span className="label">Détails</span>
              <textarea
                key={task.description}
                className="field"
                rows={6}
                defaultValue={task.description ?? ""}
                maxLength={DESCRIPTION_MAX}
                onBlur={(e) => store.editTask(id, { description: e.target.value.trim() || null })}
              />
            </label>
            <PdfImport
              onText={(t) => store.editTask(id, { description: [task.description, t].filter(Boolean).join("\n\n").slice(0, DESCRIPTION_MAX) })}
            />
          </div>
          {!finished && done === 0 && (
            <button type="button" className="btn btn-soft" disabled={busy} onClick={recompute}>
              {busy ? "Estimation…" : "Recalculer les étapes"}
            </button>
          )}
          {error && (
            <p role="alert" className="text-action">
              {error}
            </p>
          )}
        </div>
      </details>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <button type="button" className="btn btn-primary" onClick={() => store.toggleDone(id)}>
          {finished ? "Rouvrir la tâche" : "Marquer comme terminée"}
        </button>
        <ConfirmButton
          label="Supprimer"
          question={`Supprimer « ${task.title} » ?`}
          onConfirm={() => {
            router.replace("/taches");
            store.remove(id);
          }}
        />
      </div>
    </div>
  );
}

/** Échéance : date précise, mois, ou aucune. Enregistrée sur demande. */
function DueEditor({ task, onSave }: { task: Assignment; onSave: (due: DueOptions & { deadline: string | null }) => void }) {
  const [value, setValue] = useState(() => initialDeadline(task));
  const [error, setError] = useState<string | null>(null);

  return (
    <div className="space-y-3 pb-5">
      <DeadlineField value={value} onChange={setValue} />
      {error && (
        <p role="alert" className="text-action">
          {error}
        </p>
      )}
      <button
        type="button"
        className="btn btn-primary"
        onClick={() => {
          const due = readDeadline(value);
          if (typeof due === "string") return setError(due);
          setError(null);
          onSave(due);
        }}
      >
        Enregistrer l&apos;échéance
      </button>
    </div>
  );
}
