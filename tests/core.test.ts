import { describe, expect, it } from 'vitest'
import { changesFrom, fromBundle, readFile, toBundle } from '../src/core/bundle'
import { branchSessions, chartRows, findProblems, headOf, partyAt, shareProblem, withoutCharacter, withSheet } from '../src/core/history'
import { pack, packCharacter, unpack, unpackCharacter } from '../src/core/links'
import { emptySheet, normalizeSheet, slugId, type Campaign, type Session, type Sheet } from '../src/core/model'
import { sheetGaps, statsFor } from '../src/core/rules'
import { CampaignStore, createCampaign } from '../src/core/store'
import type { Backend, Rec, Scope } from '../src/core/backend'

const sheet = (name: string, over: Partial<Sheet> = {}): Sheet => ({ ...emptySheet(), name, ...over })
const session = (id: string, branch: string, parent?: string, over: Partial<Session> = {}): Session =>
  ({ id, branch, parent, title: id, status: 'played', summary: '', party: [], shared: true, ...over })
const campaign = (): Campaign => ({
  profile: { name: 'Test', pitch: '', createdAt: '' }, notes: [], invites: [],
  branches: [{ id: 'main', name: 'Main', kind: 'main' }, { id: 'xmas', name: 'Xmas', kind: 'oneshot' }],
  sessions: [
    session('s0', 'main', undefined, { party: [{ id: 'violet', sheet: sheet('Violet') }, { id: 'mags', sheet: sheet('Mags') }] }),
    session('s1', 'main', 's0', { party: [{ id: 'mags', left: true }] }),
    session('s2', 'main', 's1', { party: [{ id: 'violet', sheet: sheet('Violet', { level: 2 }) }] }),
    session('x1', 'xmas', 's1', { party: [{ id: 'oda', sheet: sheet('Oda') }] }),
  ],
})

