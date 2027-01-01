// The campaign file: everything in one readable JSON document. It's how campaigns get in
// and out, and how an agent makes changes. The format is described in docs/campaign-file.md.
import { chartRows, findProblems } from './history'
import { cleanId, normalizeSheet, slugId, TRAITS, type Branch, type Campaign, type Note, type Photo, type Session, type Sheet } from './model'
import { cleanPhoto } from './photo'
import { normalizeReview, type Review } from './rehearsal'
import { inOrder, normalizePlay, normalizePrep, normalizeScene, readScenes, sceneProblems, SCENES_FORMAT, type Play, type Prep, type Scene } from './scenes'
import { find, looseKey, srd } from './srd'

export const FORMAT = 'daggersky.campaign/1'

export interface Bundle {
  format: typeof FORMAT
  campaign: { name: string; pitch: string }
  branches: Branch[]
  sessions: (Omit<Session, 'party'> & { notes?: string; fear?: number; party: Session['party']; scenes?: Omit<Scene, 'session' | 'order'>[]; prep?: Omit<Prep, 'id'>; play?: Omit<Play, 'id'>; rehearsal?: Pick<Review, 'body' | 'remarks'> })[]
  /** The GM's notes on the campaign as a whole. */
  campaignNotes?: string
  characterNotes: Record<string, string>
  /** Character id to a small JPEG, as a data: URL. */
  photos?: Record<string, string>
}

function planOf(c: Campaign, id: string) {
  const bare = <T extends { id: string }>(x?: T) => { if (!x) return undefined; const { id: _, ...rest } = x; return rest }
  const scenes = inOrder(c.scenes, id).map(({ session: _s, order: _o, ...x }) => x)
  const review = c.reviews.find((x) => x.id === id && x.remarks.length)
  return { rehearsal: review && { body: review.body, remarks: review.remarks }, scenes: scenes.length ? scenes : undefined, prep: bare(c.preps.find((x) => x.id === id)), play: bare(c.plays.find((x) => x.id === id)) }
}

export function toBundle(c: Campaign): Bundle {
  const note = (id: string) => c.notes.find((n) => n.id === id)
  return {
    format: FORMAT,
    campaign: { name: c.profile.name, pitch: c.profile.pitch },
    branches: c.branches.map(({ id, name, kind }) => ({ id, name, kind })),
    sessions: [...new Set([...chartRows(c).map((r) => r.session), ...c.sessions])].map((s) => ({
      id: s.id, branch: s.branch, parent: s.parent, title: s.title, status: s.status, playedOn: s.playedOn, shared: s.shared,
      summary: s.summary, notes: note(`session.${s.id}`)?.body || undefined, fear: note(`session.${s.id}`)?.fear, party: s.party, ...planOf(c, s.id),
    })),
    campaignNotes: note('campaign')?.body || undefined,
    characterNotes: Object.fromEntries(c.notes.filter((n) => n.id.startsWith('character.') && n.body).map((n) => [n.id.slice(10), n.body])),
    photos: c.photos.length ? Object.fromEntries(c.photos.map((p) => [p.id, p.image])) : undefined,
  }
}

const text = (v: unknown, max = 100_000) => (typeof v === 'string' ? v.slice(0, max) : '')

