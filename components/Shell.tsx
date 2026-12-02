"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { CalendarDays, FolderOpen, Info, ListChecks, PanelLeftClose, PanelLeftOpen, Scale, Settings, Sun } from "lucide-react";
import { useStore } from "@/lib/store";

const PAGES = [
  { href: "/", label: "Planning", icon: Sun },
  { href: "/semaine", label: "Semaine", icon: CalendarDays },
  { href: "/taches", label: "Tâches", icon: ListChecks },
  { href: "/dossiers", label: "Dossiers", icon: FolderOpen },
];
const ABOUT = { href: "/apropos", label: "À propos", icon: Info };
const SETTINGS = { href: "/reglages", label: "Réglages", icon: Settings };
const LEGAL = { href: "/reglages/mentions", label: "Mentions légales", icon: Scale };
const COLLAPSED_KEY = "agenda:sidebar-collapsed";

/** Navigation : bandeau latéral rabattable sur ordinateur, onglets en bas sur téléphone. */
export default function Shell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const { loaded } = useStore();
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => setCollapsed(localStorage.getItem(COLLAPSED_KEY) === "1"), []);
  const toggle = () => {
    localStorage.setItem(COLLAPSED_KEY, collapsed ? "0" : "1");
    setCollapsed(!collapsed);
  };

  const legal = path === LEGAL.href;
  const active = (href: string) =>
    href === "/" ? path === "/" : href === SETTINGS.href ? path.startsWith(href) && !legal : path.startsWith(href);

  const sideLink = ({ href, label, icon: Icon }: (typeof PAGES)[number], small = false) => (
    <Link
      key={href}
      href={href}
      aria-current={active(href) ? "page" : undefined}
      aria-label={label}
      title={collapsed ? label : undefined}
      className={`flex min-h-11 items-center gap-3 rounded-lg px-3 ${collapsed ? "justify-center" : ""} ${
        small ? "text-sm" : "font-medium"
      } ${active(href) ? "bg-turquoise text-nuit" : small ? "text-white/70 hover:bg-ardoise hover:text-white" : "hover:bg-ardoise"}`}
    >
      <Icon className={small ? "h-4 w-4 shrink-0" : "h-5 w-5 shrink-0"} aria-hidden />
      {!collapsed && label}
    </Link>
  );

  return (
    <div className="lg:flex lg:min-h-dvh">
      <a href="#contenu" className="btn btn-primary sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50">
        Aller au contenu
      </a>
      <aside className={`hidden shrink-0 bg-marine text-white lg:block ${collapsed ? "w-[4.5rem]" : "w-60"}`}>
        <div className="sticky top-0 flex h-dvh flex-col gap-1 overflow-y-auto p-3">
          <div className={`flex items-center pb-4 ${collapsed ? "justify-center" : "justify-between pl-3"}`}>
            {!collapsed && <p className="text-lg font-bold">Mon Agenda</p>}
            <button
              type="button"
              onClick={toggle}
              aria-expanded={!collapsed}
              aria-label={collapsed ? "Déplier le menu" : "Rabattre le menu"}
              title={collapsed ? "Déplier le menu" : "Rabattre le menu"}
              className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg hover:bg-ardoise"
            >
              {collapsed ? <PanelLeftOpen className="h-5 w-5" /> : <PanelLeftClose className="h-5 w-5" />}
            </button>
          </div>
          <nav className="flex flex-col gap-1" aria-label="Pages">
            {PAGES.map((p) => sideLink(p))}
          </nav>
          <nav className="mt-auto flex flex-col gap-1 border-t border-white/20 pt-3" aria-label="Réglages et informations">
            {sideLink(ABOUT)}
            {sideLink(SETTINGS)}
            {sideLink(LEGAL, true)}
          </nav>
        </div>
      </aside>

      <main
        id="contenu"
        tabIndex={-1}
        className="min-w-0 flex-1 px-5 pt-[calc(env(safe-area-inset-top)+1.5rem)] pb-[calc(env(safe-area-inset-bottom)+6.5rem)] lg:px-10 lg:py-10"
      >
        {/* Tout dépend des données de l'appareil : rien à afficher avant leur lecture. */}
        {loaded ? children : null}
      </main>

      <nav
        className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 border-t border-brume bg-white pb-[env(safe-area-inset-bottom)] lg:hidden"
        aria-label="Pages"
      >
        {[...PAGES, SETTINGS].map(({ href, label, icon: Icon }) => {
          const on = active(href) || (href === SETTINGS.href && legal);
          return (
            <Link
              key={href}
              href={href}
              aria-current={on ? "page" : undefined}
              className={`flex min-h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium ${
                on ? "text-marine" : "text-ardoise"
              }`}
            >
              <span className={`rounded-full px-3 py-0.5 ${on ? "bg-menthe" : ""}`}>
                <Icon className={`h-6 w-6 ${on ? "[stroke-width:2]" : ""}`} aria-hidden />
              </span>
              {label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
