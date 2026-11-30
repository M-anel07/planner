"use client";

import Link from "next/link";
import { useRef, useState, type FormEvent } from "react";
import { ChevronRight } from "lucide-react";
import { fetchCalendar, parseCalendarText, type CalendarSource } from "@/lib/calendars";
import { useStore } from "@/lib/store";
import { shortDayFmt, timeFmt } from "@/lib/ui";

const newId = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => b.toString(16).padStart(2, "0")).join("");

export default function CalendarsPage() {
  const { state, saveCalendar, refreshCalendars } = useStore();
  const [url, setUrl] = useState("");
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);

  const add = async (read: () => Promise<Pick<CalendarSource, "url" | "label" | "events">>) => {
    setBusy(true);
    setError(null);
    try {
      saveCalendar({ id: newId(), synced_at: new Date().toISOString(), ...(await read()) });
      setUrl("");
      setLabel("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import impossible.");
    } finally {
      setBusy(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const link = url.trim();
    if (!link) return;
    add(async () => {
      const events = await fetchCalendar(link);
      return { url: link, label: label.trim() || `Agenda ${state.calendars.length + 1}`, events };
    });
  };

  return (
    <div className="space-y-8">
      <section>
        <p className="mb-4 text-doux">
          Aucune tâche n&apos;est placée pendant tes cours et rendez-vous. Les événements sur toute la journée ne comptent pas.
        </p>
        {state.calendars.length > 0 && (
          <ul className="border-t border-sable">
            {state.calendars.map((c) => (
              <li key={c.id} className="border-b border-sable">
                <Link href={`/reglages/agendas/${c.id}`} className="flex items-center gap-3 py-3 hover:bg-voile">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{c.label}</span>
                    <span className="block text-sm text-doux">
                      {Date.parse(c.synced_at) === 0
                        ? "En attente de lecture"
                        : `${c.events.length} événements, lu le ${shortDayFmt.format(new Date(c.synced_at))} à ${timeFmt.format(new Date(c.synced_at))}`}
                    </span>
                    <span className="block text-sm font-semibold text-action">Modifier les noms ou retirer</span>
                  </span>
                  <ChevronRight className="h-5 w-5 shrink-0 text-action" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
        {state.calendars.some((c) => c.url) && (
          <button type="button" className="btn btn-link -ml-2" onClick={() => refreshCalendars(true)}>
            Tout actualiser
          </button>
        )}
      </section>

      <form onSubmit={submit} className="space-y-4">
        <h2 className="font-semibold">Ajouter un agenda</h2>
        <label className="block">
          <span className="label">Nom</span>
          <input className="field" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={60} placeholder="Cours, Perso, Travail…" />
        </label>
        <label className="block">
          <span className="label">Lien de l&apos;agenda</span>
          <input
            className="field"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="https://… ou webcal://…"
            inputMode="url"
            autoCapitalize="none"
            autoCorrect="off"
          />
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="btn btn-primary" disabled={busy || !url.trim()}>
            {busy ? "Lecture…" : "Ajouter"}
          </button>
          <button type="button" className="btn btn-link" disabled={busy} onClick={() => file.current?.click()}>
            Ou importer un fichier .ics
          </button>
          <input
            ref={file}
            type="file"
            accept=".ics,text/calendar"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (!f) return;
              add(async () => {
                const text = await f.text();
                if (!text.includes("BEGIN:VCALENDAR")) throw new Error("Ce fichier n'est pas un calendrier .ics.");
                return { url: null, label: label.trim() || f.name, events: parseCalendarText(text) };
              });
            }}
          />
        </div>
        {error && (
          <p role="alert" className="rounded-lg bg-peche px-4 py-3">
            {error}
          </p>
        )}
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center text-action">Où trouver le lien ?</summary>
          <dl className="space-y-3 rounded-lg bg-voile p-4 text-[15px]">
            <div>
              <dt className="font-semibold">Emploi du temps (école, travail)</dt>
              <dd>Cherche « Exporter » ou « Lien iCal » sur ADE ou Hyperplanning.</dd>
            </div>
            <div>
              <dt className="font-semibold">iPhone (iCloud)</dt>
              <dd>
                Calendrier, Calendriers, ⓘ à côté de l&apos;agenda, activer « Calendrier public », puis partager le lien.
                Toute personne ayant ce lien peut lire l&apos;agenda.
              </dd>
            </div>
            <div>
              <dt className="font-semibold">Google Agenda</dt>
              <dd>Sur ordinateur : paramètres de l&apos;agenda, « Adresse secrète au format iCal ».</dd>
            </div>
          </dl>
        </details>
      </form>

      <PhoneFeed />
    </div>
  );
}

/** L'inverse : voir les sessions de travail dans le calendrier du téléphone, avec rappels. */
function PhoneFeed() {
  const { state, setFeed, feedError } = useStore();
  const [copied, setCopied] = useState(false);
  const link = state.feed ? `${window.location.origin}/api/calendar/${state.feed.id}.ics` : "";

  return (
    <section className="border-t border-sable pt-6">
      <h2 className="font-semibold">Rappels dans le calendrier du téléphone</h2>
      <p className="mt-1 mb-3 text-doux">Affiche tes tâches planifiées et échéances dans l&apos;app Calendrier, avec des rappels.</p>
      {!state.feed ? (
        <button type="button" className="btn btn-soft" onClick={() => setFeed(true)}>
          Activer
        </button>
      ) : (
        <div className="flex flex-wrap gap-2">
          <a href={link.replace(/^https?:/, "webcal:")} className="btn btn-primary">
            S&apos;abonner sur cet appareil
          </a>
          <button
            type="button"
            className="btn btn-soft"
            onClick={() =>
              navigator.clipboard?.writeText(link).then(() => setCopied(true), () => setCopied(false))
            }
          >
            {copied ? "Lien copié" : "Copier le lien"}
          </button>
          <button type="button" className="btn btn-link" onClick={() => setFeed(false)}>
            Désactiver
          </button>
        </div>
      )}
      {feedError && (
        <p role="alert" className="mt-2 text-action">
          Mise à jour impossible : {feedError}
        </p>
      )}
    </section>
  );
}
