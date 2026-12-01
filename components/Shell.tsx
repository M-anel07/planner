"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { CalendarDays, ListChecks, Settings, Sun } from "lucide-react";
import { useStore } from "@/lib/store";

const PAGES = [
  { href: "/", label: "Aujourd'hui", icon: Sun },
  { href: "/semaine", label: "Semaine", icon: CalendarDays },
  { href: "/taches", label: "Tâches", icon: ListChecks },
  { href: "/reglages", label: "Réglages", icon: Settings },
];

/** Navigation : barre latérale sur ordinateur, onglets en bas sur téléphone. */
export default function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { loaded } = useStore();
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));

  return (
    <div className="lg:flex lg:min-h-dvh">
      <a href="#contenu" className="btn btn-primary sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50">
        Aller au contenu
      </a>
      <aside className="hidden w-60 shrink-0 bg-marine text-white lg:block">
        <div className="sticky top-0 flex flex-col gap-1 p-4">
          <p className="px-3 pt-2 pb-5 text-lg font-bold">Mon Agenda</p>
          <nav className="flex flex-col gap-1" aria-label="Pages">
            {PAGES.map(({ href, label }) => (
              <Link
                key={href}
                href={href}
                aria-current={active(href) ? "page" : undefined}
                className={`rounded-lg px-3 py-2.5 font-medium ${active(href) ? "bg-turquoise text-nuit" : "hover:bg-ardoise"}`}
              >
                {label}
              </Link>
            ))}
          </nav>
          <Link href="/reglages/mentions" className="mt-8 px-3 py-2 text-sm text-white/70 hover:text-white">
            Mentions légales
          </Link>
        </div>
      </aside>

      <main id="contenu" tabIndex={-1} className="min-w-0 flex-1 px-5 pt-[calc(env(safe-area-inset-top)+1.5rem)] pb-[calc(env(safe-area-inset-bottom)+6.5rem)] lg:px-10 lg:py-10">
        {/* Tout dépend des données de l'appareil : rien à afficher avant leur lecture. */}
        {loaded ? children : null}
      </main>

      <nav
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-4 border-t border-brume bg-white pb-[env(safe-area-inset-bottom)] lg:hidden"
        aria-label="Pages"
      >
        {PAGES.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            aria-current={active(href) ? "page" : undefined}
            className={`flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-medium ${
              active(href) ? "text-marine" : "text-ardoise"
            }`}
          >
            <Icon className="h-6 w-6" strokeWidth={active(href) ? 2.4 : 1.7} aria-hidden />
            {label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
