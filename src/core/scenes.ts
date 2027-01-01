// What the GM plans for a session (scenes and prep) and what happens when it's run (play). All of it stays in the GM's space.
import { cleanId, slugId } from './model'
import { looseKey } from './srd'

export const SCENES_FORMAT = 'daggersky.scenes/1'

/** How a scene is being run. Each one brings up different help. */
export const MODES = ['story', 'battle', 'rest'] as const
export type Mode = (typeof MODES)[number]

export interface Roll { what: string; trait?: string; difficulty?: number; /** On a success. */ then?: string; fail?: string }
export interface Trouble { if: string; then: string }
export interface Scene {
  id: string
  session: string
  order: number
  title: string
  /** The act it belongs to. Everyone should get a moment in each one. */
  part?: string
  mode: Mode
  minutes?: number
  optional?: boolean
  /** The one thing that has to happen. */
  must?: string
  read?: string
  beats: string[]
  steer: string[]
  rolls: Roll[]
  trouble: Trouble[]
  moveOn?: { when?: string; say?: string }
  /** What to drop if time is short. */
  cut?: string
  /** Ids from the session's prep. */
  cast: string[]
  clues: string[]
  /** Something for one character. `who` is their id or their name. */
  hooks: { who: string; text: string }[]
  foes: { foe: string; count: number }[]
  win?: string
  lose?: string
  /** Show the endings here. */
  endings?: boolean
  notes?: string
}

export interface Foe {
  id: string; name: string; type?: string; difficulty: number; major?: number; severe?: number; hp: number; stress: number
  attack: number; weapon?: string; features: { name: string; text: string }[]
}
/** What a session's scenes share. Keyed by the session's id. */
export interface Prep {
  id: string
  secret?: string
  trackers: { id: string; name: string; max: number; note?: string }[]
  clues: { id: string; text: string; find?: string }[]
  cast: { id: string; name: string; who?: string; wants?: string; play?: string; lines: string[] }[]
  foes: Foe[]
  endings: { when: string; text: string }[]
  fixes: { problem: string; fix: string }[]
}

/** A session being run. Keyed by the session's id. */
export interface Play {
  id: string
  /** When this last changed, to tell a copy on this computer from the saved one. */
  at: string
  startedAt: string
  endedAt?: string
  scene: string
  /** Scenes switched to another mode at the table. */
  modes: Record<string, Mode>
  /** Since when the clock has been running. Missing while it's paused. */
  since?: string
  /** Seconds on the clock for each scene, up to `since`. */
  spent: Record<string, number>
  /** Beats done, by scene. */
  done: Record<string, string[]>
  clues: string[]
  trackers: Record<string, number>
  /** Who has had a moment, by part. */
  spotlight: Record<string, string[]>
  /** Marks on each foe, keyed `<scene>:<foe>:<number>`. For minions, hp is how many are down. */
  foes: Record<string, { hp: number; stress: number }>
  /** Characters whose players aren't there. */
  away: string[]
  /** Foes made up at the table. */
  extra: { scene: string; foe: Foe; count: number }[]
  jots: { at: string; scene: string; text: string }[]
  ending?: string
}

const str = (v: unknown, max = 8000) => (typeof v === 'string' ? v.slice(0, max).trim() : '') || undefined
const int = (v: unknown, lo: number, hi: number) => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : undefined)
const list = <T>(v: unknown, make: (x: any) => T | undefined, max = 60): T[] => (Array.isArray(v) ? v.slice(0, max).map(make).filter((x): x is T & {} => x !== undefined) : [])
const texts = (v: unknown, max?: number) => list(v, (x) => str(x), max)
const tidy = <T extends object>(o: T): T => { for (const k of Object.keys(o) as (keyof T)[]) if (o[k] === undefined) delete o[k]; return o }
const dict = <T>(v: unknown, make: (x: any) => T | undefined): Record<string, T> =>
  Object.fromEntries(Object.entries(v && typeof v === 'object' && !Array.isArray(v) ? v : {}).slice(0, 500).flatMap(([k, x]) => { const y = make(x); return y === undefined ? [] : [[k, y]] }))
const isMode = (v: unknown): v is Mode => MODES.includes(v as Mode)

