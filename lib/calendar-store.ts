/**
 * Stockage serveur des flux d'abonnement calendrier (serveur uniquement).
 *
 * Le navigateur garde les données (localStorage) ; il pousse ici une copie du planning déjà
 * converti en événements, pour que le calendrier du téléphone puisse s'y abonner sans ouvrir le site.
 *
 *  - Si UPSTASH_REDIS_REST_URL / _TOKEN (ou KV_REST_API_URL / _TOKEN sur Vercel) sont définis :
 *    Redis via l'API REST (aucune dépendance) — indispensable sur un hébergement serverless.
 *  - Sinon : fichiers JSON dans `.data/calendars/` (dev local, serveur Node classique).
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import type { IcsEvent } from "./ics";

export interface StoredCalendar {
  secret_hash: string;
  name: string;
  events: IcsEvent[];
  updated_at: string;
}

const KEY_PREFIX = "mmi-planner:calendar:";
/** Un flux non mis à jour depuis 180 jours expire (Redis). */
const TTL_SECONDS = 180 * 24 * 3600;

const REDIS_URL = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
const REDIS_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
const DATA_DIR = path.join(process.cwd(), ".data", "calendars");

export const CALENDAR_ID_RE = /^[A-Za-z0-9_-]{16,64}$/;

export function hashSecret(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}

export function secretMatches(secret: string, expectedHash: string): boolean {
  const a = Buffer.from(hashSecret(secret), "hex");
  const b = Buffer.from(expectedHash, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

async function redis<T>(command: (string | number)[]): Promise<T> {
  const res = await fetch(REDIS_URL!, {
    method: "POST",
    headers: { Authorization: `Bearer ${REDIS_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(command),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Redis ${res.status}`);
  const body = (await res.json()) as { result: T; error?: string };
  if (body.error) throw new Error(body.error);
  return body.result;
}

export async function getCalendar(id: string): Promise<StoredCalendar | null> {
  if (!CALENDAR_ID_RE.test(id)) return null;
  if (REDIS_URL && REDIS_TOKEN) {
    const raw = await redis<string | null>(["GET", KEY_PREFIX + id]);
    return raw ? (JSON.parse(raw) as StoredCalendar) : null;
  }
  try {
    return JSON.parse(await fs.readFile(path.join(DATA_DIR, `${id}.json`), "utf8")) as StoredCalendar;
  } catch {
    return null;
  }
}

export async function saveCalendar(id: string, value: StoredCalendar): Promise<void> {
  if (!CALENDAR_ID_RE.test(id)) throw new Error("id invalide");
  if (REDIS_URL && REDIS_TOKEN) {
    await redis(["SET", KEY_PREFIX + id, JSON.stringify(value), "EX", TTL_SECONDS]);
    return;
  }
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(path.join(DATA_DIR, `${id}.json`), JSON.stringify(value), "utf8");
}

export async function deleteCalendar(id: string): Promise<void> {
  if (!CALENDAR_ID_RE.test(id)) return;
  if (REDIS_URL && REDIS_TOKEN) {
    await redis(["DEL", KEY_PREFIX + id]);
    return;
  }
  await fs.rm(path.join(DATA_DIR, `${id}.json`), { force: true });
}
