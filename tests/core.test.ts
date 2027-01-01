import { describe, expect, it } from 'vitest'
import { changesFrom, fromBundle, readFile, toBundle } from '../src/core/bundle'
import { CampaignFiles } from '../src/core/files'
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

describe('editing files directly', () => {
  const open = async () => {
    const c = campaign()
    c.sessions[3] = { ...c.sessions[3], shared: false }
    c.notes = [{ id: 'session.s1', body: 'the diamond is cursed', fear: 2 }]
    const m = new Memory(); await createCampaign(m, c)
    const store = new CampaignStore(m); await store.load()
    return { m, store, files: new CampaignFiles(store) }
  }
  const state = (m: Memory) => JSON.stringify([...m.data].sort(([a], [b]) => (a < b ? -1 : 1)))

  it('reads every record, one, or a folder of them', async () => {
    const { files } = await open()
    expect((await files.list()).map((f) => f.path)).toEqual(['party/campaign/self', 'party/branch/main', 'party/session/s0', 'party/session/s1', 'party/session/s2', 'gm/branch/xmas', 'gm/session/x1', 'gm/note/session.s1'])
    expect(await files.read('gm/note/session.s1')).toEqual({ 'gm/note/session.s1': { body: 'the diamond is cursed', fear: 2 } })
    expect(Object.keys(await files.read('party/session'))).toHaveLength(3)
    await expect(files.read('party/session/nope')).rejects.toThrow(/nothing at party\/session\/nope/)
  })
  it('writes back what it read without changing anything', async () => {
    const { m, files } = await open(), before = state(m)
    const r = await files.write(JSON.stringify(await files.read()))
    expect([r.saved, r.deleted, r.unchanged.length]).toEqual([[], [], 8])
    expect(state(m)).toBe(before)
  })
  it('saves a change, shows it on screen, and can undo it', async () => {
    const { m, store, files } = await open(), before = state(m)
    const all = await files.read('party/session/s1')
    const r = await files.write({ 'party/session/s1': { ...all['party/session/s1'], summary: 'New' } })
    expect(r.saved).toEqual(['party/session/s1'])
    expect(store.campaign!.sessions.find((s) => s.id === 's1')!.summary).toBe('New')
    await files.write(r.undo)
    expect(state(m)).toBe(before)
  })
  it('adds a branch and a session together, and undoes both', async () => {
    const { m, files } = await open(), before = state(m)
    const r = await files.write({ 'gm/session/n1': { branch: 'noir', parent: 's2', title: 'Noir', status: 'planned', party: [] }, 'gm/branch/noir': { name: 'Noir', kind: 'oneshot', order: 2 } })
    expect(r.saved).toEqual(['gm/branch/noir', 'gm/session/n1'])
    await files.write(r.undo)
    expect(state(m)).toBe(before)
  })
  it('refuses to replace a file it has not read, or that has changed since', async () => {
    const { m, files } = await open()
    const value = { branch: 'main', parent: 's0', title: 'Mine', status: 'played', party: [] }
    await expect(files.write({ 'party/session/s1': value })).rejects.toThrow(/read this file before/)
    await files.read()
    await m.put('party', 'session', 's1', { ...value, title: 'Edited in another window' })
    await expect(files.write({ 'party/session/s1': value })).rejects.toThrow(/changed since you read it/)
    expect(m.data.get('party/session/s1')!.value.title).toBe('Edited in another window')
  })
  it('saves edits made on screen before reading', async () => {
    const { store, files } = await open()
    store.setSession({ ...store.campaign!.sessions.find((s) => s.id === 's1')!, summary: 'typed just now' })
    expect((await files.read('party/session/s1'))['party/session/s1'].summary).toBe('typed just now')
  })
  it('saves all of it or none of it, and says everything that is wrong', async () => {
    const { m, files } = await open(), before = state(m), all = await files.read()
    const s0 = all['party/session/s0'], s2 = all['party/session/s2']
    const bad = (changes: any) => files.write({ 'party/campaign/self': { name: 'Changed', createdAt: '' }, ...changes }).then(() => 'saved', (e) => e.message)
    expect(await bad({ 'party/session/s2': { ...s2, party: [{ id: 'violet', sheet: { name: 'Violet', level: 3, traits: {}, marks: {} } }] } })).toMatch(/violet\) needs a whole sheet.*Missing: inventory/)
    expect(await bad({ 'party/session/s2': { ...s2, party: [{ id: 'violet', sheet: { ...s2.party[0].sheet, level: 11 } }] } })).toMatch(/party\[0\]\.sheet\.level can’t be 11\. The nearest valid value is 10/)
    expect(await bad({ 'party/session/s2': { ...s2, sumary: 'typo' } })).toMatch(/sumary isn’t a field/)
    expect(await bad({ 'party/session/s2': { ...s2, parent: 'gone' } })).toMatch(/gone/)
    expect(await bad({ 'party/session/s0': null })).toMatch(/follows a session that isn't in the file/)
    expect(await bad({ 'party/note/session.s1': { body: 'x' } })).toMatch(/no such place/)
    expect(await bad({ 'party/session/../x': {} })).toMatch(/no such place/)
    expect(await bad({ 'gm/note/session.s1': { body: 'x', fear: 13 }, 'party/session/s0': { ...s0, status: 'done' } })).toMatch(/fear is a whole number[^]*status can’t be "done"/)
    await expect(files.write('{"a":')).rejects.toThrow(/isn’t valid JSON/)
    await expect(files.write('[]')).rejects.toThrow(/Give an object/)
    expect(state(m)).toBe(before)
  })
  it('will not show the party a session without its branch, or leave it in both places', async () => {
    const { m, files } = await open(), all = await files.read()
    const x1 = all['gm/session/x1'], xmas = all['gm/branch/xmas']
    await expect(files.write({ 'party/session/x1': x1 })).rejects.toThrow(/also at gm\/session\/x1/)
    await expect(files.write({ 'party/session/x1': x1, 'gm/session/x1': null })).rejects.toThrow(/its branch has to be there too \(party\/branch\/xmas\)/)
    await files.write({ 'party/session/x1': x1, 'gm/session/x1': null, 'party/branch/xmas': xmas, 'gm/branch/xmas': null })
    expect([...m.data.keys()].filter((k) => /x1|xmas/.test(k)).sort()).toEqual(['party/branch/xmas', 'party/session/x1'])
    expect(m.log.lastIndexOf('put party/session/x1')).toBeLessThan(m.log.lastIndexOf('del gm/session/x1'))
  })
  it('will not hide a session that a shared one follows', async () => {
    const { files } = await open(), s1 = (await files.read())['party/session/s1']
    await expect(files.write({ 'gm/session/s1': s1, 'party/session/s1': null })).rejects.toThrow(/“s2” is shared, but the session before it isn't/)
  })
  it('says what was saved when the server fails part way', async () => {
    const { m, files } = await open(), all = await files.read()
    const put = m.put.bind(m)
    m.put = async (s, c, id, v) => { if (id === 's1') throw new Error('down'); return put(s, c, id, v) }
    const edit = (p: string) => ({ ...all[p], summary: 'x' })
    await expect(files.write({ 'party/session/s0': edit('party/session/s0'), 'party/session/s1': edit('party/session/s1') })).rejects.toThrow(/part way\. down\n- Done: party\/session\/s0\n- Not done: party\/session\/s1/)
  })
  it('is only for the GM', async () => {
    const { m, files } = await open(); m.canEdit = false
    await expect(files.read()).rejects.toThrow(/Only the GM/)
    await expect(files.write({ 'party/campaign/self': { name: 'x', createdAt: '' } })).rejects.toThrow(/Only the GM/)
  })
  it('does not let a slow refresh undo an edit made while it was loading', async () => {
    const { m, store } = await open()
    const load = m.load.bind(m); let release = () => {}
    m.load = async () => { const old = await load(); await new Promise<void>((r) => { release = r }); return old }
    const refresh = store.load(); await new Promise((r) => setTimeout(r))
    store.setSession({ ...store.campaign!.sessions.find((s) => s.id === 's1')!, summary: 'kept' }); await store.flush()
    release(); await refresh
    expect(store.campaign!.sessions.find((s) => s.id === 's1')!.summary).toBe('kept')
  })
})
