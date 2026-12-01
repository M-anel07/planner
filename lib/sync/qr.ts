/** QR code de synchronisation : lien à scanner, et lecture d'une photo prise dans l'app. */
import { parseCode } from "./crypto";

/** Le code est placé après « # » : cette partie de l'adresse n'est jamais envoyée au serveur. */
export const syncLink = (origin: string, code: string) => `${origin}/reglages/synchro#code=${code}`;

/** Lien du QR code (ou code seul) → code de synchronisation. */
export function codeFromQr(text: string): string | null {
  const hash = text.indexOf("#");
  return parseCode(hash === -1 ? text : (new URLSearchParams(text.slice(hash + 1)).get("code") ?? ""));
}

/** Lit un QR code dans une photo, sans l'envoyer nulle part. */
export async function readQrPhoto(file: File): Promise<string | null> {
  const { default: jsQR } = await import("jsqr");
  const image = await createImageBitmap(file);
  // Plusieurs tailles : une photo trop grande ou trop petite se lit mal.
  for (const max of [1000, 1600, 600]) {
    const scale = Math.min(1, max / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.width * scale);
    canvas.height = Math.round(image.height * scale);
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return null;
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const { data, width, height } = context.getImageData(0, 0, canvas.width, canvas.height);
    const found = jsQR(data, width, height);
    if (found) return found.data;
  }
  return null;
}
