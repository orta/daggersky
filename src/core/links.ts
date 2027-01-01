// Invites and finished characters travel inside the link itself, after the #.
// Browsers never send that part to a server, so no one but the recipient sees it.
import { cleanId, normalizeSheet, type Sheet } from './model'

const MAX_IN = 200_000
const MAX_OUT = 1_000_000

const pipe = async (bytes: Uint8Array, via: GenericTransformStream, max = Infinity) => {
  const reader = (new Blob([bytes as BlobPart]).stream().pipeThrough(via as any) as ReadableStream<Uint8Array>).getReader()
  const parts: Uint8Array[] = []
  let size = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.length
    if (size > max) { await reader.cancel(); throw new Error('That link holds far more than a character should.') }
    parts.push(value)
  }
  return new Uint8Array(await new Blob(parts as BlobPart[]).arrayBuffer())
}

export async function pack(value: unknown): Promise<string> {
  const bytes = await pipe(new TextEncoder().encode(JSON.stringify(value)), new CompressionStream('deflate-raw'))
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export async function unpack(text: string): Promise<any> {
  if (text.length > MAX_IN) throw new Error('That link is too long to be one of ours.')
  try {
    const bytes = Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
    return JSON.parse(new TextDecoder().decode(await pipe(bytes, new DecompressionStream('deflate-raw'), MAX_OUT)))
  } catch {
    throw new Error('That link is incomplete. Chat apps sometimes cut long links short, so ask for it again or for the file instead.')
  }
}

export interface InviteLink { campaign: string; pitch: string; gm: string; did: string; key: string; invite: string; party: { name: string; what: string }[] }
export interface CharacterLink { did: string; key: string; invite: string; handle?: string; sheet: Sheet }

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.slice(0, max) : '')

export const packInvite = (i: InviteLink) =>
  pack({ v: 1, c: i.campaign, t: i.pitch, g: i.gm, d: i.did, k: i.key, i: i.invite, p: i.party.map((p) => [p.name, p.what]) })
export async function unpackInvite(text: string): Promise<InviteLink> {
  const x = await unpack(text)
  return {
    campaign: str(x.c, 200) || 'A campaign', pitch: str(x.t, 4000), gm: str(x.g, 200), did: str(x.d, 300), key: cleanId(x.k), invite: cleanId(x.i),
    party: (Array.isArray(x.p) ? x.p.slice(0, 30) : []).map((p: any) => ({ name: str(p?.[0], 120), what: str(p?.[1], 120) })),
  }
}

export const packCharacter = (c: CharacterLink) => pack({ v: 1, d: c.did, k: c.key, i: c.invite, h: c.handle, s: c.sheet })
export async function unpackCharacter(text: string): Promise<CharacterLink> {
  const x = await unpack(text)
  return { did: str(x.d, 300), key: cleanId(x.k), invite: cleanId(x.i), handle: str(x.h, 253) || undefined, sheet: normalizeSheet(x.s) }
}
