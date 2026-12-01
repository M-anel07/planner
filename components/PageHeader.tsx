import Link from "next/link";
import type { ReactNode } from "react";
import { ChevronLeft } from "lucide-react";

interface Props {
  title: string;
  subtitle?: ReactNode;
  /** Lien de retour (pages de détail). */
  back?: { href: string; label: string };
  action?: ReactNode;
}

export default function PageHeader({ title, subtitle, back, action }: Props) {
  return (
    <header className="mb-6">
      {back && (
        <Link href={back.href} className="-ml-1.5 mb-2 inline-flex min-h-11 items-center text-marine">
          <ChevronLeft className="h-5 w-5" aria-hidden />
          {back.label}
        </Link>
      )}
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-[28px] leading-tight font-bold break-words first-letter:uppercase">{title}</h1>
          {subtitle && <div className="mt-1 text-ardoise first-letter:uppercase">{subtitle}</div>}
        </div>
        {action}
      </div>
    </header>
  );
}