export function normalizeScene(id: string, v: any): Scene {
  const moveOn = tidy({ when: str(v?.moveOn?.when), say: str(v?.moveOn?.say) })
  return tidy<Scene>({
    id, session: str(v?.session, 64) ?? '', order: int(v?.order, 0, 9999) ?? 0, title: str(v?.title, 200) ?? 'Untitled scene', part: str(v?.part, 200),
    mode: isMode(v?.mode) ? v.mode : 'story', minutes: int(v?.minutes, 1, 600), optional: v?.optional === true || undefined,
    must: str(v?.must), read: str(v?.read), beats: texts(v?.beats), steer: texts(v?.steer),
    rolls: list(v?.rolls, (x) => { const what = str(x?.what); return what ? tidy({ what, trait: str(x.trait, 80), difficulty: int(x.difficulty, 1, 40), then: str(x.then), fail: str(x.fail) }) : undefined }),
    trouble: list(v?.trouble, (x) => { const a = str(x?.if), b = str(x?.then); return a && b ? { if: a, then: b } : undefined }),
    moveOn: moveOn.when || moveOn.say ? moveOn : undefined, cut: str(v?.cut),
    cast: texts(v?.cast), clues: texts(v?.clues),
    hooks: list(v?.hooks, (x) => { const who = str(x?.who, 120), text = str(x?.text); return who && text ? { who, text } : undefined }),
    foes: list(v?.foes, (x) => { const foe = str(x?.foe, 64); return foe ? { foe, count: int(x.count, 1, 60) ?? 1 } : undefined }),
    win: str(v?.win), lose: str(v?.lose), endings: v?.endings === true || undefined, notes: str(v?.notes, 100_000),
  })
}

export function normalizeFoe(x: any): Foe | undefined {
  const id = str(x?.id, 64), name = str(x?.name, 200)
  if (!id || !name) return undefined
  return tidy({
    id, name, type: str(x.type, 80), difficulty: int(x.difficulty, 1, 40) ?? 12, major: int(x.major, 1, 200), severe: int(x.severe, 1, 400),
    hp: int(x.hp, 1, 30) ?? 1, stress: int(x.stress, 0, 20) ?? 0, attack: int(x.attack, -10, 20) ?? 0, weapon: str(x.weapon, 300),
    features: list(x.features, (f) => { const n = str(f?.name, 200), text = str(f?.text); return n && text ? { name: n, text } : undefined }),
  })
}

export function normalizePrep(id: string, v: any): Prep {
  const key = (x: any) => str(x?.id, 64)
  return tidy<Prep>({
    id, secret: str(v?.secret, 50_000),
    trackers: list(v?.trackers, (x) => { const i = key(x), name = str(x?.name, 80); return i && name ? tidy({ id: i, name, max: int(x.max, 1, 30) ?? 6, note: str(x.note) }) : undefined }),
    clues: list(v?.clues, (x) => { const i = key(x), text = str(x?.text); return i && text ? tidy({ id: i, text, find: str(x.find) }) : undefined }),
    cast: list(v?.cast, (x) => { const i = key(x), name = str(x?.name, 200); return i && name ? tidy({ id: i, name, who: str(x.who), wants: str(x.wants), play: str(x.play), lines: texts(x.lines) }) : undefined }),
    foes: list(v?.foes, normalizeFoe),
    endings: list(v?.endings, (x) => { const when = str(x?.when), text = str(x?.text); return when && text ? { when, text } : undefined }),
    fixes: list(v?.fixes, (x) => { const problem = str(x?.problem), fix = str(x?.fix); return problem && fix ? { problem, fix } : undefined }),
  })
}

