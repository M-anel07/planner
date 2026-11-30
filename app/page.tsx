"use client";

import Link from "next/link";
import DayList from "@/components/DayList";
import PageHeader from "@/components/PageHeader";
import { useStore } from "@/lib/store";
import { longDayFmt, useNow } from "@/lib/ui";

export default function TodayPage() {
  const { state } = useStore();
  const now = useNow();
  const atRisk = state.assignments.filter((a) => a.status !== "done" && !a.feasible);

  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title="Aujourd'hui"
        subtitle={longDayFmt.format(now)}
        action={
          <Link href="/taches/nouvelle" className="btn btn-primary lg:hidden">
            Ajouter
          </Link>
        }
      />

      {atRisk.length > 0 && (
        <Link href={atRisk.length === 1 ? `/taches/${atRisk[0].id}` : "/taches"} className="mb-5 block rounded-lg bg-peche px-4 py-3">
          <strong>
            {atRisk.length === 1 ? `« ${atRisk[0].title} » ne rentre pas` : `${atRisk.length} tâches ne rentrent pas`}
          </strong>{" "}
          avant l&apos;échéance.
        </Link>
      )}

      <DayList day={now} />

      {state.assignments.length === 0 && (
        <p className="mt-4 text-center text-doux">
          Ajoute une première tâche : elle sera placée dans ton temps libre. Tu peux aussi noter un événement.
        </p>
      )}
    </div>
  );
}
