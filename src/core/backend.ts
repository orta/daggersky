import type { Collection } from '../config'

export type Scope = 'party' | 'gm'
export interface Rec { collection: Collection; id: string; value: any }
export interface Person { did: string; role: 'player' | 'cogm' }

/** Where a campaign's records live. One version talks to atproto, the other to this browser. */
export interface Backend {
  did: string
  key: string
  canEdit: boolean
  /** `gm` is missing when the viewer isn't allowed to see it. */
  load(): Promise<{ party: Rec[]; gm?: Rec[] }>
  put(scope: Scope, collection: Collection, id: string, value: object): Promise<void>
  remove(scope: Scope, collection: Collection, id: string): Promise<void>
  people?: { list(): Promise<Person[]>; set(did: string, role: Person['role'] | null): Promise<void> }
}

const PREFIX = 'daggersky:local:'
/** Keeps a campaign in this browser only, for trying things out without an account. */
export class LocalBackend implements Backend {
  did = 'local'
  canEdit = true
  constructor(public key: string) {}
  private read = (): Record<string, Rec> => { try { return JSON.parse(localStorage.getItem(PREFIX + this.key) ?? '{}') } catch { return {} } }
  private write = (v: Record<string, Rec>) => localStorage.setItem(PREFIX + this.key, JSON.stringify(v))
  async load() {
    const all = Object.entries(this.read())
    const of = (s: Scope) => all.filter(([k]) => k.startsWith(s + '/')).map(([, r]) => r)
    return { party: of('party'), gm: of('gm') }
  }
  async put(scope: Scope, collection: Collection, id: string, value: object) { this.write({ ...this.read(), [`${scope}/${collection}/${id}`]: { collection, id, value } }) }
  async remove(scope: Scope, collection: Collection, id: string) { const all = this.read(); delete all[`${scope}/${collection}/${id}`]; this.write(all) }
  static list() {
    const out: { key: string; name: string }[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)!
      if (k.startsWith(PREFIX)) try { const v = JSON.parse(localStorage.getItem(k)!); out.push({ key: k.slice(PREFIX.length), name: v['party/campaign/self']?.value.name ?? 'Untitled' }) } catch {}
    }
    return out
  }
  static destroy = (key: string) => localStorage.removeItem(PREFIX + key)
}
