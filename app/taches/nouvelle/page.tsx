"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import AddSwitch from "@/components/AddSwitch";
import CategoryField, { categoriesOf } from "@/components/CategoryField";
import Choices from "@/components/Choices";
import DeadlineField, { initialDeadline, readDeadline } from "@/components/DeadlineField";
import PageHeader from "@/components/PageHeader";
import PdfImport from "@/components/PdfImport";
import { useStore } from "@/lib/store";
import { DESCRIPTION_MAX } from "@/lib/types";

/** 0 = estimation automatique, -1 = autre durée. */
const DURATIONS = [
  { value: 0, label: "Auto" },
  { value: 0.25, label: "15 min" },
  { value: 0.5, label: "30 min" },
  { value: 1, label: "1 h" },
  { value: 2, label: "2 h" },
  { value: -1, label: "Autre" },
];

export default function NewTaskPage() {
  const router = useRouter();
  const { state, addTask } = useStore();
  const [title, setTitle] = useState("");
  const [due, setDue] = useState(() => initialDeadline());
  const [duration, setDuration] = useState(0);
  const [custom, setCustom] = useState("3");
  const [course, setCourse] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const categories = categoriesOf(state.assignments);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 2) return setError("Donne un titre à la tâche.");
    const deadline = readDeadline(due);
    if (typeof deadline === "string") return setError(deadline);
    const typed = Number(custom.replace(",", "."));
    if (duration === -1 && !(typed >= 0.25 && typed <= 100)) return setError("Indique un nombre d'heures entre 0,25 et 100.");
    const hours = duration === -1 ? Math.round(typed * 4) / 4 : duration || null;
    setBusy(true);
    setError(null);
    try {
      const id = await addTask(
        { title: title.trim(), course: course.trim() || null, description: description.trim() || null, ...deadline },
        hours,
      );
      router.replace(`/taches/${id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ajout impossible.");
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title="Ajouter" back={{ href: "/taches", label: "Tâches" }} />
      <AddSwitch current="/taches/nouvelle" />
      <form onSubmit={submit} className="space-y-5" noValidate>
        <label className="block">
          <span className="label">Titre</span>
          <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} autoFocus autoComplete="off" />
        </label>
        <DeadlineField value={due} onChange={setDue} />
        <div className="space-y-2">
          <Choices legend="Durée" options={DURATIONS} value={duration} onChange={setDuration} />
          {duration === -1 && (
            <input
              className="field"
              inputMode="decimal"
              aria-label="Nombre d'heures"
              value={custom}
              onChange={(e) => setCustom(e.target.value)}
            />
          )}
          <p className="text-sm text-doux">
            {duration === 0 ? "Le temps est estimé et découpé en étapes." : "La tâche est placée avec cette durée, sans estimation."}
          </p>
        </div>
        <CategoryField value={course} onChange={setCourse} suggestions={categories} />
        <div>
          <label className="block">
            <span className="label">
              Détails <span className="font-normal text-doux">(facultatif)</span>
            </span>
            <textarea className="field" rows={4} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={DESCRIPTION_MAX} />
          </label>
          <PdfImport onText={(t) => setDescription((d) => [d, t].filter(Boolean).join("\n\n").slice(0, DESCRIPTION_MAX))} />
        </div>
        {error && (
          <p role="alert" className="rounded-lg bg-peche px-4 py-3">
            {error}
          </p>
        )}
        <button type="submit" className="btn btn-primary w-full" disabled={busy}>
          {busy ? "Estimation du temps…" : "Ajouter la tâche"}
        </button>
      </form>
    </div>
  );
}
