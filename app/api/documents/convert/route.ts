/**
 * POST /api/documents/convert  (multipart/form-data, champ "file")
 * Extrait le texte d'un PDF (un sujet, une consigne). Le PDF n'est pas conservé.
 */
import { NextResponse } from "next/server";
import { pdfToMarkdown } from "@/lib/pdf-to-markdown";
import { DESCRIPTION_MAX } from "@/lib/types";
import { rateLimit } from "@/lib/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Sous la limite d'envoi des hébergeurs serverless (4,5 Mo). */
const MAX_BYTES = 4 * 1024 * 1024;

export async function POST(req: Request) {
  const limited = await rateLimit(req, "pdf", 20, 3600);
  if (limited) return limited;

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return NextResponse.json({ error: "Envoie le fichier en multipart/form-data." }, { status: 400 });
  }
  const file = form.get("file");
  if (!(file instanceof Blob)) return NextResponse.json({ error: "Fichier manquant." }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: "PDF trop lourd (4 Mo max)." }, { status: 413 });

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (String.fromCharCode(...bytes.slice(0, 5)) !== "%PDF-") {
    return NextResponse.json({ error: "Ce fichier n'est pas un PDF." }, { status: 415 });
  }

  try {
    const { markdown, pages } = await pdfToMarkdown(bytes);
    if (markdown.replace(/\s/g, "").length < 20) {
      return NextResponse.json(
        { error: "Aucun texte trouvé : le PDF est sans doute scanné (image). Copie-colle le texte à la place." },
        { status: 422 },
      );
    }
    return NextResponse.json({ markdown: markdown.slice(0, DESCRIPTION_MAX), pages });
  } catch (err) {
    console.warn("[documents/convert]", (err as Error).message);
    return NextResponse.json({ error: "PDF illisible (protégé ou corrompu ?)." }, { status: 422 });
  }
}
