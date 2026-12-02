/** Note en vrac → champs d'une tâche. Validation et nettoyage de la réponse de l'IA. */
import { z } from "zod";
import { safeUrl } from "./docs";
import { DESCRIPTION_MAX } from "./types";

export const ParsedNoteSchema = z.object({
  title: z.string().trim().max(200).catch(""),
  kind: z.enum(["devoir", "evaluation", "oral"]).catch("devoir"),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().catch(null),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullable().catch(null),
  course: z.string().trim().max(100).nullable().catch(null),
  description: z.string().trim().max(DESCRIPTION_MAX).nullable().catch(null),
  link: z.string().nullable().catch(null),
});
export type ParsedNote = z.infer<typeof ParsedNoteSchema>;

const bare = (url: string) => url.toLowerCase().replace(/^https?:\/\//, "").replace(/\/+$/, "");

/**
 * Garde-fous contre les inventions du modèle : une date passée ou impossible est ignorée,
 * un lien n'est gardé que s'il figure dans la note.
 * @param today jour courant de l'utilisateur, « AAAA-MM-JJ »
 */
export function cleanParsed(parsed: ParsedNote, text: string, today: string): ParsedNote {
  const real = parsed.date && new Date(`${parsed.date}T12:00:00Z`).toISOString().startsWith(parsed.date);
  const date = real && parsed.date! >= today ? parsed.date : null;
  const link = parsed.link ? safeUrl(parsed.link) : null;
  return {
    ...parsed,
    date,
    time: date ? parsed.time : null,
    link: link && text.toLowerCase().includes(bare(link)) ? link : null,
    course: parsed.course?.trim() || null,
    description: parsed.description?.trim() || null,
  };
}
