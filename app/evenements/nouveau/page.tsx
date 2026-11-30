"use client";

import { useRouter } from "next/navigation";
import AddSwitch from "@/components/AddSwitch";
import EventForm from "@/components/EventForm";
import PageHeader from "@/components/PageHeader";
import { useStore } from "@/lib/store";

export default function NewEventPage() {
  const router = useRouter();
  const { addEvent } = useStore();

  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title="Ajouter" back={{ href: "/", label: "Aujourd'hui" }} />
      <AddSwitch current="/evenements/nouveau" />
      <p className="mb-5 text-doux">Un moment à heure fixe : aucune tâche ne sera placée dessus.</p>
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
