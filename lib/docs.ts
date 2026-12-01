/** Documents rattachés aux tâches : des liens (Google Drive ou autres). */
import type { Assignment, TaskDocLink } from "./types";

/** Lien saisi → adresse web sûre, ou null (les adresses « javascript: » et autres sont refusées). */
export function safeUrl(input: string): string | null {
  const text = input.trim();
  if (!text) return null;
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
    return (url.protocol === "https:" || url.protocol === "http:") && url.hostname.includes(".") ? url.href : null;
  } catch {
    return null;
  }
}

/** Nom proposé quand un lien est ajouté sans nom. */
export function linkName(url: string): string {
  const { hostname, pathname } = new URL(url);
  if (hostname === "drive.google.com") return pathname.includes("/folders/") ? "Dossier Drive" : "Fichier Drive";
  if (hostname === "docs.google.com") {
    if (pathname.startsWith("/document")) return "Document Google";
    if (pathname.startsWith("/presentation")) return "Présentation Google";
    if (pathname.startsWith("/spreadsheets")) return "Feuille de calcul Google";
  }
  return hostname.replace(/^www\./, "");
}

/**
 * Documents utiles pendant une session : ceux des étapes travaillées, puis ceux de la tâche
 * entière (sans étape, ou dont l'étape n'existe plus).
 */
export function docsFor(a: Pick<Assignment, "files">, stepIds: string[], allStepIds: string[]): TaskDocLink[] {
  const files = a.files ?? [];
  const known = new Set(allStepIds);
  const current = new Set(stepIds);
  return [
    ...files.filter((f) => f.step && current.has(f.step)),
    ...files.filter((f) => !f.step || !known.has(f.step)),
  ];
}

/** Rangement dans Drive : Mon Agenda / Matière / Devoir. */
export const folderPath = (a: Pick<Assignment, "title" | "course">) => [
  "Mon Agenda",
  a.course?.trim() || "Sans matière",
  a.title.trim(),
];
