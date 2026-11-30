import Link from "next/link";

const KINDS = [
  { href: "/taches/nouvelle", label: "Tâche à faire" },
  { href: "/evenements/nouveau", label: "Événement" },
];

/** « Ajouter » : une tâche (placée automatiquement) ou un événement (à heure fixe). */
export default function AddSwitch({ current }: { current: string }) {
  return (
    <nav className="mb-6 grid grid-cols-2 gap-1 rounded-lg bg-sable p-1" aria-label="Que veux-tu ajouter ?">
      {KINDS.map((k) => (
        <Link
          key={k.href}
          href={k.href}
          replace
          aria-current={current === k.href ? "page" : undefined}
          className={`flex min-h-11 items-center justify-center rounded-md text-[15px] font-semibold ${
            current === k.href ? "bg-white" : "text-doux"
          }`}
        >
          {k.label}
        </Link>
      ))}
    </nav>
  );
}
