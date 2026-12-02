"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { FileText, Folder, HardDrive, Link2, Upload, X } from "lucide-react";
import { folderPath, linkName, safeUrl } from "@/lib/docs";
import { driveEnabled, ensureFolder, uploadFile } from "@/lib/drive";
import { MAX_LOCAL_FILE, openLocalFile, saveLocalFile } from "@/lib/files";
import { useStore } from "@/lib/store";
import type { Assignment, TaskDocLink } from "@/lib/types";
import { useGoogleGate } from "./GoogleGate";

const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("");

const external = { target: "_blank", rel: "noopener noreferrer" } as const;
const rowClass = "flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg bg-brume px-3 py-2 text-left hover:bg-menthe";

/** Une ligne cliquable ; `onRemove` affiche le bouton de retrait. */
export function DocRow({ doc, note, onRemove }: { doc: TaskDocLink; note?: string; onRemove?: () => void }) {
  const [missing, setMissing] = useState(false);
  const label = (
    <>
      {doc.local ? <HardDrive className="h-4 w-4 shrink-0 text-ardoise" aria-hidden /> : <FileText className="h-4 w-4 shrink-0 text-ardoise" aria-hidden />}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{doc.name}</span>
        {(missing || note) && (
          <span className="block truncate text-xs text-ardoise">
            {missing ? "Ce fichier est enregistré sur un autre appareil." : note}
          </span>
        )}
      </span>
    </>
  );
  return (
    <li className="flex items-center gap-1">
      {doc.local ? (
        <button type="button" className={`${rowClass} cursor-pointer`} onClick={async () => setMissing(!(await openLocalFile(doc.id, doc.name)))}>
          {label}
        </button>
      ) : (
        <a href={doc.url} {...external} className={rowClass}>
          {label}
        </a>
      )}
      {onRemove && (
        <button type="button" className="btn !w-11 !px-0 text-ardoise hover:bg-brume" aria-label={`Retirer ${doc.name}`} onClick={onRemove}>
          <X className="h-4 w-4" />
        </button>
      )}
    </li>
  );
}

