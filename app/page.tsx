"use client";

import Link from "next/link";
import { useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import DatePicker from "@/components/DatePicker";
import DayList from "@/components/DayList";
import PageHeader from "@/components/PageHeader";
import { useStore } from "@/lib/store";
import { addDays, longDayFmt, startOfDay, useNow } from "@/lib/ui";

/** Titre selon l'écart avec aujourd'hui. */
const titleFor = (offset: number, day: Date) =>
  offset === 0 ? "Aujourd'hui" : offset === 1 ? "Demain" : offset === -1 ? "Hier" : day.toLocaleDateString("fr-FR", { weekday: "long" });

export default function TodayPage() {
  const { state } = useStore();
  const now = useNow();
  /** Jours d'écart avec aujourd'hui. */
  const [offset, setOffset] = useState(0);
  const day = addDays(now, offset);
  const atRisk = state.assignments.filter((a) => a.status !== "done" && !a.feasible);

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title={titleFor(offset, day)}
        subtitle={
          <DatePicker
            label={longDayFmt.format(day)}
            value={day}
            onSelect={(picked) =>
              setOffset(Math.round((startOfDay(picked).getTime() - startOfDay(now).getTime()) / 86_400_000))
            }
          />
        }
        action={
          <div className="flex gap-1">
            <button type="button" className="btn btn-soft !w-11 !px-0" onClick={() => setOffset(offset - 1)} aria-label="Jour précédent">
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button type="button" className="btn btn-soft !w-11 !px-0" onClick={() => setOffset(offset + 1)} aria-label="Jour suivant">
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>
        }
      />

      {offset !== 0 && (
        <button type="button" className="btn btn-link -mt-3 mb-3 -ml-2" onClick={() => setOffset(0)}>
          Revenir à aujourd&apos;hui
        </button>
      )}

      {offset === 0 && atRisk.length > 0 && (
        <Link href={atRisk.length === 1 ? `/taches/${atRisk[0].id}` : "/taches"} className="mb-5 block rounded-lg bg-menthe px-4 py-3">
          <strong>
            {atRisk.length === 1 ? `« ${atRisk[0].title} » ne rentre pas` : `${atRisk.length} tâches ne rentrent pas`}
          </strong>{" "}
          avant l&apos;échéance.
        </Link>
      )}

      <DayList day={day} />

      {state.assignments.length === 0 && (
        <p className="mt-4 text-center text-ardoise">
          Ajoute ta première tâche dans{" "}
          <Link href="/taches" className="underline">
            Tâches
          </Link>
          .
        </p>
      )}
    </div>
  );
}
