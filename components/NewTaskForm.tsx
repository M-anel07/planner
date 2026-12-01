"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ChevronDown, SlidersHorizontal } from "lucide-react";
import { folderPath, safeUrl } from "@/lib/docs";
import { driveEnabled, ensureFolder, preloadGoogle, requestToken } from "@/lib/drive";
import { useStore } from "@/lib/store";
import { DESCRIPTION_MAX } from "@/lib/types";
import Choices from "./Choices";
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
  const { state, addTask, addFiles, setFolder } = useStore();
  const [title, setTitle] = useState("");
  const [exam, setExam] = useState(false);
  const [due, setDue] = useState(() => initialDeadline());
  const [course, setCourse] = useState("");
  const [hours, setHours] = useState(0);
  const [description, setDescription] = useState("");
  const [folderLink, setFolderLink] = useState("");
  const [makeFolder, setMakeFolder] = useState(false);
  useEffect(preloadGoogle, []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const courses = [...new Set(state.assignments.flatMap((a) => (a.course ? [a.course] : [])))];

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 2) return setError("Donne un titre à la tâche.");
    const deadline = readDeadline(due);
    if (typeof deadline === "string") return setError(deadline);
    const link = folderLink.trim() ? safeUrl(folderLink) : null;
    if (folderLink.trim() && !link) return setError("Le lien du dossier n'est pas valide.");
    // La connexion à Google doit être demandée dès le clic.
    const token = makeFolder ? requestToken() : null;
    setBusy(true);
    setError(null);
    try {
      const access = token ? await token : null;
      const task = { exam, title: title.trim(), course: course.trim() || null, description: description.trim() || null, ...deadline };
      const id = await addTask(task, hours || null);
      if (link) {
        addFiles(id, [{ id: `${id}-dossier`, name: "Dossier de travail", url: link, added_at: new Date().toISOString() }]);
      }
      // La tâche existe déjà : un échec ici se rattrape avec « Créer le dossier » sur sa page.
      if (access) await ensureFolder(access, folderPath(task)).then((f) => setFolder(id, f), () => undefined);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Ajout impossible.");
      setBusy(false);
    }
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
      <Choices
        legend="Type"
        value={exam}
        onChange={setExam}
        options={[
          { value: false, label: "Devoir" },
          { value: true, label: "Évaluation" },
        ]}
      />
      <label className="block">
        <span className="label">Titre</span>
        <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} autoFocus autoComplete="off" />
      </label>
      <DeadlineField value={due} onChange={setDue} legend={exam ? "Date de l'évaluation" : "À rendre"} />
      {exam && consigne}

      <details className="group">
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
            <span className="label">Lien d&apos;un dossier existant</span>
            <input
              className="field"
              value={folderLink}
              onChange={(e) => setFolderLink(e.target.value)}
              placeholder="Google Drive, Figma…"
              inputMode="url"
              autoCapitalize="none"
            />
          </label>
          {driveEnabled && (
            <label className="flex cursor-pointer items-center gap-3">
              <input type="checkbox" checked={makeFolder} onChange={(e) => setMakeFolder(e.target.checked)} />
              Créer un dossier Google Drive pour ce devoir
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
      <button type="submit" className="btn btn-primary w-full" disabled={busy}>
        {busy ? "Ajout en cours…" : "Ajouter"}
      </button>
    </form>
  );
}
