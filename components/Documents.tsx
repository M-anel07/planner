"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { FileText, Folder, Link2, Upload, X } from "lucide-react";
import { folderPath, linkName, safeUrl } from "@/lib/docs";
import { driveEnabled, ensureFolder, preloadGoogle, requestToken, uploadFile } from "@/lib/drive";
import { useStore } from "@/lib/store";
import type { Assignment, TaskDocLink } from "@/lib/types";

const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("");

const external = { target: "_blank", rel: "noopener noreferrer" } as const;

/** Une ligne cliquable ; `onRemove` affiche le bouton de retrait. */
export function DocRow({ doc, note, onRemove }: { doc: TaskDocLink; note?: string; onRemove?: () => void }) {
  return (
    <li className="flex items-center gap-1">
      <a href={doc.url} {...external} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 rounded-lg bg-brume px-3 py-2 hover:bg-menthe">
        <FileText className="h-4 w-4 shrink-0 text-ardoise" aria-hidden />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{doc.name}</span>
          {note && <span className="block truncate text-xs text-ardoise">{note}</span>}
        </span>
      </a>
      {onRemove && (
        <button type="button" className="btn !w-11 !px-0 text-ardoise hover:bg-brume" aria-label={`Retirer ${doc.name}`} onClick={onRemove}>
          <X className="h-4 w-4" />
        </button>
      )}
    </li>
  );
}

/** Déposer des fichiers dans le dossier Drive de la tâche, ou ajouter un lien. */
export function AddDocument({ task, stepId }: { task: Assignment; stepId?: string }) {
  const { addFiles, setFolder } = useStore();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [linking, setLinking] = useState(false);
  const [url, setUrl] = useState("");
  const [name, setName] = useState("");
  /** Jeton demandé au clic, avant que le sélecteur de fichiers ne s'ouvre. */
  const token = useRef<Promise<string> | null>(null);
  useEffect(preloadGoogle, []);

  const connect = () => {
    setError(null);
    const pending = requestToken();
    pending.catch((err: Error) => setError(err.message));
    return pending;
  };

  const createFolder = async () => {
    const pending = connect();
    setBusy("Création du dossier…");
    try {
      setFolder(task.id, await ensureFolder(await pending, folderPath(task)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Dossier impossible à créer.");
    } finally {
      setBusy(null);
    }
  };

  const upload = async (files: File[]) => {
    try {
      const access = await (token.current ?? requestToken());
      // Retrouvé ou recréé à chaque dépôt : un dossier supprimé dans Drive ne bloque pas.
      const folder = await ensureFolder(access, folderPath(task));
      setFolder(task.id, folder);
      for (const [i, file] of files.entries()) {
        setBusy(`Envoi ${i + 1} sur ${files.length} : ${file.name}`);
        const sent = await uploadFile(access, folder.id, file);
        addFiles(task.id, [{ id: newId(), name: file.name, url: sent.url, step: stepId, added_at: new Date().toISOString() }]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Envoi impossible.");
    } finally {
      setBusy(null);
    }
  };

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

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {driveEnabled && (
          <>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy !== null}
              onClick={() => {
                token.current = connect();
                input.current?.click();
              }}
            >
              <Upload className="h-4 w-4" aria-hidden /> Déposer des fichiers
            </button>
            <input
              ref={input}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = "";
                if (files.length) upload(files);
              }}
            />
          </>
        )}
        <button type="button" className="btn btn-outline" aria-expanded={linking} onClick={() => setLinking(!linking)}>
          <Link2 className="h-4 w-4" aria-hidden /> Ajouter un lien
        </button>
        {driveEnabled && !task.folder && (
          <button type="button" className="btn btn-outline" disabled={busy !== null} onClick={createFolder}>
            <Folder className="h-4 w-4" aria-hidden /> Créer le dossier
          </button>
        )}
      </div>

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
    </div>
  );
}

export function FolderLink({ task }: { task: Assignment }) {
  if (!task.folder) return null;
  return (
    <a href={task.folder.url} {...external} className="btn btn-soft w-full !justify-start">
      <Folder className="h-5 w-5" aria-hidden /> Ouvrir le dossier de travail
    </a>
  );
}
