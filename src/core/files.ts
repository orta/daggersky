// A campaign's records as raw JSON files, for an AI agent (or a person) to read and write directly.
// Files are stored exactly as given, so anything the site couldn't read back faithfully is refused.
import type { Collection } from '../config'
import type { Backend, Rec, Scope } from './backend'
import { canon } from './bundle'
import { findProblems } from './history'
import type { Campaign } from './model'
import { sceneProblems } from './scenes'
import { assemble, describeError, type CampaignStore } from './store'

/** Path to contents: `{ "party/session/session-1": { … } }`. In a write, null deletes. */
export type Files = Record<string, any>
export interface Written { saved: string[]; deleted: string[]; unchanged: string[]; undo: Files }

// In the order they're written, so nothing points at a record that isn't there yet.
const KINDS: Record<Scope, Collection[]> = { party: ['campaign', 'branch', 'session'], gm: ['branch', 'session', 'note', 'prep', 'scene', 'play', 'invite'] }
const ORDER: Collection[] = ['campaign', 'branch', 'session', 'note', 'prep', 'scene', 'play', 'invite']
const REQUIRED: Partial<Record<Collection, string[]>> = {
  campaign: ['name', 'createdAt'], branch: ['name', 'kind'], session: ['branch', 'title', 'status', 'party'], note: ['body'], scene: ['session', 'title'], invite: ['createdAt'],
}
/** A sheet replaces the one before it, so leaving any of these out would wipe them. */
const WHOLE_SHEET = ['name', 'level', 'traits', 'inventory', 'experiences', 'cards', 'features', 'background', 'connections', 'marks', 'adjust', 'fixed']
const ID = /^[A-Za-z0-9_-]{1,64}$/

const isObject = (v: unknown): v is Record<string, any> => !!v && typeof v === 'object' && !Array.isArray(v)
const blank = (v: unknown) => v === undefined || v === null || v === ''

interface Place { scope: Scope; collection: Collection; id: string }
function parsePath(path: string): Place {
  const [scope, collection, id, ...rest] = path.split('/')
  const kinds = KINDS[scope as Scope]
  if (!kinds || !kinds.includes(collection as Collection) || !id || rest.length)
    throw new Error(`There’s no such place. Paths look like ${Object.entries(KINDS).flatMap(([s, cs]) => cs.map((c) => `${s}/${c}/${c === 'campaign' ? 'self' : '<id>'}`)).join(', ')}.`)
  const ok = collection === 'campaign' ? id === 'self' : collection === 'note' ? /^(campaign|(session|character|rehearsal)\.[A-Za-z0-9_-]{1,64})$/.test(id) : ID.test(id)
  if (!ok) throw new Error(collection === 'note' ? 'Notes are called campaign, session.<id>, character.<id> or rehearsal.<session id>.' : collection === 'campaign' ? 'The only campaign file is party/campaign/self.' : 'Ids are up to 64 letters, numbers, hyphens and underscores.')
  return { scope: scope as Scope, collection: collection as Collection, id }
}

const toRecs = (files: Files, scope: Scope): Rec[] => Object.entries(files).filter(([p]) => p.startsWith(scope + '/')).map(([p, value]) => ({ ...parsePath(p), value }))
const campaignOf = (files: Files): Campaign => assemble(toRecs(files, 'party'), toRecs(files, 'gm'))

/** What the site would make of one file. */
function readBack({ scope, collection, id }: Place, value: any): any {
  const rec = [{ collection, id, value }]
  const c = scope === 'party' ? assemble(rec) : assemble([], rec)
  if (collection === 'campaign') return c.profile
  if (collection === 'branch') return { ...c.branches[0], order: Number.isInteger(value.order) ? value.order : undefined }
  if (collection === 'session') return c.sessions[0]
  return { note: id.startsWith('rehearsal.') ? c.reviews : c.notes, scene: c.scenes, prep: c.preps, play: c.plays, invite: c.invites }[collection as 'note']?.[0]
}

