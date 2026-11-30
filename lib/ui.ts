"use client";

import { useEffect, useState } from "react";
import { MANUAL_CALENDAR_ID } from "./events";
import type { CourseEvent } from "./types";

/** Horloge qui se rafraîchit toutes les `intervalMs`. */
export function useNow(intervalMs = 60_000): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

export function formatHours(h: number): string {
  const total = Math.round(h * 60);
  const hh = Math.floor(total / 60);
  const mm = total % 60;
  if (hh === 0) return `${mm} min`;
  return mm === 0 ? `${hh} h` : `${hh} h ${String(mm).padStart(2, "0")}`;
}

/** Page de l'agenda d'un événement, ouverte sur son nom. */
export const eventHref = (e: CourseEvent) => {
  if (e.calendarId !== MANUAL_CALENDAR_ID) return `/reglages/agendas/${e.calendarId}?nom=${encodeURIComponent(e.title)}`;
  const [id, day] = e.id.split("|");
  return `/evenements/${id}?le=${day}`;
};

export const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());

export function addDays(d: Date, n: number): Date {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
}

export const sameDay = (a: Date, b: Date) => a.toDateString() === b.toDateString();

export const timeFmt = new Intl.DateTimeFormat("fr-FR", { hour: "2-digit", minute: "2-digit" });
export const longDayFmt = new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long" });
export const monthFmt = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" });
export const shortDayFmt = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short" });

/** « Aujourd'hui à 18:00 », « Demain à 23:59 », « 12 déc. à 23:59 », « En retard ». */
export function formatDue(deadline: string | null, now: Date, monthOnly = false): { label: string; late: boolean } {
  if (!deadline) return { label: "Sans date", late: false };
  const d = new Date(deadline);
  if (d.getTime() < now.getTime()) return { label: "En retard", late: true };
  if (monthOnly) return { label: `Pour ${monthFmt.format(d)}`, late: false };
  const days = Math.round((startOfDay(d).getTime() - startOfDay(now).getTime()) / 86_400_000);
  const day = days === 0 ? "Aujourd'hui" : days === 1 ? "Demain" : shortDayFmt.format(d);
  return { label: `${day} à ${timeFmt.format(d)}`, late: false };
}

/** Valeur d'un <input type="datetime-local">. */
export function toDateInput(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
