"use client";

import Link from "next/link";
import { DocRow, FolderLink } from "@/components/Documents";
import PageHeader from "@/components/PageHeader";
import { useStore } from "@/lib/store";

/** Tous les dossiers et documents, rangés par matière puis par devoir. */
export default function FoldersPage() {
  const { state } = useStore();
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
          <div className="space-y-5">
            {withDocs
              .filter((a) => (a.course ?? "Sans matière") === course)
              .map((a) => (
                <div key={a.id} className="space-y-2">
                  <h3 className="font-semibold">
                    <Link href={`/taches/${a.id}`} className="hover:underline">
                      {a.title}
                    </Link>
                    {a.status === "done" && <span className="ml-2 text-sm font-normal text-ardoise">terminée</span>}
                  </h3>
                  <FolderLink task={a} />
                  <ul className="space-y-1">
                    {(a.files ?? []).map((d) => (
                      <DocRow key={d.id} doc={d} note={state.tasks.find((t) => t.id === d.step)?.title} />
                    ))}
                  </ul>
                </div>
              ))}
          </div>
        </section>
      ))}
    </div>
  );
}
