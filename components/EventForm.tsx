"use client";

import { useState, type FormEvent } from "react";
import { dayString, type ManualEvent } from "@/lib/events";
import Choices from "./Choices";

export default function EventForm({
  initial,
  submitLabel,
  onSubmit,
}: {
  initial?: ManualEvent;
  submitLabel: string;
  onSubmit: (event: Omit<ManualEvent, "id">) => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [date, setDate] = useState(() => initial?.date ?? dayString(new Date()));
  const [start, setStart] = useState(initial?.start ?? "18:00");
  const [end, setEnd] = useState(initial?.end ?? "19:00");
  const [location, setLocation] = useState(initial?.location ?? "");
  const [weekly, setWeekly] = useState(initial?.weekly ?? false);
  const [until, setUntil] = useState(initial?.until ?? "");
  const [error, setError] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return setError("Donne un titre à l'événement.");
    if (!date || !start || !end) return setError("Indique le jour et les heures.");
    if (end <= start) return setError("L'heure de fin doit être après le début.");
    if (weekly && until && until < date) return setError("La fin de la répétition précède le premier jour.");
    setError(null);
    onSubmit({
      title: title.trim(),
      date,
      start,
      end,
      location: location.trim() || undefined,
      weekly,
      until: weekly && until ? until : undefined,
      skip: initial?.skip,
    });
  };

  return (
    <form onSubmit={submit} className="space-y-5" noValidate>
      <label className="block">
        <span className="label">Titre</span>
        <input className="field" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} autoComplete="off" />
      </label>
      <label className="block">
        <span className="label">{weekly ? "Premier jour" : "Jour"}</span>
        <input type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="label">Début</span>
          <input type="time" className="field" value={start} onChange={(e) => setStart(e.target.value)} />
        </label>
        <label className="block">
          <span className="label">Fin</span>
          <input type="time" className="field" value={end} onChange={(e) => setEnd(e.target.value)} />
        </label>
      </div>
      <Choices
        legend="Répétition"
        value={weekly}
        onChange={setWeekly}
        options={[
          { value: false, label: "Une seule fois" },
          { value: true, label: "Chaque semaine" },
        ]}
      />
      {weekly && (
        <label className="block">
          <span className="label">
            Jusqu&apos;au <span className="font-normal text-doux">(facultatif)</span>
          </span>
          <input type="date" className="field" value={until} onChange={(e) => setUntil(e.target.value)} />
        </label>
      )}
      <label className="block">
        <span className="label">
          Lieu <span className="font-normal text-doux">(facultatif)</span>
        </span>
        <input className="field" value={location} onChange={(e) => setLocation(e.target.value)} maxLength={200} />
      </label>
      {error && (
        <p role="alert" className="rounded-lg bg-peche px-4 py-3">
          {error}
        </p>
      )}
      <button type="submit" className="btn btn-primary w-full">
        {submitLabel}
      </button>
    </form>
  );
}
