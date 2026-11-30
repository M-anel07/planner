"use client";

import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import ConfirmButton from "@/components/ConfirmButton";
import EventForm from "@/components/EventForm";
import PageHeader from "@/components/PageHeader";
import { useStore } from "@/lib/store";
import { longDayFmt } from "@/lib/ui";

export default function Page() {
  return (
    <Suspense>
      <EventPage />
    </Suspense>
  );
}

function EventPage() {
  const { id } = useParams<{ id: string }>();
  /** Date de l'occurrence touchée dans le planning. */
  const day = useSearchParams().get("le");
  const router = useRouter();
  const { state, editEvent, removeEvent } = useStore();
  const event = state.events.find((e) => e.id === id);
  const back = { href: "/semaine", label: "Semaine" };
  if (!event) return <PageHeader title="Événement introuvable" back={back} />;

  const leave = (action: () => void) => {
    router.replace("/semaine");
    action();
  };

  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title={event.title} back={back} />
      <EventForm
        key={JSON.stringify(event)}
        initial={event}
        submitLabel="Enregistrer"
        onSubmit={(next) => leave(() => editEvent(id, next))}
      />
      <div className="mt-6 flex flex-wrap gap-2 border-t border-sable pt-4">
        {event.weekly && day && (
          <ConfirmButton
            label="Supprimer ce jour seulement"
            question={`Supprimer « ${event.title} » le ${longDayFmt.format(new Date(`${day}T12:00:00`))} ?`}
            onConfirm={() => leave(() => editEvent(id, { skip: [...(event.skip ?? []), day] }))}
          />
        )}
        <ConfirmButton
          label={event.weekly ? "Supprimer toute la série" : "Supprimer"}
          question={`Supprimer « ${event.title} » ?`}
          onConfirm={() => leave(() => removeEvent(id))}
        />
      </div>
    </div>
  );
}