/** Everything in a file that would be lost or altered when it's read. */
function losses(given: any, read: any, at: string): string[] {
  if (blank(given) && blank(read)) return []
  if (Array.isArray(given)) return !Array.isArray(read) || read.length !== given.length ? [`${at} has entries that are empty, or more than are allowed.`] : given.flatMap((v, i) => losses(v, read[i], `${at}[${i}]`))
  if (isObject(given)) return isObject(read) ? Object.keys(given).flatMap((k) => losses(given[k], read[k], at ? `${at}.${k}` : k)) : [`${at} should be ${read === undefined ? 'left out' : `like ${JSON.stringify(read)}`}.`]
  if (typeof given === 'string' && typeof read === 'string' && given.trim() === read.trim()) return []
  if (given === read) return []
  if (given === false && read === undefined && (at === 'optional' || at === 'endings')) return [] // a scene’s switches are left out when they’re off
  return [read === undefined ? `${at} isn’t a field this file has, or its value isn’t valid.` : `${at} can’t be ${short(given)}. The nearest valid value is ${short(read)}.`]
}
const short = (v: unknown) => { const s = JSON.stringify(v); return s.length > 60 ? `${s.slice(0, 57)}…` : s }

function checkFile(place: Place, value: any): string[] {
  if (!isObject(value)) return ['A file is a JSON object, or null to delete it.']
  const out = (REQUIRED[place.collection] ?? []).filter((k) => value[k] === undefined || value[k] === null).map((k) => `“${k}” is missing.`)
  if (place.collection === 'session') {
    if (value.playedOn && !/^\d{4}-\d{2}-\d{2}$/.test(value.playedOn)) out.push('playedOn should be a date like 2027-01-31.')
    if (!Array.isArray(value.party)) out.push('party should be a list.')
    else {
      const seen = new Set<string>()
      value.party.forEach((e: any, i: number) => {
        if (!isObject(e) || typeof e.id !== 'string' || !ID.test(e.id)) return out.push(`party[${i}] needs an id.`)
        if (seen.has(e.id)) out.push(`party lists “${e.id}” twice.`)
        seen.add(e.id)
        if (e.left === true) return
        const missing = WHOLE_SHEET.filter((k) => !isObject(e.sheet) || blank(e.sheet[k]))
        if (missing.length) out.push(`party[${i}] (${e.id}) needs a whole sheet, or "left": true. Missing: ${missing.join(', ')}.`)
      })
    }
  }
  if (place.collection === 'note' && !blank(value.fear) && !(Number.isInteger(value.fear) && value.fear >= 0 && value.fear <= 12)) out.push('fear is a whole number from 0 to 12.')
  return out.length ? out : losses(value, readBack(place, value), '')
}

/** Problems with the campaign as a whole, as the GM sees it and as the party does. */
function campaignProblems(files: Files): string[] {
  const all = campaignOf(files), party = assemble(toRecs(files, 'party'))
  const out = findProblems(all)
  if (!files['party/campaign/self']) out.push('party/campaign/self can’t be deleted.')
  if (!all.sessions.length) out.push('A campaign needs at least one session.')
  for (const s of party.sessions) {
    if (!party.branches.some((b) => b.id === s.branch)) out.push(`“${s.title}” is in party, so its branch has to be there too (party/branch/${s.branch}).`)
    if (s.parent && !party.sessions.some((x) => x.id === s.parent)) out.push(`“${s.title}” is in party, so the session before it has to be there too (party/session/${s.parent}).`)
  }
  for (const n of all.notes) if (n.id.startsWith('session.') && !all.sessions.some((s) => s.id === n.id.slice(8))) out.push(`gm/note/${n.id} is for a session that doesn’t exist.`)
  const known = (id: string) => all.sessions.some((s) => s.id === id)
  for (const s of all.scenes) if (!known(s.session)) out.push(`gm/scene/${s.id} is for a session that doesn’t exist (“${s.session}”).`)
  for (const [kind, recs] of [['prep', all.preps], ['play', all.plays], ['note/rehearsal', all.reviews]] as const) for (const r of recs) if (!known(r.id)) out.push(`gm/${kind}${kind.includes('/') ? '.' : '/'}${r.id} is for a session that doesn’t exist. Its id should be the session’s.`)
  return [...new Set([...out, ...sceneProblems(all.scenes, all.preps)])]
}

