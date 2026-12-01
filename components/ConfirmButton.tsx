"use client";

import { useState } from "react";

/**
 * Action à confirmer, directement dans la page : les fenêtres `confirm()` sont bloquées par
 * certains navigateurs intégrés.
 */
export default function ConfirmButton({
  label,
  question,
  onConfirm,
  disabled,
}: {
  label: string;
  question: string;
  onConfirm: () => void;
  disabled?: boolean;
}) {
  const [asking, setAsking] = useState(false);

  if (!asking) {
    return (
      <button type="button" className="btn btn-link" disabled={disabled} onClick={() => setAsking(true)}>
        {label}
      </button>
    );
  }
  return (
    <div role="alertdialog" aria-label={question} className="w-full rounded-lg bg-menthe p-4">
      <p className="mb-3">{question}</p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            setAsking(false);
            onConfirm();
          }}
        >
          Oui, confirmer
        </button>
        <button type="button" className="btn bg-white" autoFocus onClick={() => setAsking(false)}>
          Annuler
        </button>
      </div>
    </div>
  );
}
