"use client";

import { useRef, useState } from "react";

/** Ajoute le texte d'un PDF (sujet, courrier…) aux détails d'une tâche. */
export default function PdfImport({ onText }: { onText: (text: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const read = async (files: File[]) => {
    setBusy(true);
    setError(null);
    const texts: string[] = [];
    const failed: string[] = [];
    for (const file of files) {
      try {
        const form = new FormData();
        form.append("file", file);
        const res = await fetch("/api/documents/convert", { method: "POST", body: form });
        const body = (await res.json().catch(() => null)) as { markdown?: string; error?: string } | null;
        if (!res.ok || !body?.markdown) throw new Error(body?.error ?? `Lecture impossible (${res.status})`);
        texts.push(files.length > 1 ? `# ${file.name}\n${body.markdown}` : body.markdown);
      } catch (err) {
        failed.push(`${file.name} : ${err instanceof Error ? err.message : "lecture impossible"}`);
      }
    }
    // Un seul envoi : tous les textes arrivent ensemble.
    if (texts.length) onText(texts.join("\n\n"));
    setError(failed.join(" ") || null);
    setBusy(false);
  };

  return (
    <div>
      <button type="button" className="btn btn-link -ml-2" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? "Lecture des PDF…" : "Lire des PDF dans la consigne"}
      </button>
      <input
        ref={input}
        type="file"
        multiple
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          if (files.length) read(files);
        }}
      />
      {error && (
        <p role="alert" className="text-sm text-marine">
          {error}
        </p>
      )}
    </div>
  );
}
