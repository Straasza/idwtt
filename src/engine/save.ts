import type { SaveDataV1 } from "./types.ts";

export const DEFAULT_STORAGE_KEY = "idwtt_save_v1";

/** UTF-8 safe Base64 encode (works identically in Browser & Deno). */
export function encodeSaveBase64(data: SaveDataV1): string {
  const json = JSON.stringify(data);
  const bytes = new TextEncoder().encode(json);
  let binary = "";
  for (const byte of bytes) {
    binary += String.fromCharCode(byte);
  }
  return btoa(binary);
}

/** UTF-8 safe Base64 decode with schema validation. */
export function decodeSaveBase64(encoded: string): SaveDataV1 {
  const trimmed = encoded.trim();
  const binary = atob(trimmed);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const json = new TextDecoder().decode(bytes);
  const parsed = JSON.parse(json) as Partial<SaveDataV1>;
  if (!parsed || parsed.schemaVersion !== 1 || !parsed.player || !parsed.time) {
    throw new Error("Invalid or unsupported save format");
  }
  return parsed as SaveDataV1;
}

export function saveToLocalStorage(data: SaveDataV1, key = DEFAULT_STORAGE_KEY): boolean {
  try {
    if (typeof localStorage === "undefined") return false;
    localStorage.setItem(key, encodeSaveBase64(data));
    return true;
  } catch {
    return false;
  }
}

export function loadFromLocalStorage(key = DEFAULT_STORAGE_KEY): SaveDataV1 | null {
  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    return decodeSaveBase64(raw);
  } catch {
    return null;
  }
}

export function clearLocalStorageSave(key = DEFAULT_STORAGE_KEY): void {
  try {
    if (typeof localStorage !== "undefined") {
      localStorage.removeItem(key);
    }
  } catch {
    // ignore storage errors
  }
}
