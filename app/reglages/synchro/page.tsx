"use client";

import { useState, type FormEvent } from "react";
import ConfirmButton from "@/components/ConfirmButton";
import { useStore } from "@/lib/store";
import { timeFmt } from "@/lib/ui";

export default function SyncPage() {
  const { syncCode, syncStatus, syncNow, startSync, joinSync, stopSync } = useStore();
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const [copied, setCopied] = useState(false);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Échec de la synchronisation.");
    } finally {
      setBusy(false);
    }
  };

  // Le chiffrement du navigateur n'existe qu'en HTTPS (ou sur localhost).
  if (!window.isSecureContext) {
    return (
      <p className="rounded-lg bg-menthe px-4 py-3">
        La synchronisation a besoin d&apos;une adresse sécurisée (https). Elle sera disponible une fois le site mis en ligne.
      </p>
    );
  }

  const alert = error && (
    <p role="alert" className="rounded-lg bg-menthe px-4 py-3">
      {error}
    </p>
  );

  if (!syncCode) {
    return (
      <div className="space-y-8">
        <section>
          <h2 className="font-semibold">Premier appareil</h2>
          <p className="mt-1 mb-3 text-ardoise">Crée un code, puis saisis-le sur ton autre appareil pour retrouver les mêmes données.</p>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => run(startSync)}>
            Créer mon code
          </button>
        </section>
        <form
          className="border-t border-brume pt-6"
          onSubmit={(e: FormEvent) => {
            e.preventDefault();
            run(() => joinSync(input));
          }}
        >
          <label className="block">
            <span className="label">J&apos;ai déjà un code</span>
            <input
              className="field font-mono uppercase"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="XXXX-XXXX-XXXX-XXXX-XXXX"
              autoCapitalize="characters"
              autoCorrect="off"
              autoComplete="off"
            />
          </label>
          <p className="my-3 text-sm text-ardoise">Les tâches des deux appareils sont réunies. Les réglages du code remplacent ceux-ci.</p>
          <button type="submit" className="btn btn-soft" disabled={busy || !input.trim()}>
            Relier cet appareil
          </button>
        </form>
        {alert}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <p role="status" className="font-semibold">
        {syncStatus.state === "ok" && `Synchronisé à ${timeFmt.format(syncStatus.at)}`}
        {syncStatus.state === "syncing" && "Synchronisation…"}
        {syncStatus.state === "error" && <span className="text-marine">{syncStatus.message}</span>}
        {syncStatus.state === "off" && "Synchronisation activée"}
      </p>

      <section>
        <h2 className="label">Ton code</h2>
        <p className="rounded-lg bg-givre px-4 py-3 font-mono text-lg break-all">
          {shown ? syncCode : "••••-••••-••••-••••-••••"}
        </p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" className="btn btn-soft" onClick={() => setShown(!shown)}>
            {shown ? "Masquer" : "Afficher"}
          </button>
          <button type="button" className="btn btn-soft" onClick={() => navigator.clipboard.writeText(syncCode).then(() => setCopied(true))}>
            {copied ? "Copié" : "Copier"}
          </button>
          <button type="button" className="btn btn-link" onClick={() => run(syncNow)}>
            Synchroniser maintenant
          </button>
        </div>
        <p className="mt-3 text-sm text-ardoise">
          Garde-le pour toi : il donne accès à tes données. S&apos;il est perdu sur tous tes appareils, personne ne peut le retrouver.
        </p>
      </section>

      <section className="flex flex-wrap gap-2 border-t border-brume pt-6">
        <button type="button" className="btn btn-soft" disabled={busy} onClick={() => run(() => stopSync(false))}>
          Déconnecter cet appareil
        </button>
        <ConfirmButton
          label="Effacer la copie en ligne"
          question="Effacer la copie en ligne ? Les données restent sur chaque appareil, mais un appareil encore relié la recréera : déconnecte-les aussi."
          disabled={busy}
          onConfirm={() => run(() => stopSync(true))}
        />
      </section>
      {alert}
    </div>
  );
}