export class CampaignFiles {
  /** What was last read or written here, to notice when something else has changed a file since. */
  private seen = new Map<string, string>()
  private chain: Promise<unknown> = Promise.resolve()
  constructor(private store: CampaignStore) {}
  private get backend(): Backend { return this.store.backend }

  private async load(): Promise<Files> {
    if (!this.backend.canEdit) throw new Error('Only the GM can open a campaign’s files.')
    await this.store.flush()
    if (this.store.save === 'failed') throw new Error(`Some earlier changes haven’t been saved: ${this.store.saveError} Choose “Try again” beside the chart first.`)
    const { party, gm = [] } = await this.backend.load()
    const out: Files = {}
    for (const [scope, recs] of [['party', party], ['gm', gm]] as const)
      for (const c of KINDS[scope]) for (const r of recs.filter((x) => x.collection === c && !(c === 'note' && x.id.startsWith('before.'))).sort((a, b) => (a.id < b.id ? -1 : 1))) {
        const { $type: _, ...value } = r.value ?? {}
        out[`${scope}/${c}/${r.id}`] = value
      }
    return out
  }

  /** Every file, with a few words on what it is. */
  async list(): Promise<{ path: string; about: string }[]> {
    const files = await this.load()
    const title = (id: string) => (files[`party/session/${id}`] ?? files[`gm/session/${id}`])?.title ?? id
    return Object.entries(files).map(([path, v]) => {
      const [, kind, id] = path.split('/')
      const about = kind === 'campaign' ? 'Name and pitch' : kind === 'branch' ? `Branch: ${v.name}` : kind === 'invite' ? `Invite: ${v.label || 'unnamed'}`
        : kind === 'scene' ? `Scene ${(v.order ?? 0) + 1} of ${title(v.session)}: ${v.title}` : kind === 'prep' ? `What the scenes of ${title(id)} share` : kind === 'play' ? `How ${title(id)} went at the table`
        : kind === 'session' ? `Session: ${v.title}` : id === 'campaign' ? 'GM notes on the whole campaign' : id.startsWith('session.') ? `GM notes on ${title(id.slice(8))}` : id.startsWith('rehearsal.') ? `Notes from rehearsing ${title(id.slice(10))}` : `GM notes on the character ${id.slice(10)}`
      return { path, about }
    })
  }

  /** The files at these paths, or under them: `read('party/session')`. Everything, if none are given. */
  async read(...paths: string[]): Promise<Files> {
    const files = await this.load()
    const wanted = paths.map((p) => p.replace(/^\/+|\/+$/g, '')).filter(Boolean)
    const missing = wanted.filter((w) => !Object.keys(files).some((p) => p === w || p.startsWith(w + '/')))
    if (missing.length) throw new Error(`There’s nothing at ${missing.join(' or ')}.`)
    const out = Object.fromEntries(Object.entries(files).filter(([p]) => !wanted.length || wanted.some((w) => p === w || p.startsWith(w + '/'))))
    for (const [p, v] of Object.entries(out)) this.seen.set(p, canon(v))
    return out
  }

  /** Saves the files given and leaves the rest alone. Nothing is saved unless all of it can be. */
  write(changes: Files | string): Promise<Written> {
    const job = this.chain.then(() => this.save(changes))
    this.chain = job.catch(() => {})
    return job
  }

