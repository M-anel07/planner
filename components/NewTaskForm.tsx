"use client";

import { useState, type FormEvent } from "react";
import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { folderPath, linkName, safeUrl } from "@/lib/docs";
import { driveEnabled, ensureFolder } from "@/lib/drive";
import { dayString } from "@/lib/events";
import type { ParsedNote } from "@/lib/parse-note";
import { useStore } from "@/lib/store";
import { DESCRIPTION_MAX } from "@/lib/types";
import Choices from "./Choices";
import DeadlineField, { initialDeadline, readDeadline } from "./DeadlineField";
import { useGoogleGate } from "./GoogleGate";
import PdfImport from "./PdfImport";

type Kind = "devoir" | "evaluation" | "oral";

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
  const { state, addTask, addFiles, setFolder } = useStore();
  const { run, gate } = useGoogleGate();
  const [note, setNote] = useState("");
  const [reading, setReading] = useState(false);
  const [noteInfo, setNoteInfo] = useState<string | null>(null);
  const [kind, setKind] = useState<Kind>("devoir");
  const [title, setTitle] = useState("");
  const [due, setDue] = useState(() => initialDeadline());
  const [course, setCourse] = useState("");
  const [hours, setHours] = useState(0);
  const [description, setDescription] = useState("");
  const [link, setLink] = useState("");
  const [makeFolder, setMakeFolder] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const courses = [...new Set(state.assignments.flatMap((a) => (a.course ? [a.course] : [])))];
  const exam = kind === "evaluation";
  const oral = kind === "oral";

  /** Note en vrac → champs du formulaire, à vérifier avant d'ajouter. */
  const fillFromNote = async () => {
    setReading(true);
    setNoteInfo(null);
    try {
      const now = new Date();
      const res = await fetch("/api/parse", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: note, today: dayString(now) }),
      });
      const body = (await res.json().catch(() => null)) as (ParsedNote & { error?: string }) | null;
      if (!res.ok || !body || body.error) throw new Error(body?.error ?? "Lecture impossible.");
      if (body.title) setTitle(body.title);
      setKind(body.kind);
      if (body.date) setDue({ ...due, mode: "date", date: body.date, time: body.time ?? due.time });
      if (body.course) setCourse(body.course);
      if (body.description) setDescription(body.description);
      if (body.link) setLink(body.link);
      if (body.course || body.link || body.description) setOptionsOpen(true);
      setNoteInfo(
        body.date
          ? "Formulaire rempli : vérifie chaque champ avant d'ajouter."
          : "Formulaire rempli, mais aucune date n'a été trouvée : choisis-la toi-même.",
      );
    } catch (err) {
      setNoteInfo(err instanceof Error ? err.message : "Lecture impossible.");
    } finally {
      setReading(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 2) return setError("Donne un titre à la tâche.");
    const deadline = readDeadline(due, oral);
    if (typeof deadline === "string") return setError(deadline);
    const url = link.trim() ? safeUrl(link) : null;
    if (link.trim() && !url) return setError("Le lien n'est pas valide.");
    setError(null);

    const create = async (token: string | null) => {
      setBusy(true);
      try {
        const task = { exam, oral, title: title.trim(), course: course.trim() || null, description: description.trim() || null, ...deadline };
        const id = await addTask(task, hours || null);
        if (url) addFiles(id, [{ id: `${id}-lien`, name: linkName(url), url, added_at: new Date().toISOString() }]);
        // La tâche existe déjà : un échec ici se rattrape avec « Créer le dossier Drive » sur sa page.
        if (token) await ensureFolder(token, folderPath(task)).then((f) => setFolder(id, f), () => undefined);
        onDone();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Ajout impossible.");
        setBusy(false);
      }
    };
    if (makeFolder) run(create);
    else create(null);
  };

  /** Mis en avant pour une évaluation (matière du quiz), sinon rangé dans les options. */
  const consigne = (
    <div>
      <label className="block">
        <span className="label">{exam ? "À réviser (vocabulaire, cours…)" : "Consigne"}</span>
        <textarea
          className="field"
          rows={exam ? 5 : 3}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={DESCRIPTION_MAX}
          placeholder={exam ? "Un mot par ligne : deadline : date limite" : undefined}
        />
      </label>
      <PdfImport onText={(t) => setDescription((d) => [d, t].filter(Boolean).join("\n\n").slice(0, DESCRIPTION_MAX))} />
    </div>
  );

  return (
    <form onSubmit={submit} className="mb-6 space-y-4 rounded-xl bg-givre p-4" noValidate>
      <section className="rounded-lg border-2 border-dashed border-ardoise/40 p-3">
        <label className="block">
          <span className="label">Note en vrac</span>
          <textarea
            className="field"
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={4000}
            placeholder="Colle ou écris ce que le professeur a dit : « Rendu du dossier UX pour vendredi prochain, avec le lien Figma, et un oral de 10 min »"
          />
        </label>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <button type="button" className="btn btn-outline" disabled={reading || note.trim().length < 8} onClick={fillFromNote}>
            {reading ? "Lecture de la note…" : "Remplir le formulaire"}
          </button>
          {noteInfo && (
            <p role="status" className="min-w-0 flex-1 text-sm font-semibold">
              {noteInfo}
            </p>
          )}
        </div>
      </section>

      <Choices
        legend="Type"
        value={kind}
        onChange={setKind}
        options={[
          { value: "devoir", label: "Devoir" },
          { value: "evaluation", label: "Évaluation" },
          { value: "oral", label: "Oral" },
        ]}
      />
      <label className="block">
        <span className="label">Titre</span>
        <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} autoFocus autoComplete="off" />
      </label>
      <DeadlineField
        value={due}
        onChange={setDue}
        withTime={oral}
        legend={exam ? "Date de l'évaluation" : oral ? "Date de l'oral" : "À rendre"}
      />
      {exam && consigne}

      <details className="group" open={optionsOpen} onToggle={(e) => setOptionsOpen(e.currentTarget.open)}>
        <summary className="btn btn-outline w-full list-none [&::-webkit-details-marker]:hidden">
          <SlidersHorizontal className="h-4 w-4" aria-hidden />
          Plus d&apos;options : matière, durée, documents
          <ChevronDown className="h-4 w-4 group-open:rotate-180" aria-hidden />
        </summary>
        <div className="space-y-4 pt-4">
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
          <label className="block">
            <span className="label">Lien vers la ressource (consigne, dossier, rendu)</span>
            <input
              className="field"
              value={link}
              onChange={(e) => setLink(e.target.value)}
              placeholder="https://… (Figma, Drive, ENT)"
              inputMode="url"
              autoCapitalize="none"
              aria-describedby="link-help"
            />
            <span id="link-help" className="mt-1 block text-sm text-ardoise">
              Facultatif. Le lien sera rangé dans les documents de la tâche, avec ses fichiers.
            </span>
          </label>
          {driveEnabled && (
            <label className="flex cursor-pointer items-center gap-3">
              <input type="checkbox" checked={makeFolder} onChange={(e) => setMakeFolder(e.target.checked)} />
              Créer aussi un dossier Google Drive pour ce devoir
            </label>
          )}
          {!exam && consigne}
        </div>
      </details>

      {error && (
        <p role="alert" className="rounded-lg bg-menthe px-4 py-3 font-semibold">
          {error}
        </p>
      )}
      {gate}
      <button type="submit" className="btn btn-primary w-full" disabled={busy}>
        {busy ? "Ajout en cours…" : "Ajouter"}
      </button>
    </form>
  );
}
