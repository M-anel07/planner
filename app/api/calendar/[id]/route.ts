/**
 * Flux d'abonnement calendrier.
 *   GET    /api/calendar/<id>.ics            → le planning au format iCalendar (lu par le téléphone)
 *   PUT    /api/calendar/<id>   + secret      → mise à jour par le site (à chaque changement)
 *   DELETE /api/calendar/<id>   + secret      → désactivation
 *
 * L'id (public, dans l'URL d'abonnement) et le secret (privé, dans le navigateur) sont deux
 * valeurs aléatoires distinctes : connaître le lien d'abonnement ne permet pas de le modifier.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { buildIcs } from "@/lib/ics";
import {
  CALENDAR_ID_RE,
  deleteCalendar,
  getCalendar,
  hashSecret,
  saveCalendar,
  secretMatches,
} from "@/lib/calendar-store";
import { IsoDateTime } from "@/lib/types";
import { rateLimit } from "@/lib/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const SECRET_HEADER = "x-calendar-secret";

const PayloadSchema = z.object({
  name: z.string().trim().min(1).max(80).default("Mon Agenda"),
  events: z
    .array(
      z.object({
        uid: z.string().min(1).max(200),
        start: IsoDateTime,
        end: IsoDateTime,
        summary: z.string().max(300),
        description: z.string().max(2000).optional(),
        location: z.string().max(200).optional(),
        alarmMinutes: z.number().int().min(0).max(10_080).optional(),
      }),
    )
    .max(3000),
});

async function readId(ctx: Ctx): Promise<string | null> {
  const id = (await ctx.params).id.replace(/\.ics$/i, "");
  return CALENDAR_ID_RE.test(id) ? id : null;
}

export async function GET(_req: Request, ctx: Ctx) {
  const id = await readId(ctx);
  const cal = id ? await getCalendar(id) : null;
  if (!cal) return new NextResponse("Calendrier introuvable", { status: 404 });
  return new NextResponse(buildIcs(cal.events, { name: cal.name }), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="mon-agenda.ics"',
      "Cache-Control": "no-store",
    },
  });
}

export async function PUT(req: Request, ctx: Ctx) {
  const limited = await rateLimit(req, "feed-write", 300, 3600);
  if (limited) return limited;
  const id = await readId(ctx);
  const secret = req.headers.get(SECRET_HEADER) ?? "";
  if (!id || secret.length < 32) return NextResponse.json({ error: "Requête invalide." }, { status: 400 });

  let body: unknown;
  try {
    const text = await req.text();
    if (text.length > 900_000) return NextResponse.json({ error: "Planning trop volumineux." }, { status: 413 });
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "Corps JSON invalide." }, { status: 400 });
  }
  const parsed = PayloadSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Événements invalides." }, { status: 400 });

  const existing = await getCalendar(id);
  if (existing && !secretMatches(secret, existing.secret_hash)) {
    return NextResponse.json({ error: "Non autorisé." }, { status: 403 });
  }
  await saveCalendar(id, {
    secret_hash: existing?.secret_hash ?? hashSecret(secret),
    name: parsed.data.name,
    events: parsed.data.events,
    updated_at: new Date().toISOString(),
  });
  return NextResponse.json({ ok: true, events: parsed.data.events.length });
}

export async function DELETE(req: Request, ctx: Ctx) {
  const id = await readId(ctx);
  if (!id) return NextResponse.json({ error: "Requête invalide." }, { status: 400 });
  const existing = await getCalendar(id);
  if (!existing) return NextResponse.json({ ok: true });
  if (!secretMatches(req.headers.get(SECRET_HEADER) ?? "", existing.secret_hash)) {
    return NextResponse.json({ error: "Non autorisé." }, { status: 403 });
  }
  await deleteCalendar(id);
  return NextResponse.json({ ok: true });
}
