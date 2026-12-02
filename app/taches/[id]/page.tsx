"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import ConfirmButton from "@/components/ConfirmButton";
import { AddDocument, DocRow, FolderLink, OpenFolder } from "@/components/Documents";
import PageHeader from "@/components/PageHeader";
import Steps from "@/components/Steps";
import DeadlineField, { initialDeadline, readDeadline } from "@/components/DeadlineField";
import PdfImport from "@/components/PdfImport";
import { useStore, type DueOptions } from "@/lib/store";
import { DESCRIPTION_MAX, effectiveHours, type Assignment } from "@/lib/types";
import { formatDue, formatHours, longDayFmt, timeFmt, useNow } from "@/lib/ui";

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
  const stepIds = new Set(steps.map((x) => x.id));
  const next = store.state.blocks.find(
    (b) => b.status === "planned" && stepIds.has(b.task_id) && Date.parse(b.ends_at) > now.getTime(),
  );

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
        <p role="alert" className="mb-6 rounded-lg bg-menthe px-4 py-3">
          Il manque du temps libre avant l&apos;échéance. Ajoute des horaires dans les réglages ou réduis le temps prévu.
        </p>
      )}

      <Link href={`/taches/${id}/quiz`} className={`btn mb-6 w-full ${task.exam ? "btn-primary" : "btn-outline"}`}>
        Me tester avec un quiz
        {task.quiz && ` (dernier : ${task.quiz.score}/${task.quiz.total})`}
      </Link>

      <Steps task={task} steps={steps} />

      <section className="mb-8 space-y-3">
        <h2 className="font-semibold">Dossier de travail</h2>
        <OpenFolder task={task} />
        <FolderLink task={task} />
        {(task.files ?? []).length > 0 && (
          <ul className="space-y-1">
            {(task.files ?? []).map((f) => (
              <DocRow
                key={f.id}
                doc={f}
                note={steps.find((x) => x.id === f.step)?.title}
                onRemove={() => store.removeFile(id, f.id)}
              />
            ))}
          </ul>
        )}
        <AddDocument task={task} />
      </section>

      {next && !finished && (
        <p className="mb-6 text-ardoise">
          Prochaine session : {longDayFmt.format(new Date(next.starts_at))} à {timeFmt.format(new Date(next.starts_at))}.
        </p>
      )}

      <button type="button" className="btn btn-primary mb-8 w-full" onClick={() => store.toggleDone(id)}>
        {finished ? "Rouvrir la tâche" : "Marquer comme terminée"}
      </button>

      <details className="border-y border-brume">
        <summary className="flex min-h-14 cursor-pointer items-center font-semibold">Modifier</summary>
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
          <DueEditor key={`${task.deadline}|${task.month_only}`} task={task} onSave={(due) => store.editTask(id, due)} />
          <label className="block">
            <span className="label">Matière</span>
            <input
              key={task.course}
              className="field"
              defaultValue={task.course ?? ""}
              maxLength={100}
              onBlur={(e) => store.editTask(id, { course: e.target.value.trim() || null })}
            />
          </label>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-semibold">Temps prévu</span>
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
              <span className="min-w-20 text-center font-semibold tabular-nums">{formatHours(total)}</span>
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
          </div>
          <div>
            <label className="block">
              <span className="label">{task.exam ? "À réviser" : "Consigne"}</span>
              <textarea
                key={task.description}
                className="field"
                rows={5}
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
            <p role="alert" className="font-semibold">
              {error}
            </p>
          )}
        </div>
      </details>

      <div className="mt-4">
        <ConfirmButton
          label="Supprimer la tâche"
          question={`Supprimer « ${task.title} » ? Les fichiers déposés restent dans ton Drive.`}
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
    <div className="space-y-3">
      <DeadlineField value={value} onChange={setValue} withTime={task.oral} />
      {error && (
        <p role="alert" className="text-marine">
          {error}
        </p>
      )}
      <button
        type="button"
        className="btn btn-soft"
        onClick={() => {
          const due = readDeadline(value, task.oral);
          if (typeof due === "string") return setError(due);
          setError(null);
          onSave(due);
        }}
      >
        Enregistrer la date
      </button>
    </div>
  );
}
