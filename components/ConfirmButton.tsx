"use client";

import { useEffect, useRef, useState } from "react";

/** Action à confirmer dans une fenêtre au premier plan (les `confirm()` du navigateur sont parfois bloqués). */
export default function ConfirmButton({
  label,
  question,
  onConfirm,
  disabled,
  confirmLabel = "Oui, confirmer",
}: {
  label: string;
  question: string;
  onConfirm: () => void;
  disabled?: boolean;
  confirmLabel?: string;
}) {
  const [asking, setAsking] = useState(false);
  return (
    <>
      <button type="button" className="btn btn-link" disabled={disabled} onClick={() => setAsking(true)}>
        {label}
      </button>
      {asking && (
        <ConfirmDialog
          question={question}
          confirmLabel={confirmLabel}
          onCancel={() => setAsking(false)}
          onConfirm={() => {
            setAsking(false);
            onConfirm();
          }}
        />
      )}
    </>
  );
}

function ConfirmDialog({
  question,
  confirmLabel,
  onConfirm,
  onCancel,
}: {
  question: string;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onClose={onCancel}
      onClick={(e) => e.target === ref.current && onCancel()}
      aria-label={question}
      className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-2xl bg-white p-0 text-nuit shadow-2xl backdrop:bg-nuit/60"
    >
      <div className="space-y-4 p-5">
        <p className="text-lg font-semibold break-words">{question}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-primary" onClick={onConfirm}>
            {confirmLabel}
          </button>
          <button type="button" className="btn btn-soft" autoFocus onClick={onCancel}>
            Annuler
          </button>
        </div>
      </div>
    </dialog>
  );
}
