/**
 * Petit stockage clé → texte côté serveur.
 *  - Redis Upstash (API REST) si les variables sont définies : obligatoire sur un hébergement
 *    serverless comme Vercel ;
 *  - sinon des fichiers dans `.data/kv/` (développement local, serveur Node classique).
 */
import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";

const REDIS_URL = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
const REDIS_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
export const hasRedis = Boolean(REDIS_URL && REDIS_TOKEN);

export async function redis<T>(command: (string | number)[]): Promise<T> {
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

const fileFor = (key: string) =>
  path.join(process.cwd(), ".data", "kv", `${createHash("sha256").update(key).digest("hex")}.json`);

export async function kvGet(key: string): Promise<string | null> {
  if (hasRedis) return redis<string | null>(["GET", key]);
  try {
    return await fs.readFile(fileFor(key), "utf8");
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw err;
  }
}

export async function kvSet(key: string, value: string, ttlSeconds: number): Promise<void> {
  if (hasRedis) {
    await redis(["SET", key, value, "EX", ttlSeconds]);
    return;
  }
  const file = fileFor(key);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, value, "utf8");
}

export async function kvDelete(key: string): Promise<void> {
  if (hasRedis) {
    await redis(["DEL", key]);
    return;
  }
  await fs.rm(fileFor(key), { force: true });
}

/** Valeurs versionnées `{"version":n,…}` : écrit seulement si la version n'a pas bougé. */
const CAS_SCRIPT = `
local cur = redis.call('GET', KEYS[1])
local v = 0
if cur then v = cjson.decode(cur).version end
if v ~= tonumber(ARGV[1]) then return 0 end
redis.call('SET', KEYS[1], ARGV[2], 'EX', ARGV[3])
return 1`;

let queue: Promise<unknown> = Promise.resolve();

export async function kvCompareAndSet(
  key: string,
  expectedVersion: number,
  value: string,
  ttlSeconds: number,
): Promise<boolean> {
  if (hasRedis) {
    return (await redis<number>(["EVAL", CAS_SCRIPT, 1, key, expectedVersion, value, ttlSeconds])) === 1;
  }
  // Un seul processus en local : les écritures sont mises à la file.
  const run = queue.then(async () => {
    const current = await kvGet(key);
    const version = current ? (JSON.parse(current) as { version: number }).version : 0;
    if (version !== expectedVersion) return false;
    await kvSet(key, value, ttlSeconds);
    return true;
  });
  queue = run.catch(() => undefined);
  return run;
}
