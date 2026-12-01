"use client";

import { useRef, useState } from "react";

/** Ajoute le texte d'un PDF (sujet, courrier…) aux détails d'une tâche. */
export default function PdfImport({ onText }: { onText: (text: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const read = async (file: File) => {
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/documents/convert", { method: "POST", body: form });
      const body = (await res.json().catch(() => null)) as { markdown?: string; error?: string } | null;
      if (!res.ok || !body?.markdown) throw new Error(body?.error ?? `Lecture impossible (${res.status})`);
      onText(body.markdown);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lecture impossible.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <button type="button" className="btn btn-link -ml-2" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? "Lecture du PDF…" : "Importer un PDF"}
      </button>
      <input
        ref={input}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) read(file);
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