export function fromBundle(raw: any): Campaign {
  if (raw?.format !== FORMAT) throw new Error('This isn’t a campaign file.')
  const arr = (v: unknown) => (Array.isArray(v) ? v : [])
  const branches: Branch[] = arr(raw.branches).map((b) => ({ id: cleanId(b?.id), name: text(b?.name, 200) || 'Unnamed', kind: b?.kind === 'oneshot' ? 'oneshot' : 'main' }))
  const notes: Note[] = [], scenes: Scene[] = [], preps: Prep[] = [], plays: Play[] = [], reviews: Review[] = []
  const sessions: Session[] = arr(raw.sessions).map((s) => {
    const id = cleanId(s?.id)
    const fear = Number.isInteger(s?.fear) ? Math.min(12, Math.max(0, s.fear)) : undefined
    if (s?.notes || fear !== undefined) notes.push({ id: `session.${id}`, body: text(s?.notes), fear })
    arr(s?.scenes).forEach((x, order) => scenes.push(normalizeScene(cleanId(x?.id, `${id}-scene-${order + 1}`), { ...x, session: id, order })))
    if (s?.prep) preps.push(normalizePrep(id, s.prep))
    if (s?.play) plays.push(normalizePlay(id, s.play))
    if (s?.rehearsal) reviews.push(normalizeReview(id, s.rehearsal))
    return {
      id, branch: cleanId(s?.branch), parent: s?.parent ? cleanId(s.parent) : undefined, title: text(s?.title, 200) || 'Untitled',
      status: s?.status === 'played' ? 'played' : 'planned', playedOn: /^\d{4}-\d{2}-\d{2}$/.test(s?.playedOn) ? s.playedOn : undefined,
      // Hidden unless the file says otherwise, so nothing leaks through a missing field.
      shared: s?.shared === true, summary: text(s?.summary),
      party: arr(s?.party).map((e) => {
        // A sheet replaces the one before it, so a partial one would wipe the rest of the character.
        if (!e?.left && !(e?.sheet?.name && e.sheet.traits && e.sheet.marks)) throw new Error(`The sheet for “${e?.id ?? 'someone'}” in “${s?.title ?? id}” is incomplete. Include the whole sheet, not just what changed.`)
        return e.left ? { id: cleanId(e.id), left: true } : { id: cleanId(e.id), sheet: normalizeSheet(e.sheet) }
      }),
    }
  })
  if (typeof raw.campaignNotes === 'string' && raw.campaignNotes) notes.push({ id: 'campaign', body: text(raw.campaignNotes) })
  for (const [id, body] of Object.entries(raw.characterNotes ?? {})) if (typeof body === 'string' && body) notes.push({ id: `character.${cleanId(id)}`, body: text(body) })
  const photos: Photo[] = Object.entries(raw.photos ?? {}).flatMap(([id, v]) => { const image = cleanPhoto(v); return image ? [{ id: cleanId(id), image, shared: false }] : [] })
  const c: Campaign = {
    profile: { name: text(raw.campaign?.name, 200) || 'Untitled campaign', pitch: text(raw.campaign?.pitch, 4000), createdAt: new Date().toISOString() },
    branches, sessions, notes, invites: [], photos, scenes, preps, plays, reviews,
  }
  const problems = [...findProblems(c), ...sceneProblems(scenes, preps)]
  if (new Set(scenes.map((s) => s.id)).size !== scenes.length) problems.push('Two scenes have the same id.')
  if (!sessions.length) problems.push('There are no sessions in it.')
  if (problems.length) throw new Error(problems.slice(0, 5).join(' '))
  return c
}

export type Change =
  | { kind: 'profile'; label: string; detail: string }
  | { kind: 'branch'; label: string; detail: string; value: Branch }
  | { kind: 'session'; label: string; detail: string; value: Session }
  | { kind: 'note'; label: string; detail: string; value: Note }
  | { kind: 'scene'; label: string; detail: string; value: Scene }
  | { kind: 'prep'; label: string; detail: string; value: Prep }
  | { kind: 'play'; label: string; detail: string; value: Play }
  | { kind: 'review'; label: string; detail: string; value: Review }
  | { kind: 'photo'; label: string; detail: string; value: Photo }

/** JSON with sorted keys, so two records compare equal whatever order they were written in. */
export const canon = (v: unknown): string =>
  JSON.stringify(v, (_, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1))) : x))
const same = (a: unknown, b: unknown) => canon(a) === canon(b)