describe('history', () => {
  const c = campaign()
  const names = (id: string) => partyAt(c.sessions, id).map((m) => `${m.sheet.name}${m.sheet.level}`)
  it('carries sheets forward until they change or someone leaves', () => {
    expect(names('s0')).toEqual(['Violet1', 'Mags1'])
    expect(names('s1')).toEqual(['Violet1'])
    expect(names('s2')).toEqual(['Violet2'])
  })
  it('keeps a fork and the main line from affecting each other', () => {
    expect(names('x1')).toEqual(['Violet1', 'Oda1'])
    expect(names('s2')).not.toContain('Oda1')
  })
  it('finds the end of a branch', () => {
    expect(headOf(c.sessions, 'main')?.id).toBe('s2')
    expect(branchSessions(c.sessions, 'main').map((s) => s.id)).toEqual(['s0', 's1', 's2'])
  })
  it('lays a fork beside the session it left from', () => {
    expect(chartRows(c).map((r) => [r.session.id, r.lane, r.number])).toEqual([['s0', 0, 0], ['s1', 0, 1], ['x1', 1, 1], ['s2', 0, 2]])
  })
  it('will not share a session the party could not follow', () => {
    const hidden = c.sessions.map((s) => (s.id === 's1' || s.id === 's2' ? { ...s, shared: false } : s))
    expect(shareProblem(hidden, hidden[2], true)).toMatch(/Share “s1” first/)
    expect(shareProblem(c.sessions, c.sessions[1], false)).toMatch(/Hide that one first/)
  })
  it('removes a character from here on without touching earlier sessions', () => {
    expect(withoutCharacter(c.sessions, c.sessions[2], 'violet').party).toEqual([{ id: 'violet', left: true }])
    const added = withSheet(c.sessions[2], 'new', sheet('New'))
    expect(withoutCharacter(c.sessions, added, 'new').party.some((e) => e.id === 'new')).toBe(false)
  })
  it('spots loops and missing parents', () => {
    expect(findProblems(c)).toEqual([])
    expect(findProblems({ ...c, sessions: [session('a', 'main', 'b'), session('b', 'main', 'a')] }).join()).toMatch(/follows on from itself/)
    expect(findProblems({ ...c, sessions: [session('a', 'main', 'gone')] }).join()).toMatch(/isn't in the file/)
  })
})

describe('rules', () => {
  it('matches the sheets already worked out by hand', () => {
    const pick = (s: Sheet) => { const { evasion, hp, stress, armor, major, severe } = statsFor(s); return [evasion, hp, stress, armor, major, severe] }
    expect(pick(sheet('Oda', { class: 'Seraph', ancestry: 'Dwarf', armor: 'Chainmail Armor', secondary: 'Round Shield' }))).toEqual([8, 7, 6, 5, 8, 16])
    expect(pick(sheet('Philippa', { class: 'Bard', ancestry: 'Ribbet', armor: 'Gambeson Armor' }))).toEqual([11, 5, 6, 3, 6, 12])
    expect(pick(sheet('Mabel', { class: 'Warrior', ancestry: 'Halfling', armor: 'Leather Armor', secondary: 'Round Shield' }))).toEqual([11, 6, 6, 4, 7, 14])
    // Galapa shell, Stalwart and full plate all at once.
    expect(pick(sheet('Viller', { class: 'Guardian', subclass: 'Stalwart', ancestry: 'Galapa', armor: 'Full Plate Armor' }))).toEqual([7, 7, 6, 4, 11, 20])
  })
  it('lets homebrew characters set their own numbers', () => {
    expect(statsFor(sheet('Batman', { fixed: { evasion: 12, major: 5, severe: 10, armor: 0 } }))).toMatchObject({ evasion: 12, major: 5, severe: 10, armor: 0, hp: 6 })
  })
  it('flags what a level 1 sheet is missing', () => {
    expect(sheetGaps(sheet('A', { class: 'Ranger', primary: 'Glowing Rings' })).join()).toMatch(/No subclass.*Glowing Rings is magical/)
  })
})

describe('links', () => {
  it('survives a round trip, accents and all', async () => {
    const s = normalizeSheet(sheet('Zoë “Spark” 龍', { background: [{ question: 'q', answer: 'x'.repeat(5000) }] }))
    const link = await packCharacter({ did: 'did:plc:a', key: 'k', invite: 'i', sheet: s })
    expect((await unpackCharacter(link)).sheet).toEqual(s)
    expect(link).toMatch(/^[\w-]+$/)
  })
  it('explains a link that was cut short', async () => {
    await expect(unpack((await pack({ a: 'hello there' })).slice(0, 8))).rejects.toThrow(/incomplete/)
  })
  it('refuses a link that unpacks into something huge', async () => {
    await expect(unpack(await pack('a'.repeat(3_000_000)))).rejects.toThrow()
  })
  it('tames hostile sheets', () => {
    const s = normalizeSheet({ name: { a: 1 }, level: 1e9, traits: { agility: 'x' }, cards: 'nope', playerDid: 'javascript:alert(1)', marks: { hp: -5 } })
    expect(s).toMatchObject({ name: 'Unnamed', level: 10, traits: { agility: 0 }, cards: [], marks: { hp: 0 } })
    expect(s.playerDid).toBeUndefined()
  })
  it('gives clashing names different ids', () => expect(slugId("Nature's Tongue", ['natures-tongue'])).toBe('natures-tongue-2'))
})

describe('campaign files', () => {
  it('round trips with no changes to report', () => {
    const c = { ...campaign(), notes: [{ id: 'session.s1', body: 'secret', fear: 3 }, { id: 'character.violet', body: 'hm' }] }
    expect(changesFrom(c, fromBundle(JSON.parse(JSON.stringify(toBundle(c)))))).toEqual([])
  })
  it('reports only what changed, and never deletes', () => {
    const c = campaign(), b: any = JSON.parse(JSON.stringify(toBundle(c)))
    b.sessions = b.sessions.filter((s: any) => s.id !== 'x1')
    b.sessions[1].summary = 'New'
    expect(changesFrom(c, fromBundle(b)).map((x) => [x.kind, x.label, x.detail])).toEqual([['session', 's1', 'summary']])
  })
  it('hides a session unless the file says it is shared', () => {
    const b: any = toBundle(campaign()); b.sessions = [{ id: 'a', branch: 'main', title: 'A' }]
    expect(fromBundle(b).sessions[0].shared).toBe(false)
  })
  it('refuses a partial sheet instead of wiping the character', () => {
    const b: any = JSON.parse(JSON.stringify(toBundle(campaign())))
    b.sessions.find((s: any) => s.id === 's2').party = [{ id: 'violet', sheet: { level: 3 } }]
    expect(() => fromBundle(b)).toThrow(/“violet” in “s2” is incomplete/)
  })
  it('exports sessions in story order', () => {
    const c = campaign(); c.sessions.reverse()
    expect(toBundle(c).sessions.map((s) => s.id)).toEqual(['s0', 's1', 'x1', 's2'])
  })
  it('reads Heartforge ids', () => {
    const r = readFile(JSON.stringify({ app: 'heartforge', identity: { name: 'Y' }, build: { classId: 'druid', subclassId: 'warden-renewal', ancestryId: 'drakona', communityId: 'wanderborne' }, equipment: { primaryId: 'greatstaff', armorId: 'full-plate' }, cards: ['natures-tongue', 'vicious-entangle'], experiences: [{ name: 'G.O.A.Tâ€™D', mod: 2 }] }))
    expect(r.type === 'characters' && r.sheets[0]).toMatchObject({ class: 'Druid', subclass: 'Warden of Renewal', primary: 'Greatstaff', armor: 'Full Plate Armor', cards: ["Nature's Tongue", 'Vicious Entangle'], experiences: [{ name: 'G.O.A.T’D', bonus: 2 }] })
  })
  it('says what it can read when handed something else', () => expect(() => readFile('{"a":1}')).toThrow(/It reads campaign files/))
})

class Memory implements Backend {
  did = 'x'; key = 'k'; canEdit = true
  data = new Map<string, Rec>(); log: string[] = []; fail = false
  async load() { const of = (s: string) => [...this.data].filter(([k]) => k.startsWith(s)).map(([, v]) => v); return { party: of('party'), gm: of('gm') } }
  async put(s: Scope, collection: any, id: string, value: object) { if (this.fail) throw new Error('down'); this.log.push(`put ${s}/${collection}/${id}`); this.data.set(`${s}/${collection}/${id}`, { collection, id, value: JSON.parse(JSON.stringify(value)) }) }
  async remove(s: Scope, c: any, id: string) { this.log.push(`del ${s}/${c}/${id}`); this.data.delete(`${s}/${c}/${id}`) }
}

describe('store', () => {
  const secret = () => { const c = campaign(); c.sessions[3] = { ...c.sessions[3], shared: false }; c.notes = [{ id: 'session.s1', body: 'the diamond is cursed' }]; return c }
  it('keeps everything private out of the party space', async () => {
    const m = new Memory(); await createCampaign(m, secret())
    const party = JSON.stringify((await m.load()).party)
    expect(party).not.toMatch(/cursed|Oda|Xmas/)
    expect(party).toMatch(/Violet/)
  })
  it('moves a session, and its branch, when it is shared and hidden again', async () => {
    const m = new Memory(); await createCampaign(m, secret())
    const st = new CampaignStore(m); await st.load()
    st.share('x1', true); await st.flush()
    expect([...m.data.keys()].filter((k) => /x1|xmas/.test(k)).sort()).toEqual(['party/branch/xmas', 'party/session/x1'])
    expect(m.log.lastIndexOf('put party/session/x1')).toBeLessThan(m.log.lastIndexOf('del gm/session/x1'))
    st.share('x1', false); await st.flush()
    expect([...m.data.keys()].filter((k) => /x1|xmas/.test(k)).sort()).toEqual(['gm/branch/xmas', 'gm/session/x1'])
  })
  it('reloads to exactly what was saved', async () => {
    const m = new Memory(), c = secret(); await createCampaign(m, c)
    const st = new CampaignStore(m); await st.load()
    expect(changesFrom(st.campaign!, c)).toEqual([])
    expect(st.campaign!.branches.map((b) => b.id)).toEqual(['main', 'xmas'])
  })
  it('keeps a failed save and can retry it', async () => {
    const m = new Memory(); await createCampaign(m, secret())
    const st = new CampaignStore(m); await st.load()
    m.fail = true; st.setSession({ ...st.campaign!.sessions.find((s) => s.id === 's1')!, summary: 'kept' }); await st.flush()
    expect(st.save).toBe('failed')
    m.fail = false; st.retry(); await st.flush()
    expect(st.save).toBe('saved')
    expect(m.data.get('party/session/s1')!.value.summary).toBe('kept')
  })
})
