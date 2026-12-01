"use client";

import { useState, type FormEvent } from "react";
import { useStore } from "@/lib/store";
import { DESCRIPTION_MAX } from "@/lib/types";
import DeadlineField, { initialDeadline, readDeadline } from "./DeadlineField";
import PdfImport from "./PdfImport";

/** Durées proposées en heures ; 0 = estimation automatique. */
const DURATIONS = [
  [0, "Estimée automatiquement"],
  [0.5, "30 min"],
  [1, "1 h"],
  [2, "2 h"],
  [3, "3 h"],
  [5, "5 h"],
  [10, "10 h"],
  [20, "20 h"],
] as const;

/** Ajout d'une tâche : un titre et une date suffisent, le reste est facultatif. */
export default function NewTaskForm({ onDone }: { onDone: () => void }) {
  const { state, addTask } = useStore();
  const [title, setTitle] = useState("");
  const [due, setDue] = useState(() => initialDeadline());
  const [course, setCourse] = useState("");
  const [hours, setHours] = useState(0);
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const courses = [...new Set(state.assignments.flatMap((a) => (a.course ? [a.course] : [])))];

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 2) return setError("Donne un titre à la tâche.");
    const deadline = readDeadline(due);
    if (typeof deadline === "string") return setError(deadline);
    setBusy(true);
    setError(null);
    try {
      await addTask(
        { title: title.trim(), course: course.trim() || null, description: description.trim() || null, ...deadline },
        hours || null,
      );
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ajout impossible.");
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="mb-6 space-y-4 rounded-xl bg-givre p-4" noValidate>
      <label className="block">
        <span className="label">Titre</span>
        <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} autoFocus autoComplete="off" />
      </label>
      <DeadlineField value={due} onChange={setDue} />

      <details>
        <summary className="flex min-h-11 cursor-pointer items-center text-ardoise">Plus d&apos;options</summary>
        <div className="space-y-4 pt-2">
          <label className="block">
            <span className="label">Matière</span>
            <input className="field" list="matieres" value={course} onChange={(e) => setCourse(e.target.value)} maxLength={100} />
            <datalist id="matieres">
              {courses.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </label>
          <label className="block">
            <span className="label">Durée</span>
            <select className="field" value={hours} onChange={(e) => setHours(Number(e.target.value))}>
              {DURATIONS.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <div>
            <label className="block">
              <span className="label">Consigne</span>
              <textarea className="field" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={DESCRIPTION_MAX} />
            </label>
            <PdfImport onText={(t) => setDescription((d) => [d, t].filter(Boolean).join("\n\n").slice(0, DESCRIPTION_MAX))} />
          </div>
        </div>
      </details>

      {error && (
        <p role="alert" className="rounded-lg bg-menthe px-4 py-3 font-semibold">
          {error}
        </p>
      )}
      <button type="submit" className="btn btn-primary w-full" disabled={busy}>
        {busy ? "Ajout en cours…" : "Ajouter"}
      </button>
    </form>
  );
}
