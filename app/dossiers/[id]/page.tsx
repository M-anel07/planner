"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import ConfirmButton from "@/components/ConfirmButton";
import { AddDocument, DocRow, FolderLink } from "@/components/Documents";
import PageHeader from "@/components/PageHeader";
import { useStore } from "@/lib/store";

/** Le dossier d'un devoir : ses fichiers, ses liens, et le dossier Google Drive s'il existe. */
export default function FolderPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { state, removeFile, deleteFolder } = useStore();
  const task = state.assignments.find((a) => a.id === id);
  const back = { href: "/dossiers", label: "Dossiers" };
  if (!task) return <PageHeader title="Dossier introuvable" back={back} />;
  const files = task.files ?? [];

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <PageHeader title={task.title} subtitle={task.course ?? "Sans matière"} back={back} />
      <FolderLink task={task} />

      <section className="space-y-2">
        <h2 className="font-semibold">
          Documents <span className="font-normal text-ardoise">({files.length})</span>
        </h2>
        {files.length === 0 ? (
          <p className="rounded-lg bg-givre px-4 py-3 text-ardoise">Ce dossier est vide.</p>
        ) : (
          <ul className="space-y-1">
            {files.map((f) => (
              <DocRow key={f.id} doc={f} note={state.tasks.find((t) => t.id === f.step)?.title} onRemove={() => removeFile(task.id, f.id)} />
            ))}
          </ul>
        )}
      </section>

      <AddDocument task={task} />

      <div className="flex flex-wrap items-center gap-2 border-t border-brume pt-4">
        <Link href={`/taches/${task.id}`} className="btn btn-outline">
          Voir la tâche
        </Link>
        <ConfirmButton
          label="Supprimer le dossier"
          question={`Supprimer le dossier de « ${task.title} » ? Les fichiers enregistrés sur cet appareil seront effacés. Ceux de Google Drive restent dans ton Drive.`}
          confirmLabel="Supprimer le dossier"
          onConfirm={() => {
            router.replace("/dossiers");
            deleteFolder(task.id);
          }}
        />
      </div>
    </div>
  );
}
