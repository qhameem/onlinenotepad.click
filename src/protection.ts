const encoder = new TextEncoder()

export function encode(bytes: Uint8Array) {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 8192) binary += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

export function decode(text: string) {
  return Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0))
}

export function validEnvelope(value: string) {
  return /^v1\.[\w-]{22}\.[\w-]{16}\.[\w-]{22,}$/.test(value) && value.split('.')[3].length % 4 !== 1
}

export async function derive(password: string, salt = encode(crypto.getRandomValues(new Uint8Array(16)))) {
  const base = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveKey'])
  const key = await crypto.subtle.deriveKey({
    name: 'PBKDF2', salt: decode(salt), iterations: 600000, hash: 'SHA-256',
  }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
  return { key, salt }
}

export type Secret = Awaited<ReturnType<typeof derive>>

export async function seal(text: string, secret: Secret) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, secret.key, encoder.encode(text))
  return ['v1', secret.salt, encode(iv), encode(new Uint8Array(data))].join('.')
}

export async function unseal(value: string, secret: Secret) {
  if (!validEnvelope(value)) throw Error()
  const [, salt, iv, data] = value.split('.')
  if (salt !== secret.salt) throw Error()
  const bytes = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: decode(iv) }, secret.key, decode(data))
  return new TextDecoder().decode(bytes)
}

export async function openProtected(value: string, password: string) {
  if (!validEnvelope(value)) throw Error()
  const secret = await derive(password, value.split('.')[1])
  return { secret, text: await unseal(value, secret) }
}
