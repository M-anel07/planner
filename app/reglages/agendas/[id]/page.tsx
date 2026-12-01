"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { ChevronLeft } from "lucide-react";
import ConfirmButton from "@/components/ConfirmButton";
import { shortName, subjectsOf } from "@/lib/calendars";
import { useStore } from "@/lib/store";

const FORMATS = [
  { value: 0, label: "Nom complet" },
  { value: 1, label: "Première partie seulement" },
  { value: 2, label: "Deux premières parties" },
];

export default function Page() {
  return (
    <Suspense>
      <CalendarPage />
    </Suspense>
  );
}

function CalendarPage() {
  const { id } = useParams<{ id: string }>();
  /** Événement touché dans le planning : son champ est mis en avant. */
  const wanted = useSearchParams().get("nom");
  const router = useRouter();
  const { state, editCalendar, removeCalendar } = useStore();
  const calendar = state.calendars.find((c) => c.id === id);

  const back = (
    <Link href="/reglages/agendas" className="-ml-1.5 inline-flex min-h-11 items-center text-marine">
      <ChevronLeft className="h-5 w-5" aria-hidden />
      Agendas
    </Link>
  );
  if (!calendar) {
    return (
      <>
        {back}
        <p>Agenda introuvable.</p>
      </>
    );
  }

  const names = calendar.names ?? {};
  const subjects = subjectsOf(calendar);
  // La matière demandée est placée en premier.
  const isWanted = (key: string) => wanted !== null && (names[key] ?? key) === wanted;
  subjects.sort((a, b) => Number(isWanted(b.key)) - Number(isWanted(a.key)));
  // Exemple parlant : le nom le plus découpé de l'agenda.
  const example = calendar.events.reduce((best, e) => (e.title.length > best.length ? e.title : best), "");

  const rename = (key: string, value: string) => {
    const next = { ...names };
    if (value && value !== key) next[key] = value;
    else delete next[key];
    editCalendar(id, { names: next });
  };

  return (
    <div className="space-y-8">
      <div>
        {back}
        <label className="mt-2 block">
          <span className="label">Nom de l&apos;agenda</span>
          <input
            key={calendar.label}
            className="field"
            defaultValue={calendar.label}
            maxLength={60}
            onBlur={(e) => e.target.value.trim() && editCalendar(id, { label: e.target.value.trim() })}
          />
        </label>
      </div>

      <section>
        <label className="block">
          <span className="label">Longueur des noms</span>
          <select
            className="field"
            value={calendar.keepParts ?? 0}
            onChange={(e) => editCalendar(id, { keepParts: Number(e.target.value) || undefined })}
          >
            {FORMATS.map((f) => (
              <option key={f.value} value={f.value}>
                {f.label}
              </option>
            ))}
          </select>
        </label>
        <p className="mt-2 text-sm text-ardoise">Les parties sont celles séparées par un tiret entouré d&apos;espaces.</p>
        {example && (
          <p className="mt-2 rounded-lg bg-givre px-4 py-3 break-words" aria-live="polite">
            <span className="block text-sm text-ardoise">Exemple</span>
            {shortName(example, calendar.keepParts)}
          </p>
        )}
      </section>

      {subjects.length > 0 && (
        <section>
          <h2 className="font-semibold">Renommer</h2>
          <p className="mt-1 mb-4 text-sm text-ardoise">
            Le nouveau nom s&apos;applique à tous les événements concernés, y compris les prochains. Vide le champ pour
            revenir au nom d&apos;origine.
          </p>
          <ul className="space-y-4">
            {subjects.map(({ key, count }) => (
              <li key={key}>
                <label className="block">
                  <span className="mb-1.5 block text-sm break-words">
                    {key} <span className="text-ardoise">({count} fois)</span>
                  </span>
                  <input
                    key={names[key]}
                    className={`field ${isWanted(key) ? "ring-2 ring-marine" : ""}`}
                    defaultValue={names[key] ?? ""}
                    placeholder="Nouveau nom"
                    maxLength={120}
                    onBlur={(e) => e.target.value.trim() !== (names[key] ?? "") && rename(key, e.target.value.trim())}
                    onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                  />
                </label>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="border-t border-brume pt-6">
        <p className="mb-3 text-ardoise">
          Retirer l&apos;agenda enlève ses événements de cette application. L&apos;agenda d&apos;origine n&apos;est pas modifié.
        </p>
        <ConfirmButton
          label="Retirer cet agenda"
          question={`Retirer « ${calendar.label} » ?`}
          onConfirm={() => {
            router.replace("/reglages/agendas");
            removeCalendar(id);
          }}
        />
      </section>
    </div>
  );
}