export function normalizePlay(id: string, v: any): Play {
  return tidy<Play>({
    id, at: str(v?.at, 40) ?? '', startedAt: str(v?.startedAt, 40) ?? '', endedAt: str(v?.endedAt, 40), scene: str(v?.scene, 64) ?? '',
    modes: dict(v?.modes, (x) => (isMode(x) ? x : undefined)), since: str(v?.since, 40), spent: dict(v?.spent, (x) => int(x, 0, 1e6)),
    done: dict(v?.done, (x) => texts(x)), clues: texts(v?.clues), away: texts(v?.away), trackers: dict(v?.trackers, (x) => int(x, 0, 30)), spotlight: dict(v?.spotlight, (x) => texts(x)),
    foes: dict(v?.foes, (x) => (x && typeof x === 'object' ? { hp: int(x.hp, 0, 60) ?? 0, stress: int(x.stress, 0, 20) ?? 0 } : undefined)),
    extra: list(v?.extra, (x) => { const foe = normalizeFoe(x?.foe), scene = str(x?.scene, 64); return foe && scene ? { scene, foe, count: int(x.count, 1, 60) ?? 1 } : undefined }),
    jots: list(v?.jots, (x) => { const text = str(x?.text, 2000); return text ? { at: str(x.at, 40) ?? '', scene: str(x.scene, 64) ?? '', text } : undefined }, 500),
    ending: str(v?.ending),
  })
}

export const emptyPrep = (id: string): Prep => normalizePrep(id, {})
export const inOrder = (scenes: Scene[], session: string) => scenes.filter((s) => s.session === session).sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1))

/** Scenes made from ordinary notes: one for each heading. "(25 min)" in a heading sets its time. */
export function scenesFromNotes(session: string, body: string): Scene[] {
  const found: { title: string; lines: string[] }[] = []
  for (const line of body.split('\n')) {
    const h = line.match(/^#{1,3}\s+(.+)/)
    if (h) found.push({ title: h[1].replace(/[*_]/g, '').trim(), lines: [] })
    else { if (!found.length) { if (!line.trim()) continue; found.push({ title: 'Before you start', lines: [] }) } found.at(-1)!.lines.push(line) }
  }
  const parts = found.filter((f) => f.lines.some((l) => l.trim()))
  if (!parts.length) parts.push({ title: 'The session', lines: [] })
  else if (found.length === 1 && parts[0].title === 'Before you start') parts[0].title = 'The session'
  return parts.map((f, i) => {
    const time = f.title.match(/\s*\((?:about )?(\d+)\s*min(?:ute)?s?\)/i)
    const title = f.title.replace(time?.[0] ?? '', '').trim() || 'Scene'
    const mode = /\b(fight|battle|combat|ambush)\b/i.test(title) ? 'battle' : /\b(rest|downtime|camp)\b/i.test(title) ? 'rest' : 'story'
    return normalizeScene(`${session}-notes-${i + 1}`, { session, order: i, title, mode, minutes: time ? +time[1] : undefined, notes: f.lines.join('\n') })
  })
}

/** Things a scene mentions that its session's prep doesn't have. */
export function sceneProblems(scenes: Scene[], preps: Prep[]): string[] {
  const out: string[] = []
  for (const s of scenes) {
    const prep = preps.find((p) => p.id === s.session) ?? emptyPrep(s.session)
    const check = (what: string, used: string[], have: { id: string }[]) => { for (const id of used) if (!have.some((h) => h.id === id)) out.push(`The scene “${s.title}” mentions the ${what} “${id}”, which isn’t in its session’s prep.`) }
    check('person', s.cast, prep.cast); check('clue', s.clues, prep.clues); check('foe', s.foes.map((f) => f.foe), prep.foes)
  }
  return out
}

/** Reads a scenes file into a session. Ids are kept where they're free, so bringing in a newer version replaces the old one. */
export function readScenes(source: string, session: string, existing: Scene[]): { prep: Prep; scenes: Scene[] } {
  let raw: any
  try { raw = JSON.parse(source.replace(/^\uFEFF/, '').replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, '')) } catch { throw new Error('That isn’t valid JSON. Check the whole file was copied, including the last bracket.') }
  if (raw?.format !== SCENES_FORMAT || !Array.isArray(raw.scenes) || !raw.scenes.length) throw new Error('This isn’t a scenes file.')
  const taken = new Set(existing.filter((s) => s.session !== session).map((s) => s.id))
  const scenes = raw.scenes.map((v: any, order: number) => {
    const wanted = cleanId(v?.id, slugId(`${session} ${v?.title ?? 'scene'}`, taken))
    const id = taken.has(wanted) ? slugId(`${session}-${wanted}`, taken) : wanted
    taken.add(id)
    return normalizeScene(id, { ...v, session, order })
  })
  const prep = normalizePrep(session, raw.prep), problems = sceneProblems(scenes, [prep])
  if (problems.length) throw new Error(problems.slice(0, 5).join(' '))
  return { prep, scenes }
}
export function scenesFile(prep: Prep, scenes: Scene[]) {
  const { id: _, ...shared } = prep
  return { format: SCENES_FORMAT, prep: shared, scenes: scenes.map(({ session: _s, order: _o, ...s }) => s) }
}