/** Ajouter un fichier (gardé sur cet appareil), un lien, ou envoyer vers Google Drive si activé. */
export function AddDocument({ task, stepId }: { task: Assignment; stepId?: string }) {
  const { addFiles, setFolder } = useStore();
  const { run, gate } = useGoogleGate();
  const local = useRef<HTMLInputElement>(null);
  const drive = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [linking, setLinking] = useState(false);
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");

  const keepOnDevice = async (files: File[]) => {
    setError(null);
    const problems: string[] = [];
    for (const [i, file] of files.entries()) {
      if (file.size > MAX_LOCAL_FILE) {
        problems.push(`${file.name} dépasse 25 Mo.`);
        continue;
      }
      setBusy(`Enregistrement ${i + 1} sur ${files.length} : ${file.name}`);
      try {
        const id = newId();
        await saveLocalFile(id, file);
        addFiles(task.id, [{ id, name: file.name, url: "", local: true, step: stepId, added_at: new Date().toISOString() }]);
      } catch (err) {
        problems.push(err instanceof Error ? err.message : `${file.name} : échec.`);
      }
    }
    setBusy(null);
    if (problems.length) setError(problems.join(" "));
  };

  const sendToDrive = (files: File[]) =>
    run(async (token) => {
      setError(null);
      try {
        // Retrouvé ou recréé à chaque dépôt : un dossier supprimé dans Drive ne bloque pas.
        const folder = await ensureFolder(token, folderPath(task));
        setFolder(task.id, folder);
        for (const [i, file] of files.entries()) {
          setBusy(`Envoi ${i + 1} sur ${files.length} : ${file.name}`);
          const sent = await uploadFile(token, folder.id, file);
          addFiles(task.id, [{ id: newId(), name: file.name, url: sent.url, step: stepId, added_at: new Date().toISOString() }]);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Envoi impossible.");
      } finally {
        setBusy(null);
      }
    });

  const createFolder = () =>
    run(async (token) => {
      setError(null);
      setBusy("Création du dossier…");
      try {
        setFolder(task.id, await ensureFolder(token, folderPath(task)));
      } catch (err) {
        setError(err instanceof Error ? err.message : "Dossier impossible à créer.");
      } finally {
        setBusy(null);
      }
    });

  const addLink = (e: FormEvent) => {
    e.preventDefault();
    const safe = safeUrl(url);
    if (!safe) return setError("Ce lien n'est pas valide.");
    setError(null);
    addFiles(task.id, [{ id: newId(), name: name.trim() || linkName(safe), url: safe, step: stepId, added_at: new Date().toISOString() }]);
    setUrl("");
    setName("");
    setLinking(false);
  };

  const pick = (input: React.RefObject<HTMLInputElement | null>, then: (files: File[]) => void) => (
    <input
      ref={input}
      type="file"
      multiple
      className="hidden"
      onChange={(e) => {
        const files = Array.from(e.target.files ?? []);
        e.target.value = "";
        if (files.length) then(files);
      }}
    />
  );

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn btn-primary" disabled={busy !== null} onClick={() => local.current?.click()}>
          <Upload className="h-4 w-4" aria-hidden /> Ajouter un fichier
        </button>
        {pick(local, keepOnDevice)}
        <button type="button" className="btn btn-outline" aria-expanded={linking} onClick={() => setLinking(!linking)}>
          <Link2 className="h-4 w-4" aria-hidden /> Ajouter un lien
        </button>
        {driveEnabled && (
          <>
            <button type="button" className="btn btn-outline" disabled={busy !== null} onClick={() => drive.current?.click()}>
              Envoyer vers Google Drive
            </button>
            {pick(drive, sendToDrive)}
            {!task.folder && (
              <button type="button" className="btn btn-outline" disabled={busy !== null} onClick={createFolder}>
                <Folder className="h-4 w-4" aria-hidden /> Créer le dossier Drive
              </button>
            )}
          </>
        )}
      </div>
      <p className="text-xs text-ardoise">
        Les fichiers ajoutés restent <strong>sur cet appareil</strong> : ils ne se synchronisent pas. Pour les retrouver
        partout, envoie-les vers Google Drive ou ajoute un lien.
      </p>

      {linking && (
        <form onSubmit={addLink} className="space-y-2 rounded-lg bg-givre p-3" noValidate>
          <input
            className="field"
            aria-label="Lien du document ou du dossier"
            placeholder="Colle un lien Google Drive, Figma…"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            inputMode="url"
            autoCapitalize="none"
            autoFocus
          />
          <input className="field" aria-label="Nom" placeholder="Nom (facultatif)" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
          <button type="submit" className="btn btn-primary">
            Ajouter
          </button>
        </form>
      )}

      {busy && (
        <p role="status" className="text-sm text-ardoise">
          {busy}
        </p>
      )}
      {error && (
        <p role="alert" className="rounded-lg bg-menthe px-3 py-2 text-sm font-semibold">
          {error}
        </p>
      )}
      {gate}
    </div>
  );
}

/** Dossier Google Drive de la tâche, s'il existe. */
export function FolderLink({ task }: { task: Assignment }) {
  if (!task.folder) return null;
  return (
    <a href={task.folder.url} {...external} className="btn btn-soft w-full !justify-start">
      <Folder className="h-5 w-5" aria-hidden /> Ouvrir dans Google Drive
    </a>
  );
}

/** Lien vers le dossier de la tâche dans l'application. */
export function OpenFolder({ task }: { task: Assignment }) {
  const count = task.files?.length ?? 0;
  return (
    <Link href={`/dossiers/${task.id}`} className="btn btn-soft w-full !justify-start">
      <Folder className="h-5 w-5" aria-hidden /> Ouvrir le dossier{count > 0 && ` (${count})`}
    </Link>
  );
}