/** What a file would change. Things missing from the file are left alone, never deleted. */
export function changesFrom(now: Campaign, next: Campaign): Change[] {
  const out: Change[] = []
  if (now.profile.name !== next.profile.name || now.profile.pitch !== next.profile.pitch)
    out.push({ kind: 'profile', label: next.profile.name, detail: 'Campaign name or pitch' })
  for (const b of next.branches) {
    const old = now.branches.find((x) => x.id === b.id)
    if (!old) out.push({ kind: 'branch', label: b.name, detail: b.kind === 'main' ? 'New main line' : 'New one-off', value: b })
    else if (!same(old, b)) out.push({ kind: 'branch', label: b.name, detail: 'Renamed or changed', value: b })
  }
  for (const s of next.sessions) {
    const old = now.sessions.find((x) => x.id === s.id)
    if (!old) { out.push({ kind: 'session', label: s.title, detail: s.shared ? 'New session, visible to the party' : 'New session, hidden from the party', value: s }); continue }
    const what: string[] = []
    if (old.shared !== s.shared) what.push(s.shared ? 'becomes visible to the party' : 'becomes hidden from the party')
    if (old.summary !== s.summary) what.push('summary')
    if (old.title !== s.title) what.push('title')
    if (old.status !== s.status || old.playedOn !== s.playedOn) what.push('date or status')
    if (old.branch !== s.branch || old.parent !== s.parent) what.push('place in the history')
    for (const e of s.party) if (!same(old.party.find((x) => x.id === e.id), e)) what.push(e.sheet?.name ?? `${e.id} leaves`)
    for (const e of old.party) if (!s.party.some((x) => x.id === e.id)) what.push(`${e.sheet?.name ?? e.id} no longer changes here`)
    if (what.length) out.push({ kind: 'session', label: s.title, detail: what.join(', '), value: s })
  }
  for (const n of next.notes) {
    const old = now.notes.find((x) => x.id === n.id)
    if (same(old, n)) continue
    const [type, id] = [n.id.slice(0, n.id.indexOf('.')), n.id.slice(n.id.indexOf('.') + 1)]
    const name = n.id === 'campaign' ? 'The whole campaign' : type === 'session' ? next.sessions.find((s) => s.id === id)?.title
      : next.sessions.flatMap((s) => s.party).find((e) => e.id === id)?.sheet?.name
    out.push({ kind: 'note', label: name ?? id, detail: old ? 'GM notes changed' : 'GM notes added', value: n })
  }
  const titled = (id: string) => next.sessions.find((s) => s.id === id)?.title ?? id
  for (const s of next.scenes) { const old = now.scenes.find((x) => x.id === s.id); if (!same(old, s)) out.push({ kind: 'scene', label: s.title, detail: `${old ? 'Scene changed' : 'New scene'} in ${titled(s.session)}`, value: s }) }
  for (const p of next.preps) { const old = now.preps.find((x) => x.id === p.id); if (!same(old, p)) out.push({ kind: 'prep', label: titled(p.id), detail: old ? 'Prep changed' : 'New prep', value: p }) }
  for (const p of next.plays) { const old = now.plays.find((x) => x.id === p.id); if (!same(old, p)) out.push({ kind: 'play', label: titled(p.id), detail: old ? 'Record of play changed' : 'Record of play', value: p }) }
  for (const r of next.reviews) { const old = now.reviews.find((x) => x.id === r.id); if (!same(old && [old.body, old.remarks], [r.body, r.remarks])) out.push({ kind: 'review', label: titled(r.id), detail: old ? 'Rehearsal notes changed' : 'Rehearsal notes', value: { ...r, sentAt: old?.sentAt } }) }
  for (const p of next.photos) {
    const old = now.photos.find((x) => x.id === p.id)
    const name = [...next.sessions, ...now.sessions].flatMap((x) => x.party).find((e) => e.id === p.id && e.sheet)?.sheet?.name ?? p.id
    if (old?.image !== p.image) out.push({ kind: 'photo', label: name, detail: old ? 'A different photo' : 'A new photo', value: p })
  }
  return out
}

/* ---- Characters from other tools ---- */

const unslug = (id: unknown) => (typeof id === 'string' ? id.split('-').map((w) => w[0]?.toUpperCase() + w.slice(1)).join(' ') : undefined)
const named = <T extends { name: string }>(list: T[], id: unknown) => (typeof id === 'string' && id ? find(list, id)?.name ?? unslug(id) : undefined)
/** Some exports have been through the wrong text encoding. Put the punctuation back. */
const unmangle = (s: string) => s.replace(/â€™/g, '’').replace(/â€˜/g, '‘').replace(/â€œ/g, '“').replace(/â€\u009d|â€/g, '”')

