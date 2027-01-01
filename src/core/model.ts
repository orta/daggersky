import type { Review } from './rehearsal'
import type { Play, Prep, Scene } from './scenes'

export const TRAITS = ['agility', 'strength', 'finesse', 'instinct', 'presence', 'knowledge'] as const
export type Trait = (typeof TRAITS)[number]

export interface Qa { question: string; answer: string }
export interface Experience { name: string; bonus: number }
export interface Marks { hp: number; stress: number; armor: number; hope: number; handfuls: number; bags: number; chests: number }
export interface StatBlock { evasion: number; hp: number; stress: number; armor: number; major: number; severe: number }

/** A character at one moment in the story. Names, not ids, so people and agents can read it. */
export interface Sheet {
  name: string
  pronouns?: string
  player?: string
  /** The player's atproto account, if they have one. */
  playerDid?: string
  concept?: string
  description?: string
  level: number
  class?: string
  subclass?: string
  ancestry?: string
  /** Mixed ancestry: the first feature comes from `ancestry`, the second from here. */
  ancestry2?: string
  community?: string
  traits: Partial<Record<Trait, number>>
  primary?: string
  secondary?: string
  armor?: string
  inventory: string[]
  experiences: Experience[]
  cards: string[]
  /** Homebrew features, or anything the rules data doesn't know about. */
  features: { name: string; text: string }[]
  background: Qa[]
  connections: Qa[]
  marks: Marks
  /** Added to the calculated numbers. */
  adjust: Partial<StatBlock>
  /** Replaces the calculated numbers, for homebrew characters. */
  fixed: Partial<StatBlock>
}

export interface PartyEntry { id: string; sheet?: Sheet; left?: boolean }

export interface Branch { id: string; name: string; kind: 'main' | 'oneshot' }

/**
 * A session works like a commit: it points at the session before it, and holds
 * only the sheets that changed. Everyone else carries over from earlier sessions.
 */
export interface Session {
  id: string
  branch: string
  parent?: string
  title: string
  status: 'planned' | 'played'
  playedOn?: string
  /** What the party sees. */
  summary: string
  party: PartyEntry[]
  /** False: stored in the GM's space. True: stored in the party's. */
  shared: boolean
}

export interface Note { id: string; body: string; fear?: number }
export interface Invite { id: string; label: string; createdAt: string; usedAt?: string; usedFor?: string }
/** A character's picture. One for the whole campaign, so sessions don't each carry a copy. */
export interface Photo { id: string; image: string; /** True: stored where the party can see it. */ shared: boolean }
export interface Profile { name: string; pitch: string; createdAt: string }

export interface Campaign {
  profile: Profile
  branches: Branch[]
  sessions: Session[]
  /** GM only. Keyed `session.<id>` or `character.<id>`. */
  notes: Note[]
  /** GM only. */
  invites: Invite[]
  photos: Photo[]
  /** GM only, like the two below: what's planned for a session, and how it went at the table. */
  scenes: Scene[]
  preps: Prep[]
  plays: Play[]
  /** Notes from rehearsing, and the version they were made on. */
  reviews: Review[]
}

export const emptyMarks = (): Marks => ({ hp: 0, stress: 0, armor: 0, hope: 2, handfuls: 1, bags: 0, chests: 0 })
export const emptySheet = (): Sheet => ({
  name: '', level: 1, traits: {}, inventory: ['A torch', '50 feet of rope', 'Basic supplies'], experiences: [],
  cards: [], features: [], background: [], connections: [], marks: emptyMarks(), adjust: {}, fixed: {},
})

