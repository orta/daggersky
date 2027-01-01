import { Client, l } from '@atproto/lex'
import { listSpaces, memberspace, MemberspacePolicyManager, SpaceManager, Spaces, type SpaceClient } from '@atproto/lex-space'
import { BrowserOAuthClient, buildAtprotoLoopbackClientMetadata, type OAuthSession } from '@atproto/oauth-client-browser'
import { clientMetadata, COLLECTIONS, GM_SPACE, HANDLE_RESOLVER, IS_TEST_NETWORK, nsid, PARTY_SPACE, PLC_URL, SCOPE, type Collection } from '../config'
import type { Backend, Person, Rec, Scope } from './backend'
import { agentFor, isSignedOut } from './session'

type Did = `did:${string}:${string}`
const any = (c: Collection) => l.record('any', nsid(c), l.object({}))
const TYPES = {
  party: l.space('any', PARTY_SPACE as 'a.b.c', (['campaign', 'branch', 'session', 'photo', 'seat'] as const).map(any)),
  gm: l.space('any', GM_SPACE as 'a.b.c', (['campaign', 'branch', 'session', 'note', 'invite', 'photo', 'scene', 'prep', 'play', 'seat'] as const).map(any)),
}
const spaces = new Spaces({ ...(IS_TEST_NETWORK ? { didResolver: await testResolver() } : {}) })
async function testResolver() {
  const { createDidResolver } = await import('@atproto-labs/did-resolver')
  return createDidResolver({ plcDirectoryUrl: PLC_URL, allowHttp: true } as any) as any
}

/* ---- Signing in ---- */

const siteUrl = () => new URL(import.meta.env.BASE_URL, location.origin).href
const isLoopback = () => location.hostname === '127.0.0.1' || location.hostname === '[::1]'

let oauth: BrowserOAuthClient | undefined
const client = () => (oauth ??= new BrowserOAuthClient({
  handleResolver: HANDLE_RESOLVER, plcDirectoryUrl: PLC_URL, allowHttp: IS_TEST_NETWORK,
  clientMetadata: (isLoopback()
    ? buildAtprotoLoopbackClientMetadata({ scope: SCOPE, redirect_uris: [siteUrl() as `http://127.0.0.1/${string}`] })
    : clientMetadata(siteUrl())) as any,
}))

export interface Account { did: Did; handle: string; client: Client; agent: Pick<OAuthSession, 'did' | 'fetchHandler'> }
async function account(session: OAuthSession): Promise<Account> {
  const agent = agentFor(client(), session.did)
  return { did: session.did as Did, handle: await handleOf(session.did), client: new Client(agent), agent }
}
/** Picks up an earlier sign-in, or finishes one that's just come back. Returns where to go next. */
export async function resume(): Promise<{ account: Account; returnTo?: string } | undefined> {
  const r = await client().init().catch((e) => { if (isSignedOut(e)) return undefined; throw e })
  return r && { account: await account(r.session), returnTo: 'state' in r && r.state ? r.state : undefined }
}
export const signIn = (handle: string) => client().signInRedirect(handle.trim().replace(/^@/, ''), { state: location.hash || '#/' })
export const signOut = (a: Account) => client().revoke(a.did)

/* ---- People ---- */

const handles = new Map<string, Promise<string>>()
export function handleOf(did: string): Promise<string> {
  if (!handles.has(did)) handles.set(did, (async () => {
    try {
      const url = did.startsWith('did:web:') ? `https://${did.slice(8)}/.well-known/did.json` : `${PLC_URL}/${did}`
      const doc = await (await fetch(url)).json()
      const handle = doc.alsoKnownAs?.find((x: string) => x.startsWith('at://'))?.slice(5)
      return handle ?? did
    } catch { handles.delete(did); return did }
  })())
  return handles.get(did)!
}
export async function findAccount(handle: string): Promise<Did> {
  const h = handle.trim().replace(/^@/, '').toLowerCase()
  if (h.startsWith('did:')) return h as Did
  const res = await fetch(`${HANDLE_RESOLVER}/xrpc/com.atproto.identity.resolveHandle?handle=${encodeURIComponent(h)}`)
  const did = res.ok ? (await res.json()).did : undefined
  if (!did) throw new Error(`No account called @${h} was found. Check the spelling, including the part after the dot.`)
  return did
}

/* ---- Campaigns ---- */

