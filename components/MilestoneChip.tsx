import Link from "next/link";
import { Flag } from "lucide-react";
import type { Milestone } from "@/lib/milestones";

/** Jour de rendu, oral ou évaluation : en orange, pour les repérer d'un coup d'œil. */
export default function MilestoneChip({ milestone: m, compact = false }: { milestone: Milestone; compact?: boolean }) {
  const text = `${compact && m.kind === "rendu" ? "Rendu" : m.label}${m.time ? ` à ${m.time}` : ""} : ${m.title}`;
  return compact ? (
    <Link
      href={`/taches/${m.id}`}
      title={text}
      className="block truncate rounded-md border-l-4 border-rappel bg-rappel-fond px-1.5 py-1 text-xs font-semibold hover:brightness-95"
    >
      {text}
    </Link>
  ) : (
    <Link
      href={`/taches/${m.id}`}
      className="flex min-h-12 items-center gap-3 rounded-lg border-2 border-rappel bg-rappel-fond px-3 py-2 font-semibold break-words hover:brightness-95"
    >
      <Flag className="h-5 w-5 shrink-0" aria-hidden />
      <span className="min-w-0">{text}</span>
    </Link>
  );
}