function fromHeartforge(h: any): Sheet {
  const b = h.build ?? {}, e = h.equipment ?? {}, r = h.resources ?? {}, a = h.adjustments ?? {}
  const cls = named(srd.classes, b.classId)
  const qs = find(srd.classes, cls)
  const answers = (list: any, questions: string[] = []) => (Array.isArray(list) ? list : []).map((answer, i) => ({ question: questions[i] ?? '', answer })).filter((x) => x.answer)
  return normalizeSheet({
    name: h.identity?.name, pronouns: h.identity?.pronouns, player: h.identity?.player, concept: h.identity?.concept, description: h.identity?.description,
    level: b.level, class: cls, subclass: named(srd.subclasses, b.subclassId), ancestry: named(srd.ancestries, b.ancestryId),
    ancestry2: b.mixed ? named(srd.ancestries, b.ancestry2Id) : undefined, community: named(srd.communities, b.communityId), traits: h.traits,
    primary: named(srd.weapons, e.primaryId), secondary: named(srd.weapons, e.secondaryId), armor: named(srd.armor, e.armorId),
    inventory: [e.potion, e.classItem, e.inventory].filter(Boolean),
    experiences: (h.experiences ?? []).map((x: any) => ({ name: unmangle(String(x?.name ?? '')), bonus: x?.mod })),
    cards: (h.cards ?? []).map((c: string) => named(srd.cards, c)),
    background: answers(h.background, qs?.background), connections: answers(h.connections, qs?.connections),
    features: h.notes?.public ? [{ name: 'Notes', text: h.notes.public }] : [],
    marks: { hp: r.hpMarked, stress: r.stressMarked, armor: r.armorMarked, hope: r.hope, handfuls: r.gold?.handfuls, bags: r.gold?.bags, chests: r.gold?.chest },
    adjust: { evasion: a.evasion || undefined, hp: a.hpSlots || undefined, stress: a.stressSlots || undefined, armor: a.armorScore || undefined, major: a.major || undefined, severe: a.severe || undefined },
  })
}

function fromPlainBuilder(c: any): Sheet {
  const m = c.characterSheetStatus ?? {}
  return normalizeSheet({
    name: c.name, description: c.description, level: c.level, class: c.class, subclass: c.subclass, ancestry: c.ancestry, community: c.community,
    traits: c.traits, primary: c.primaryWeapon, secondary: c.secondaryWeapon, armor: named(srd.armor, c.armor), inventory: c.inventory,
    experiences: Object.entries(c.experiences ?? {}).map(([name, bonus]) => ({ name, bonus })),
    cards: (c.domainCards ?? []).map((x: string) => x.replace(/^[A-Za-z]+:\s*/, '')),
    // This tool writes a fresh character as all zeroes; rules say 2 Hope and a handful of gold.
    marks: { hp: m.hp, stress: m.stress, armor: m.armor, hope: m.hope || 2, handfuls: m.handfuls || (m.bags ? 0 : 1), bags: m.bags },
  })
}

export type Parsed = { type: 'campaign'; campaign: Campaign } | { type: 'characters'; sheets: Sheet[] } | { type: 'scenes'; scenes: Scene[]; source: string }

/** Work out what a pasted or dropped file is, and read it. */
export function readFile(source: string): Parsed {
  let raw: any
  try { raw = JSON.parse(source.replace(/^\uFEFF/, '').replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, '')) } catch { throw new Error('That isn’t valid JSON. Check the whole file was copied, including the last bracket.') }
  if (raw?.format === FORMAT) return { type: 'campaign', campaign: fromBundle(raw) }
  if (raw?.format === SCENES_FORMAT) return { type: 'scenes', scenes: readScenes(source, 'any', []).scenes, source }
  const sheets = (Array.isArray(raw) ? raw : raw?.app === 'heartforge' && Array.isArray(raw.characters) ? raw.characters : [raw]).slice(0, 50).map((x: any) => {
    if (x?.app === 'heartforge') return fromHeartforge(x)
    if (x?.primaryWeapon !== undefined || x?.domainCards) return fromPlainBuilder(x)
    if (x?.name && x?.traits) return normalizeSheet(x)
    throw new Error('This isn’t a file this site recognises. It reads campaign files, scenes files, Heartforge exports and single character files.')
  })
  return { type: 'characters', sheets }
}

/** Match an incoming character to one already in the party, by name. */
export const matchCharacter = (sheet: Sheet, party: { id: string; sheet: Sheet }[]) => party.find((m) => looseKey(m.sheet.name) === looseKey(sheet.name))
export const idForSheet = (sheet: Sheet, c: Campaign) => slugId(sheet.name, c.sessions.flatMap((s) => s.party.map((e) => e.id)))
export { TRAITS }