  private async save(given: Files | string): Promise<Written> {
    let changes: any = given
    if (typeof given === 'string') try { changes = JSON.parse(given) } catch (e) { throw new Error(`That isn’t valid JSON. ${(e as Error).message}`) }
    if (!isObject(changes) || !Object.keys(changes).length) throw new Error('Give an object of paths and contents, like { "party/session/session-1": { … } }.')
    changes = JSON.parse(JSON.stringify(changes))

    const now = await this.load()
    const next = { ...now }
    const errors: string[] = []
    const places = new Map<string, Place>()
    for (const [path, value] of Object.entries<any>(changes)) {
      if (isObject(value)) delete value.$type
      try { places.set(path, parsePath(path)) } catch (e) { errors.push(`${path}: ${(e as Error).message}`); continue }
      const was = now[path] && canon(now[path]), same = value !== null && was === canon(value)
      if (was && !same && this.seen.get(path) !== was) errors.push(`${path}: ${this.seen.has(path) ? 'this has changed since you read it. Read it again, then make your change to the new version.' : 'read this file before changing it.'}`)
      if (!was && this.seen.has(path)) { if (value !== null) errors.push(`${path}: this has been deleted since you read it. Write it again if you meant to bring it back.`); this.seen.delete(path) }
      if (value === null) { if (was) delete next[path]; else errors.push(`${path}: there’s no such file to delete.`) }
      else if (!same) { errors.push(...checkFile(places.get(path)!, value).map((m) => `${path}: ${m}`)); next[path] = value }
    }
    if (!errors.length) {
      for (const [path, { scope, collection, id }] of places) {
        const twin = `${scope === 'party' ? 'gm' : 'party'}/${collection}/${id}`
        if (next[path] && next[twin]) errors.push(`${path}: this is also at ${twin}. To move it, set ${twin} to null in the same write.`)
        if (next[path] && collection === 'note' && id.startsWith('character.') && !campaignOf(next).sessions.some((s) => s.party.some((e) => e.id === id.slice(10)))) errors.push(`${path}: there’s no character with that id.`)
      }
      // Anything already wrong stays fixable one step at a time: only new problems count.
      const before = new Set(campaignProblems(now))
      errors.push(...campaignProblems(next).filter((p) => !before.has(p)))
    }
    if (errors.length) throw new Error(`Nothing was saved.\n${[...new Set(errors)].map((e) => `- ${e}`).join('\n')}`)

    const paths = [...places.keys()].sort((a, b) => ORDER.indexOf(places.get(a)!.collection) - ORDER.indexOf(places.get(b)!.collection))
    const out: Written = { saved: [], deleted: [], unchanged: [], undo: {} }
    const saves = paths.filter((p) => changes[p] !== null && canon(now[p]) !== canon(changes[p])), deletes = paths.filter((p) => changes[p] === null).reverse()
    out.unchanged = paths.filter((p) => !saves.includes(p) && !deletes.includes(p))
    try {
      // Deletes come last, so an interrupted move leaves a spare copy and never a missing one.
      for (const p of saves) {
        const { scope, collection, id } = places.get(p)!
        await this.backend.put(scope, collection, id, changes[p])
        this.seen.set(p, canon(changes[p])); out.saved.push(p); out.undo[p] = now[p] ?? null
      }
      for (const p of deletes) {
        const { scope, collection, id } = places.get(p)!
        await this.backend.remove(scope, collection, id)
        this.seen.delete(p); out.deleted.push(p); out.undo[p] = now[p]
      }
    } catch (e) {
      const done = [...out.saved, ...out.deleted]
      throw new Error(`Saving stopped part way. ${describeError(e)}\n- Done: ${done.join(', ') || 'nothing'}\n- Not done: ${[...saves, ...deletes].filter((p) => !done.includes(p)).join(', ')}\nRead the files again before going on.`)
    } finally { await this.store.load() }
    return out
  }
}
