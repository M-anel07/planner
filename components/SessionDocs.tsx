"use client";

import { useState } from "react";
import { docsFor } from "@/lib/docs";
import type { Session } from "@/lib/sessions";
import { useStore } from "@/lib/store";
import { AddDocument, DocRow, FolderLink } from "./Documents";

/** Pendant une session : les documents de l'étape en cours, le dossier, et de quoi déposer. */
export default function SessionDocs({ session }: { session: Session }) {
  const { state } = useStore();
  const [adding, setAdding] = useState(false);
  const task = session.assignment;
  if (!task) return null;
  const allSteps = state.tasks.filter((t) => t.assignment_id === task.id).map((t) => t.id);
  const docs = docsFor(task, session.stepIds, allSteps);

  return (
    <div className="mt-3 space-y-2">
      {docs.length > 0 && (
        <ul className="space-y-1" aria-label="Documents">
          {docs.map((d) => (
            <DocRow key={d.id} doc={d} />
          ))}
        </ul>
      )}
      <FolderLink task={task} />
      <button type="button" className="btn btn-link -ml-2" aria-expanded={adding} onClick={() => setAdding(!adding)}>
        {adding ? "Fermer" : "Ajouter un document"}
      </button>
      {adding && <AddDocument task={task} stepId={session.stepIds[0]} />}
    </div>
  );
}