const TITLES = /^(sister|brother|father|mother|sir|dame|lord|lady|captain|doctor|dr|old|young|the|mr|mrs|ms)\.?$/i
/** What you'd call someone at the table: “Oda”, for Sister Oda Wick. */
export const callName = (name: string) => { const w = name.split(/\s+/); return w.find((x) => !TITLES.test(x)) ?? name }

/** Finds the character a hook is for, by id, full name or first name. */
export function whoIs<T extends { id: string; sheet: { name: string } }>(party: T[], who: string): T | undefined {
  const key = looseKey(who)
  return party.find((m) => m.id === who) ?? party.find((m) => looseKey(m.sheet.name) === key) ?? party.find((m) => looseKey(callName(m.sheet.name)) === key)
}

/* ---- The clock ---- */

/** A gap this long means the computer was put away, not that a scene took all night. */
const AWAY = 3 * 3600
const running = (p: Play, now: number) => { const s = p.since ? (now - Date.parse(p.since)) / 1000 : 0; return s > 0 && s < AWAY ? s : 0 }
export const sceneSeconds = (p: Play, scene: string, now: number) => (p.spent[scene] ?? 0) + (p.scene === scene ? running(p, now) : 0)
export const totalSeconds = (p: Play, now: number) => Object.values(p.spent).reduce((a, b) => a + b, 0) + running(p, now)
/** Puts the time so far on the scene's tally, and starts counting again from now if `go`. */
export const settle = (p: Play, now: number, go = !!p.since): Play =>
  ({ ...p, spent: { ...p.spent, [p.scene]: Math.round(sceneSeconds(p, p.scene, now)) }, since: go ? new Date(now).toISOString() : undefined })
export const startPlay = (id: string, scene: string, now: number): Play => {
  const t = new Date(now).toISOString()
  return normalizePlay(id, { at: t, startedAt: t, since: t, scene })
}
/** How many seconds behind the plan: time used beyond what was set aside for the scenes reached so far. Optional scenes that were skipped don't count. */
export function behind(p: Play, scenes: Scene[], now: number): number {
  const at = scenes.findIndex((s) => s.id === p.scene)
  const planned = scenes.slice(0, at + 1).filter((s) => !s.optional || sceneSeconds(p, s.id, now) > 0).reduce((n, s) => n + (s.minutes ?? 0), 0) * 60
  return planned && scenes.every((s) => s.minutes || s.optional) ? Math.max(0, totalSeconds(p, now) - planned) : 0
}

/** How many Hit Points damage marks. */
export const hpFor = (damage: 'minor' | 'major' | 'severe') => ({ minor: 1, major: 2, severe: 3 })[damage]
export const isMinion = (f: Foe) => /minion/i.test(f.type ?? '')

/** Everyday Tier 1 foes, for a fight nobody planned. The numbers are the middle of the rulebook's own Tier 1 foes of each type. */
export const QUICK_FOES: Omit<Foe, 'id'>[] = [
  { name: 'Ordinary foe', type: 'Standard', difficulty: 12, major: 5, severe: 9, hp: 4, stress: 2, attack: 1, weapon: 'Melee, 1d8+1 physical', features: [] },
  { name: 'Tough foe', type: 'Bruiser', difficulty: 13, major: 8, severe: 14, hp: 6, stress: 3, attack: 1, weapon: 'Melee, 1d10+2 physical', features: [] },
  { name: 'Archer', type: 'Ranged', difficulty: 10, major: 4, severe: 7, hp: 3, stress: 2, attack: 1, weapon: 'Far, 1d8+1 physical', features: [] },
  { name: 'Small fry', type: 'Minion (3)', difficulty: 10, hp: 1, stress: 1, attack: -2, weapon: 'Melee, 2 physical', features: [{ name: 'Minion (3)', text: 'Defeated by any damage. For every 3 damage dealt to one, another in range goes down too.' }] },
]
