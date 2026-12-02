"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { peekToken, preloadGoogle, requestToken } from "@/lib/drive";

type Job = (token: string) => Promise<void>;

/**
 * Prévient avant d'ouvrir la fenêtre de connexion Google, et ne charge le script de Google
 * qu'à ce moment-là (aucun échange avec Google tant qu'on n'utilise pas Drive).
 * `run` exécute la tâche tout de suite si une connexion est déjà active.
 */
export function useGoogleGate(): { run: (job: Job) => void; gate: ReactNode } {
  const [job, setJob] = useState<Job | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = (next: Job) => {
    setError(null);
    const token = peekToken();
    if (token) return void next(token);
    preloadGoogle();
    setJob(() => next);
  };

  const proceed = () => {
    if (!job) return;
    setJob(null);
    // Appelé directement dans le clic : sinon le navigateur bloque la fenêtre.
    requestToken().then(job, (err: Error) => setError(err.message));
  };

  const gate = (
    <>
      {job && <GoogleWarning onContinue={proceed} onCancel={() => setJob(null)} />}
      {error && (
        <p role="alert" className="rounded-lg bg-menthe px-3 py-2 text-sm font-semibold">
          {error}
        </p>
      )}
    </>
  );
  return { run, gate };
}

function GoogleWarning({ onContinue, onCancel }: { onContinue: () => void; onCancel: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      onClose={onCancel}
      onClick={(e) => e.target === ref.current && onCancel()}
      aria-labelledby="google-title"
      className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-2xl bg-white p-0 text-nuit shadow-2xl backdrop:bg-nuit/60"
    >
      <div className="space-y-3 p-5">
        <h2 id="google-title" className="text-lg font-bold">
          Connexion à Google Drive
        </h2>
        <p>
          <strong>Une fenêtre Google va s&apos;ouvrir</strong> pour te connecter. Si rien ne s&apos;affiche, autorise les
          fenêtres pop-up pour ce site.
        </p>
        <p className="text-sm text-ardoise">
          L&apos;application n&apos;accède qu&apos;aux fichiers et dossiers qu&apos;elle crée elle-même, jamais au reste de ton
          Drive.
        </p>
        <div className="flex flex-wrap gap-2 pt-1">
          <button type="button" className="btn btn-primary" onClick={onContinue}>
            Continuer
          </button>
          <button type="button" className="btn btn-soft" autoFocus onClick={onCancel}>
            Annuler
          </button>
        </div>
      </div>
    </dialog>
  );
}