const clean = (v: unknown, max = 2000) => (typeof v === 'string' ? v.slice(0, max).trim() : '')
const opt = (v: unknown, max?: number) => clean(v, max) || undefined
const int = (v: unknown, lo: number, hi: number, fallback: number) => {
  const n = typeof v === 'string' && v.trim() ? Number(v) : v
  return typeof n === 'number' && Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : fallback
}
const list = (v: unknown, max = 40): any[] => (Array.isArray(v) ? v.slice(0, max) : [])
const block = (v: any): Partial<StatBlock> => {
  const out: Partial<StatBlock> = {}
  for (const k of ['evasion', 'hp', 'stress', 'armor', 'major', 'severe'] as const)
    if (v && v[k] !== undefined && v[k] !== null) out[k] = int(v[k], -99, 99, 0)
  return out
}

/** Sheets arrive from links, files and other people's servers. Nothing is trusted until it's been through here. */
export function normalizeSheet(v: any): Sheet {
  const traits: Sheet['traits'] = {}
  for (const t of TRAITS) if (v?.traits?.[t] !== undefined && v.traits[t] !== null) traits[t] = int(v.traits[t], -5, 10, 0)
  const m = v?.marks ?? {}
  const qa = (x: any): Qa => ({ question: clean(x?.question, 500), answer: clean(x?.answer, 8000) })
  const sheet: Sheet = {
    name: clean(v?.name, 120) || 'Unnamed', pronouns: opt(v?.pronouns, 60), player: opt(v?.player, 120),
    playerDid: /^did:[a-z]+:[A-Za-z0-9._:%-]{1,200}$/.test(v?.playerDid) ? v.playerDid : undefined,
    concept: opt(v?.concept, 500), description: opt(v?.description, 8000), level: int(v?.level, 1, 10, 1),
    class: opt(v?.class, 80), subclass: opt(v?.subclass, 80), ancestry: opt(v?.ancestry, 80),
    ancestry2: opt(v?.ancestry2, 80), community: opt(v?.community, 80), traits,
    primary: opt(v?.primary, 120), secondary: opt(v?.secondary, 120), armor: opt(v?.armor, 120),
    inventory: list(v?.inventory).map((x) => clean(x, 1000)).filter(Boolean),
    experiences: list(v?.experiences).map((x) => ({ name: clean(x?.name, 300), bonus: int(x?.bonus, -5, 10, 2) })).filter((x) => x.name),
    cards: list(v?.cards).map((x) => clean(x, 120)).filter(Boolean),
    features: list(v?.features).map((x) => ({ name: clean(x?.name, 120), text: clean(x?.text, 4000) })).filter((x) => x.name),
    background: list(v?.background).map(qa).filter((x) => x.question || x.answer),
    connections: list(v?.connections).map(qa).filter((x) => x.question || x.answer),
    marks: {
      hp: int(m.hp, 0, 20, 0), stress: int(m.stress, 0, 20, 0), armor: int(m.armor, 0, 20, 0), hope: int(m.hope, 0, 12, 2),
      handfuls: int(m.handfuls, 0, 99, 1), bags: int(m.bags, 0, 99, 0), chests: int(m.chests, 0, 99, 0),
    },
    adjust: block(v?.adjust), fixed: block(v?.fixed),
  }
  for (const k of Object.keys(sheet) as (keyof Sheet)[]) if (sheet[k] === undefined) delete sheet[k]
  return sheet
}

/** Ids become record keys, so they're limited to what atproto allows. */
export const cleanId = (v: unknown, fallback = newId()) => {
  const s = typeof v === 'string' ? v.trim().replace(/[^A-Za-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64) : ''
  return s || fallback
}
export const newId = (prefix = '') => {
  const bytes = crypto.getRandomValues(new Uint8Array(8))
  return prefix + Array.from(bytes, (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('')
}
/** Readable ids make exports pleasant to edit by hand: "violet-voss", then "violet-voss-2". */
export const slugId = (name: string, taken: Iterable<string>) => {
  const base = cleanId(name.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f'’]/g, ''), newId()).slice(0, 48)
  const used = new Set(taken)
  let id = base
  for (let i = 2; used.has(id); i++) id = `${base}-${i}`
  return id
}
