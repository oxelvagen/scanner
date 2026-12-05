import { validCode } from './model'
import type { VaultImage } from './model'

export function toBase64(bytes: Uint8Array): string {
  let s = ''
  for (let i = 0; i < bytes.length; i += 8192)
    s += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(s)
}
export function fromBase64(s: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(s), (c) => c.charCodeAt(0))
}
export function newSalt() {
  return toBase64(crypto.getRandomValues(new Uint8Array(16)))
}
export async function fingerprint(code: string) {
  validCode(code)
  const result = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code))
  return Array.from(new Uint8Array(result), (x) => x.toString(16).padStart(2, '0')).join('')
}
export async function vaultKey(code: string, salt: string) {
  validCode(code)
  const base = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(code),
    'PBKDF2',
    false,
    ['deriveKey'],
  )
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: fromBase64(salt), iterations: 310000, hash: 'SHA-256' },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  )
}
export async function encryptImage(
  blob: Blob,
  key: CryptoKey,
  recordId: string,
): Promise<VaultImage> {
  if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'].includes(blob.type))
    throw new Error('Välj en JPG-, PNG-, WebP-, GIF- eller AVIF-bild.')
  if (blob.size > 20 * 1024 * 1024) throw new Error('Bilden får vara högst 20 MB.')
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(recordId) },
    key,
    await blob.arrayBuffer(),
  )
  return { id: crypto.randomUUID(), mime: blob.type, iv: toBase64(iv), data }
}
export async function decryptImage(
  image: VaultImage,
  key: CryptoKey,
  recordId: string,
): Promise<Blob> {
  try {
    const data = await crypto.subtle.decrypt(
      {
        name: 'AES-GCM',
        iv: fromBase64(image.iv),
        additionalData: new TextEncoder().encode(recordId),
      },
      key,
      image.data,
    )
    return new Blob([data], { type: image.mime })
  } catch {
    throw new Error('Bilden kunde inte låsas upp. Kontrollera koden och säkerhetskopian.')
  }
}