export interface Listing { did: string; key: string; mine: boolean }
export async function listCampaigns(a: Account): Promise<Listing[]> {
  const out: Listing[] = []
  let cursor: string | undefined
  do {
    const page: any = await a.client.call(listSpaces, { spaceType: PARTY_SPACE as 'a.b.c', cursor })
    for (const { space } of page.spaces) {
      const [, did, , key] = String(space).match(/^at:space\/([^/]+)\/([^/]+)\/([^/]+)$/) ?? []
      if (did) out.push({ did, key, mine: did === a.did })
    }
    cursor = page.cursor
  } while (cursor)
  return out
}

/** The campaigns this account can open, by name. */
export const myCampaigns = async (a: Account) => Promise.all((await listCampaigns(a)).map(async (f) => {
  try {
    const { party } = await new SpaceBackend(a, f.did, f.key).load()
    return { ...f, found: true, name: String(party.find((r) => r.collection === 'campaign')?.value.name ?? 'Untitled campaign') }
  } catch { return { ...f, found: false, name: 'Campaign not available' } }
}))

/** Both spaces are groups. The GM's starts with no one else in it. */
export async function createSpaces(a: Account, key: string) {
  for (const type of [TYPES.gm, TYPES.party]) await spaces.createSpace(a.client.agent, type, { skey: key, policy: memberspace.policy.$build({}) })
  return new SpaceBackend(a, a.did, key)
}

export class SpaceBackend implements Backend {
  canEdit: boolean
  private open: Record<Scope, SpaceClient<any>>
  constructor(private account: Account, public did: string, public key: string) {
    this.canEdit = account.did === did
    const at = (type: any) => spaces.openSpace(type, { authority: did as Did, skey: key }, { agent: account.client.agent }) as SpaceClient<any>
    this.open = { party: at(TYPES.party), gm: at(TYPES.gm) }
    if (!this.canEdit) delete (this as Backend).people
  }

  /** Reads only what the GM wrote. Anything others put in the space is ignored. */
  private async records(scope: Scope): Promise<Rec[]> {
    const out: Rec[] = []
    let cursor: string | undefined
    do {
      const res: any = await this.open[scope].listRecords({ ...(this.canEdit ? {} : { repo: this.did as Did }), limit: 100, cursor })
      const { records, cursor: next } = res.body
      for (const r of records) {
        const collection = COLLECTIONS.find((c) => nsid(c) === r.collection)
        if (collection) out.push({ collection, id: r.rkey, value: r.value })
      }
      cursor = records.length ? next : undefined
    } while (cursor)
    return out
  }
  async load() {
    const gm = this.canEdit ? this.records('gm') : this.records('gm').catch(() => undefined)
    const [party, hidden] = await Promise.all([this.records('party'), gm])
    return { party, gm: hidden }
  }
  async put(scope: Scope, collection: Collection, id: string, value: object) {
    const plain = JSON.parse(JSON.stringify(value)) // drops undefined, which records can't hold
    await this.open[scope].putRecord({ $type: nsid(collection), ...plain }, id as any)
  }
  async remove(scope: Scope, collection: Collection, id: string) {
    await this.open[scope].deleteRecord(nsid(collection), id as any)
  }
  /** A player leaves a marker in their own storage, so the campaign is listed wherever they sign in. */
  async takeSeat() { await this.put('party', 'seat', 'self', { joinedAt: new Date().toISOString() }) }

  private managers?: Promise<Record<Scope, MemberspacePolicyManager>>
  private manage() {
    return (this.managers ??= (async () => {
      const open = (s: Scope) => SpaceManager.open(this.account.client.agent, this.open[s].uri, { policies: [MemberspacePolicyManager] })
      return { party: await open('party'), gm: await open('gm') }
    })())
  }
  people? = {
    list: async (): Promise<Person[]> => {
      const m = await this.manage()
      const co = new Set<string>()
      for await (const p of m.gm.members()) if (p.read) co.add(p.did)
      const out: Person[] = []
      for await (const p of m.party.members()) if (p.read) out.push({ did: p.did, role: co.has(p.did) ? 'cogm' : 'player' })
      return out
    },
    set: async (did: string, role: Person['role'] | null) => {
      const m = await this.manage()
      const who = did as Did
      // Take GM access away first, so a failure half way leaves someone seeing less, not more.
      if (role !== 'cogm') await m.gm.removeMembers([who])
      if (role) await m.party.putMembers([{ did: who, read: true, write: false }])
      else await m.party.removeMembers([who])
      if (role === 'cogm') await m.gm.putMembers([{ did: who, read: true, write: false }])
    },
  }
}

export async function deleteCampaign(a: Account, key: string) {
  for (const type of [PARTY_SPACE, GM_SPACE]) await new SpaceManager(a.agent as any, `at:space/${a.did}/${type}/${key}` as any).deleteSpace()
}
