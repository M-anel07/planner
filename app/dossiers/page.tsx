"use client";

import Link from "next/link";
import ConfirmButton from "@/components/ConfirmButton";
import { OpenFolder } from "@/components/Documents";
import PageHeader from "@/components/PageHeader";
import { useStore } from "@/lib/store";

/** Tous les dossiers, rangés par matière. Chaque devoir a le sien. */
export default function FoldersPage() {
  const { state, deleteFolder } = useStore();
  const withDocs = state.assignments.filter((a) => a.folder || a.files?.length);
  const courses = [...new Set(withDocs.map((a) => a.course ?? "Sans matière"))].sort((a, b) => a.localeCompare(b, "fr"));

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Dossiers" />
      {withDocs.length === 0 && (
        <p className="border-t border-brume py-10 text-center text-ardoise">
          Aucun document pour l&apos;instant. Ouvre une tâche dans{" "}
          <Link href="/taches" className="underline">
            Tâches
          </Link>{" "}
          pour en ajouter.
        </p>
      )}
      {courses.map((course) => (
        <section key={course} className="mb-8">
          <h2 className="mb-3 border-b-2 border-turquoise pb-1 text-lg font-bold">{course}</h2>
          <ul className="space-y-4">
            {withDocs
              .filter((a) => (a.course ?? "Sans matière") === course)
              .map((a) => (
                <li key={a.id} className="space-y-2">
                  <h3 className="font-semibold">
                    <Link href={`/taches/${a.id}`} className="hover:underline">
                      {a.title}
                    </Link>
                    {a.status === "done" && <span className="ml-2 text-sm font-normal text-ardoise">terminée</span>}
                  </h3>
                  <OpenFolder task={a} />
                  <ConfirmButton
                    label="Supprimer le dossier"
                    question={`Supprimer le dossier de « ${a.title} » ? Les fichiers enregistrés sur cet appareil seront effacés. Ceux de Google Drive restent dans ton Drive.`}
                    confirmLabel="Supprimer le dossier"
                    onConfirm={() => deleteFolder(a.id)}
                  />
                </li>
              ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
