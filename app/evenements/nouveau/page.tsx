"use client";

import { useRouter } from "next/navigation";
import EventForm from "@/components/EventForm";
import PageHeader from "@/components/PageHeader";
import { useStore } from "@/lib/store";

export default function NewEventPage() {
  const router = useRouter();
  const { addEvent } = useStore();

  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title="Nouvel événement" back={{ href: "/semaine", label: "Semaine" }} />
      <p className="mb-5 text-ardoise">Un cours ou un moment occupé : aucun travail ne sera placé dessus.</p>
      <EventForm
        submitLabel="Ajouter l'événement"
        onSubmit={(event) => {
          addEvent(event);
          router.replace("/semaine");
        }}
      />
    </div>
  );
}
