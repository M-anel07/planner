/**
 * Code de synchronisation et chiffrement de bout en bout.
 * Le serveur ne reçoit qu'un identifiant dérivé du code et des données chiffrées :
 * sans le code, il ne peut pas les lire.
 */

/** 32 caractères sans ambiguïté (pas de I, L, O, U). */
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const LENGTH = 20; // 100 bits

export const formatCode = (code: string) => code.match(/.{1,4}/g)!.join("-");

export function generateCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(LENGTH));
  return formatCode(Array.from(bytes, (b) => ALPHABET[b % 32]).join(""));
}

/** Saisie libre → code normalisé, ou null s'il est invalide. */
export function parseCode(input: string): string | null {
  const clean = input.toUpperCase().replace(/[^0-9A-Z]/g, "").replace(/O/g, "0").replace(/[IL]/g, "1");
  if (clean.length !== LENGTH || [...clean].some((c) => !ALPHABET.includes(c))) return null;
  return formatCode(clean);
}

const digest = (text: string) => crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));

export interface SyncKeys {
  id: string;
  key: CryptoKey;
}

export async function deriveKeys(code: string): Promise<SyncKeys> {
  const id = Array.from(new Uint8Array(await digest(`agenda-id:${code}`)), (b) => b.toString(16).padStart(2, "0")).join("");
  const key = await crypto.subtle.importKey("raw", await digest(`agenda-key:${code}`), "AES-GCM", false, [
    "encrypt",
    "decrypt",
  ]);
  return { id, key };
}

function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

const fromBase64 = (text: string) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

export async function encrypt(key: CryptoKey, text: string): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(text));
  const out = new Uint8Array(iv.length + data.byteLength);
  out.set(iv);
  out.set(new Uint8Array(data), iv.length);
  return toBase64(out);
}

export async function decrypt(key: CryptoKey, payload: string): Promise<string> {
  const bytes = fromBase64(payload);
  const data = await crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.slice(0, 12) }, key, bytes.slice(12));
  return new TextDecoder().decode(data);
}
