"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import QRCode from "qrcode";
import { codeFromQr, readQrPhoto, syncLink } from "@/lib/sync/qr";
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
  /* QR code affiché dès que la synchro est active, sauf si on le masque. */
  const [qrShown, setQrShown] = useState(true);
  const [qr, setQr] = useState<string | null>(null);
  useEffect(() => {
    if (!syncCode) return setQr(null);
    const link = syncLink(window.location.origin, syncCode);
    QRCode.toDataURL(link, { width: 512, margin: 2, color: { dark: "#0b162c", light: "#ffffff" } }).then(setQr, () => setQr(null));
  }, [syncCode]);

  /* Code reçu en scannant : par l'appareil photo du téléphone (adresse) ou depuis l'app. */
  const [scanned, setScanned] = useState(false);
  const photo = useRef<HTMLInputElement>(null);
  const receive = (code: string) => {
    setInput(code);
    setScanned(true);
  };
  useEffect(() => {
    const code = codeFromQr(window.location.hash);
    if (!code) return;
    setInput(code);
    setScanned(true);
    window.history.replaceState(null, "", window.location.pathname);
  }, []);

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
        {scanned && (
          <div className="rounded-xl border-2 border-turquoise bg-menthe p-4">
            <p className="mb-3">
              <strong>QR code lu.</strong> Relie cet appareil seulement si tu viens de scanner{" "}
              <em>ton propre</em> code.
            </p>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => run(() => joinSync(input))}>
              Relier cet appareil
            </button>
          </div>
        )}
        <section className="rounded-xl bg-givre p-4">
          <h2 className="font-semibold">Relier avec un QR code</h2>
          <p className="mt-1 mb-3 text-ardoise">
            Sur ce téléphone, photographie le QR code affiché sur ton ordinateur. Rien à recopier.
          </p>
          <button type="button" className="btn btn-primary w-full" disabled={busy} onClick={() => photo.current?.click()}>
            Scanner un QR code
          </button>
          <input
            ref={photo}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (!file) return;
              run(async () => {
                const code = codeFromQr((await readQrPhoto(file)) ?? "");
                if (!code) throw new Error("Aucun QR code de synchronisation lu. Reprends la photo, bien en face et nette.");
                receive(code);
              });
            }}
          />
        </section>
        <section>
          <h2 className="font-semibold">Premier appareil (souvent l&apos;ordinateur)</h2>
          <p className="mt-1 mb-3 text-ardoise">Active la synchronisation : un QR code apparaît, à scanner avec ton téléphone.</p>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => run(startSync)}>
            Créer mon QR code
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

      <section className="rounded-xl bg-givre p-4">
        <h2 className="font-semibold">Relier ton téléphone</h2>
        {/^(localhost|127\.)/.test(window.location.hostname) && (
          <p className="mt-2 rounded-lg bg-menthe px-3 py-2 text-sm">
            Tu es sur la version de ton ordinateur : ton téléphone ne pourra pas l&apos;ouvrir. Fais-le depuis le site en
            ligne.
          </p>
        )}
        {qrShown && qr && (
          <>
            <p className="mt-1 text-sm text-ardoise">
              Sur le téléphone : Réglages, Synchro, « Scanner un QR code ». L&apos;appareil photo habituel marche aussi (le site
              s&apos;ouvre alors dans le navigateur).
            </p>
            {/* eslint-disable-next-line @next/next/no-img-element -- image générée dans le navigateur */}
            <img src={qr} alt="QR code de synchronisation" className="mx-auto mt-3 w-64 max-w-full rounded-lg" />
          </>
        )}
        <button type="button" className="btn btn-link mt-2 -ml-2" aria-expanded={qrShown} onClick={() => setQrShown(!qrShown)}>
          {qrShown ? "Masquer le QR code" : "Afficher le QR code"}
        </button>
      </section>

      <section>
        <h2 className="label">Ton code (si le QR code ne passe pas)</h2>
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
