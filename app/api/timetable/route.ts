/**
 * Lecture d'un agenda ICS (iCloud, Google, emploi du temps…). Ces serveurs refusent les appels
 * directs depuis le navigateur (CORS) : on télécharge ici et on renvoie le texte brut.
 *
 * Garde-fous : http(s) uniquement, adresses locales / privées refusées (y compris après
 * résolution DNS et redirection), 10 s max, 5 Mo max, nombre de demandes limité.
 */
import { NextResponse } from "next/server";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { rateLimit } from "@/lib/server/rate-limit";
import { z } from "zod";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 5 * 1024 * 1024;
const InputSchema = z.object({ url: z.string().trim().min(8).max(2000) });

export async function POST(req: Request) {
  const limited = await rateLimit(req, "calendar-read", 120, 3600);
  if (limited) return limited;

  const parsed = InputSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Lien manquant." }, { status: 400 });

  let url: URL;
  try {
    url = toHttpUrl(parsed.data.url);
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }

  try {
    let res: Response | null = null;
    for (let hop = 0; hop < 4; hop++) {
      assertPublicHost(url);
      // Un nom de domaine public peut pointer vers une adresse interne.
      const addresses = await lookup(url.hostname.replace(/^\[|\]$/g, ""), { all: true });
      for (const { address, family } of addresses) {
        assertPublicHost(new URL(family === 6 ? `http://[${address}]` : `http://${address}`));
      }
      res = await fetch(url, {
        redirect: "manual",
        signal: AbortSignal.timeout(10_000),
        headers: { Accept: "text/calendar, text/plain;q=0.9, */*;q=0.1", "User-Agent": "Mon-Agenda/1.0" },
        cache: "no-store",
      });
      const location = res.headers.get("location");
      if (res.status >= 300 && res.status < 400 && location) {
        url = new URL(location, url);
        continue;
      }
      break;
    }
    if (!res || !res.ok) {
      return NextResponse.json({ error: `Le serveur de l'agenda a répondu ${res?.status ?? "?"}.` }, { status: 502 });
    }
    const text = await readLimited(res);
    if (!text.includes("BEGIN:VCALENDAR")) {
      return NextResponse.json({ error: "Ce lien ne renvoie pas un calendrier .ics." }, { status: 422 });
    }
    return new NextResponse(text, { headers: { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "no-store" } });
  } catch (err) {
    const msg = (err as Error).name === "TimeoutError" ? "Délai dépassé." : (err as Error).message;
    return NextResponse.json({ error: `Téléchargement impossible : ${msg}` }, { status: 502 });
  }
}

function toHttpUrl(raw: string): URL {
  const fixed = raw.replace(/^webcals?:\/\//i, "https://");
  let url: URL;
  try {
    url = new URL(fixed);
  } catch {
    throw new Error("Lien invalide.");
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Seuls les liens http(s) / webcal sont acceptés.");
  return url;
}

/** Refuse les hôtes locaux / réseau privé (protection SSRF basique, sans résolution DNS). */
function assertPublicHost(url: URL) {
  if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Redirection refusée.");
  const host = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    throw new Error("Adresse locale refusée.");
  }
  const v = isIP(host);
  if (v === 4) {
    const [a, b] = host.split(".").map(Number);
    if (a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127)) {
      throw new Error("Adresse privée refusée.");
    }
  } else if (v === 6) {
    if (host === "::1" || host === "::" || host.startsWith("fc") || host.startsWith("fd") || host.startsWith("fe80") || host.startsWith("::ffff:")) {
      throw new Error("Adresse privée refusée.");
    }
  }
}

async function readLimited(res: Response): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) {
      await reader.cancel();
      throw new Error("fichier trop volumineux (> 5 Mo)");
    }
    chunks.push(value);
  }
  return new TextDecoder("utf-8").decode(Buffer.concat(chunks));
}
