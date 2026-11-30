/**
 * Limite de requêtes pour un site ouvert au public (fenêtre fixe).
 * Compteurs partagés dans Redis s'il est configuré, sinon en mémoire (par processus).
 */
import { NextResponse } from "next/server";
import { hasRedis, redis } from "./kv";

const memory = new Map<string, { count: number; until: number }>();

async function hit(key: string, windowSeconds: number): Promise<number> {
  if (hasRedis) {
    const count = await redis<number>(["INCR", key]);
    if (count === 1) await redis(["EXPIRE", key, windowSeconds]);
    return count;
  }
  const now = Date.now();
  if (memory.size > 10_000) for (const [k, v] of memory) if (v.until < now) memory.delete(k);
  const entry = memory.get(key);
  if (!entry || entry.until < now) {
    memory.set(key, { count: 1, until: now + windowSeconds * 1000 });
    return 1;
  }
  return ++entry.count;
}

/** Adresse du visiteur, fournie par l'hébergeur (Vercel remplace ces en-têtes). */
const clientIp = (req: Request) =>
  req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";

/** true si la limite est dépassée. En cas de panne du compteur, on laisse passer. */
export async function overLimit(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  try {
    return (await hit(`agenda:rate:${key}`, windowSeconds)) > limit;
  } catch (err) {
    console.warn("[rate-limit]", (err as Error).message);
    return false;
  }
}

/** Réponse 429 si ce visiteur dépasse la limite, sinon null. */
export async function rateLimit(req: Request, name: string, limit: number, windowSeconds: number) {
  if (!(await overLimit(`${name}:${clientIp(req)}`, limit, windowSeconds))) return null;
  return NextResponse.json({ error: "Trop de demandes. Réessaie un peu plus tard." }, { status: 429 });
}
