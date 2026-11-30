/**
 * Synchronisation entre appareils. Les données arrivent déjà chiffrées (lib/sync/crypto.ts) :
 * le serveur les stocke sans pouvoir les lire. L'identifiant, dérivé du code secret, fait office
 * de clé d'accès.
 */
import { NextResponse } from "next/server";
import { z } from "zod";
import { kvCompareAndSet, kvDelete, kvGet } from "@/lib/server/kv";
import { rateLimit } from "@/lib/server/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };

const MAX_CHARS = 900_000; // sous la limite d'une requête Upstash (1 Mo)
/** Effacé après un an sans modification. */
const TTL_SECONDS = 365 * 24 * 3600;

const BodySchema = z.object({
  version: z.number().int().min(0),
  data: z.string().min(1).max(MAX_CHARS),
});

async function keyFor(ctx: Ctx): Promise<string | null> {
  const { id } = await ctx.params;
  return /^[0-9a-f]{64}$/.test(id) ? `agenda:sync:${id}` : null;
}

const invalid = () => NextResponse.json({ error: "Requête invalide." }, { status: 400 });

const unavailable = (err: unknown) => {
  console.error("[sync]", (err as Error).message);
  return NextResponse.json({ error: "Synchronisation indisponible sur le serveur." }, { status: 503 });
};

export async function GET(req: Request, ctx: Ctx) {
  const limited = await rateLimit(req, "sync-read", 600, 3600);
  if (limited) return limited;
  const key = await keyFor(ctx);
  if (!key) return invalid();
  try {
    const value = await kvGet(key);
    if (!value) return NextResponse.json({ error: "Aucune donnée pour ce code." }, { status: 404 });
    return new NextResponse(value, { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
  } catch (err) {
    return unavailable(err);
  }
}

export async function PUT(req: Request, ctx: Ctx) {
  const limited = await rateLimit(req, "sync-write", 300, 3600);
  if (limited) return limited;
  const key = await keyFor(ctx);
  const parsed = BodySchema.safeParse(await req.json().catch(() => null));
  if (!key) return invalid();
  if (!parsed.success) {
    return NextResponse.json({ error: "Données invalides ou trop volumineuses." }, { status: 400 });
  }
  const { version, data } = parsed.data;
  try {
    const value = JSON.stringify({ version: version + 1, data });
    if (!(await kvCompareAndSet(key, version, value, TTL_SECONDS))) {
      return NextResponse.json({ error: "Version dépassée." }, { status: 409 });
    }
    return NextResponse.json({ version: version + 1 });
  } catch (err) {
    return unavailable(err);
  }
}

export async function DELETE(req: Request, ctx: Ctx) {
  const limited = await rateLimit(req, "sync-write", 300, 3600);
  if (limited) return limited;
  const key = await keyFor(ctx);
  if (!key) return invalid();
  try {
    await kvDelete(key);
    return NextResponse.json({ ok: true });
  } catch (err) {
    return unavailable(err);
  }
}
