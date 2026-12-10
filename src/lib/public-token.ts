import { env } from 'cloudflare:workers'
import { sha256Hex } from './crypto'

const encoder = new TextEncoder()

function toBase64Url(bytes: Uint8Array) {
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '')
}

async function hmac(value: string) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(env.SESSION_PEPPER ?? 'shipp-dev-pepper'),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = await crypto.subtle.sign(
    'HMAC',
    key,
    encoder.encode(value),
  )
  return toBase64Url(new Uint8Array(signature))
}

/** Deterministic, unguessable public tracking token for a shipment. */
export async function publicToken(shipmentId: string) {
  return hmac(`public-shipment:${shipmentId}`)
}

export async function publicTokenHash(shipmentId: string) {
  return sha256Hex(await publicToken(shipmentId))
}

export async function publicTrackingUrl(shipmentId: string) {
  return `${env.APP_URL.replace(/\/$/, '')}/t/${await publicToken(shipmentId)}`
}
