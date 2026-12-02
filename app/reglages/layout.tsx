"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { Info } from "lucide-react";
import PageHeader from "@/components/PageHeader";

const TABS = [
  { href: "/reglages", label: "Horaires" },
  { href: "/reglages/agendas", label: "Agendas" },
  { href: "/reglages/synchro", label: "Synchro" },
  { href: "/reglages/mentions", label: "Légal" },
];

export default function SettingsLayout({ children }: { children: ReactNode }) {
  const path = usePathname();
  // La page d'un agenda reste dans la rubrique « Agendas ».
  const isOn = (href: string) => path === href || (href !== "/reglages" && path.startsWith(`${href}/`));
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader
        title="Réglages"
        action={
          <Link href="/apropos" className="btn btn-soft !w-11 !px-0 lg:hidden" aria-label="À propos de l'application" title="À propos">
            <Info className="h-5 w-5" />
          </Link>
        }
      />
      <nav className="mb-6 grid grid-cols-4 border-b border-brume" aria-label="Rubriques">
        {TABS.map((t) => (
          <Link
            key={t.href}
            href={t.href}
            aria-current={isOn(t.href) ? "page" : undefined}
            className={`-mb-px flex min-h-11 items-center justify-center border-b-2 text-[15px] font-semibold ${
              isOn(t.href) ? "border-marine text-marine" : "border-transparent text-ardoise"
            }`}
          >
            {t.label}
          </Link>
        ))}
      </nav>
      {children}
    </div>
  );
}
