import { describe, expect, it } from 'vitest'
import { changesFrom, fromBundle, readFile, toBundle } from '../src/core/bundle'
import { CampaignFiles } from '../src/core/files'
import { branchSessions, chartRows, findProblems, headOf, partyAt, shareProblem, withoutCharacter, withSheet } from '../src/core/history'
import { pack, packCharacter, unpack, unpackCharacter } from '../src/core/links'
import { emptySheet, normalizeSheet, slugId, type Campaign, type Session, type Sheet } from '../src/core/model'
import { fillTraits, keepsakes, sheetGaps, statsFor, usualKit } from '../src/core/rules'
import { srd } from '../src/core/srd'
import { ANCESTRY_CONSTELLATIONS, COMMUNITY_CONSTELLATIONS, CONSTELLATIONS } from '../src/data/constellations'
import { CampaignStore, createCampaign } from '../src/core/store'
import type { Backend, Rec, Scope } from '../src/core/backend'
import { describeShape } from '../src/ui/TraitShape'
import { expressPicks, give, takeBack } from '../src/core/express'
import { BOTH, STORY } from '../src/data/card-uses'
import { GEAR } from '../src/data/gear-constellations'
import { cleanPhoto, cropSquare } from '../src/core/photo'
import { behind, callName, inOrder, normalizePlay, normalizePrep, normalizeScene, readScenes, SCENES_FORMAT, sceneProblems, scenesFile, scenesFromNotes, sceneSeconds, settle, startPlay, totalSeconds, whoIs } from '../src/core/scenes'
import { EVENTS, QUOTES } from '../src/data/experiences'
import { EPITHETS, FIRST, suggestNames, SURNAMES } from '../src/data/names'

const sheet = (name: string, over: Partial<Sheet> = {}): Sheet => ({ ...emptySheet(), name, ...over })
const session = (id: string, branch: string, parent?: string, over: Partial<Session> = {}): Session =>
  ({ id, branch, parent, title: id, status: 'played', summary: '', party: [], shared: true, ...over })
const campaign = (): Campaign => ({
  profile: { name: 'Test', pitch: '', createdAt: '' }, notes: [], invites: [], photos: [], scenes: [], preps: [], plays: [], reviews: [],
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

describe('constellations', () => {
  it.each([['class', srd.classes, CONSTELLATIONS], ['ancestry', srd.ancestries, ANCESTRY_CONSTELLATIONS], ['community', srd.communities, COMMUNITY_CONSTELLATIONS]])('has a whole one for every %s', (_, options, art) => {
    expect(Object.keys(art).sort()).toEqual(options.map((o) => o.name).sort())
    for (const { stars, lines, bright } of Object.values(art)) for (const i of [bright, ...lines.flat()]) expect(stars[i]).toBeDefined()
  })
})

describe('trait shape', () => {
  it('puts a character into words', () => {
    expect(describeShape({ agility: 1, strength: -1, finesse: 1, instinct: 0, presence: 2, knowledge: 0 })).toBe('Magnetic, quick and deft, but easily shoved.')
    expect(describeShape({})).toBe('Unremarkable.')
  })
  it('starts from the class, and keeps anything already chosen', () => {
    expect(fillTraits({}, [0, -1, 1, 0, 2, 1])).toEqual({ agility: 0, strength: -1, finesse: 1, instinct: 0, presence: 2, knowledge: 1 })
    const part = fillTraits({ strength: 2, knowledge: -1 }, [0, -1, 1, 0, 2, 1])
    expect(part).toMatchObject({ strength: 2, knowledge: -1 })
    expect(Object.values(part).sort((a, b) => b - a)).toEqual([2, 1, 1, 0, 0, -1])
  })
})

describe('card uses', () => {
  it('names real cards, each once', () => {
    const all = [...STORY, ...BOTH], names = srd.cards.map((c) => c.name)
    expect(all.filter((n) => !names.includes(n))).toEqual([])
    expect(new Set(all).size).toBe(all.length)
  })
})

describe('name ideas', () => {
  it('has names for everything you can choose', () => {
    for (const [names, options] of [[FIRST, srd.ancestries], [SURNAMES, srd.communities], [EPITHETS, srd.classes]] as const) expect(Object.keys(names).sort()).toEqual(options.map((o) => o.name).sort())
  })
  it('draws on the ancestry, community and class, without repeats', () => {
    for (let i = 0; i < 50; i++) {
      const names = suggestNames({ class: 'Bard', ancestry: 'Orc', community: 'Seaborne' })
      expect(new Set(names).size).toBe(6)
      for (const [j, n] of names.entries()) {
        expect(FIRST.Orc.some((f) => n.startsWith(`${f} `))).toBe(true)
        expect((j % 2 ? EPITHETS.Bard : SURNAMES.Seaborne).some((l) => n.endsWith(` ${l}`))).toBe(true)
      }
    }
    expect(suggestNames({})).toHaveLength(6)
  })
})

describe('experience ideas', () => {
  it('has six whole ones for every community and class', () => {
    for (const [ideas, options] of [[EVENTS, srd.communities], [QUOTES, srd.classes]] as const) {
      expect(Object.keys(ideas).sort()).toEqual(options.map((o) => o.name).sort())
      const all = Object.values(ideas).flat()
      for (const list of Object.values(ideas)) expect(list).toHaveLength(6)
      for (const i of all) expect(i.text.length > 5 && i.helps.length > 5).toBe(true)
      expect(new Set(all.map((i) => i.text)).size).toBe(all.length)
    }
  })
})

describe('express', () => {
  const start = (o: object) => ({ ...emptySheet(), ...o })
  it('finishes any character with nothing left open', () => {
    for (const c of srd.classes) for (const a of srd.ancestries) for (const m of srd.communities) {
      const s = start({ name: 'Test', class: c.name, ancestry: a.name, community: m.name })
      const full = { ...s, ...expressPicks(s) }
      expect(sheetGaps(full)).toEqual([])
      expect(c.subclasses).toContain(full.subclass)
      for (const card of full.cards) expect(srd.cards.find((x) => x.name === card)?.level).toBe(1)
    }
  })
  it('can rely on both subclasses of a class casting with the same trait', () => {
    for (const c of srd.classes) expect(new Set(c.subclasses.map((n) => srd.subclasses.find((s) => s.name === n)!.spellcast)).size).toBe(1)
  })
  it('leaves your own choices alone', () => {
    const s = start({ class: 'Wizard', subclass: 'School of Knowledge', cards: ['Reassurance'], primary: 'Broadsword', experiences: [{ name: 'Mine', bonus: 2 }] })
    const p = expressPicks(s)
    expect(p).not.toHaveProperty('subclass'); expect(p).not.toHaveProperty('primary'); expect(p).not.toHaveProperty('secondary')
    expect(p.cards).toHaveLength(3); expect(p.cards![0]).toBe('Reassurance'); expect(p.experiences![0].name).toBe('Mine')
    expect(expressPicks(emptySheet())).toEqual({})
    const quote = { name: 'Mine', bonus: 2 }
    expect(expressPicks(start({ class: 'Bard', community: 'Seaborne', experiences: [{ name: '', bonus: 2 }, quote] })).experiences).toEqual([{ name: EVENTS.Seaborne[0].text, bonus: 2 }, quote])
  })
  it('can be taken back, apart from what you changed', () => {
    const s = start({ class: 'Bard', cards: ['Enrapture'] }), g = JSON.parse(JSON.stringify(give(s)))
    const full = { ...s, ...g.picks }
    expect(normalizeSheet(takeBack(full, g))).toEqual(normalizeSheet(s))
    expect(takeBack({ ...full, armor: 'Leather Armor' }, g).armor).toBe('Leather Armor')
  })
})

describe('starting kit', () => {
  it('has a whole constellation for every item', () => {
    const items = [...srd.weapons, ...srd.armor].filter((x) => x.tier === 1).map((x) => x.name)
    expect(Object.keys(GEAR).sort()).toEqual(items.sort())
    for (const { stars, lines, bright } of Object.values(GEAR)) for (const i of [bright, ...lines.flat()]) expect(stars[i]).toBeDefined()
  })
  it('gives every class a weapon, armour and two keepsakes to choose from', () => {
    for (const c of srd.classes) {
      const kit = usualKit(c)
      expect(kit.primary && kit.armor).toBeTruthy()
      expect(!!kit.secondary).toBe(!!c.suggested.secondary)
      expect(keepsakes(c)).toHaveLength(2)
    }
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

describe('photos', () => {
  const image = 'data:image/jpeg;base64,/9j/4AAQ', other = 'data:image/jpeg;base64,/9j/4BBB'
  const open = async () => { const m = new Memory(), c = campaign(); c.sessions = c.sessions.map((s) => ({ ...s, shared: false })); await createCampaign(m, c); const s = new CampaignStore(m); await s.load(); return { m, s } }
  const id = campaign().sessions[0].party[0].id
  it('stay hidden until their character has been shared, and go back if that is undone', async () => {
    const { m, s } = await open(), first = s.campaign!.sessions.find((x) => !x.parent)!
    s.setPhoto(id, image); await s.flush()
    expect(m.data.has(`gm/photo/${id}`)).toBe(true); expect(m.data.has(`party/photo/${id}`)).toBe(false)
    s.share(first.id, true); await s.flush(); await s.flush()
    expect(m.data.has(`party/photo/${id}`)).toBe(true); expect(m.data.has(`gm/photo/${id}`)).toBe(false)
    s.share(first.id, false); await s.flush(); await s.flush()
    expect(m.data.has(`party/photo/${id}`)).toBe(false); expect(m.data.has(`gm/photo/${id}`)).toBe(true)
    await s.load(); expect(s.campaign!.photos).toEqual([{ id, image, shared: false }])
    s.setPhoto(id); await s.flush(); expect([...m.data.keys()].filter((k) => k.includes('photo'))).toEqual([])
  })
  it('are in the campaign file, but not in the raw files or the sheets', async () => {
    const { m, s } = await open(); s.setPhoto(id, image); await s.flush()
    const c = fromBundle(JSON.parse(JSON.stringify(toBundle(s.campaign!))))
    expect(c.photos).toEqual([{ id, image, shared: false }]); expect(changesFrom(s.campaign!, c)).toEqual([])
    expect(changesFrom(s.campaign!, { ...c, photos: [{ id, image: other, shared: false }] }).map((x) => x.kind)).toEqual(['photo'])
    expect(JSON.stringify(await new CampaignFiles(s).read())).not.toContain('image/jpeg')
    const copy = new Memory(); await createCampaign(copy, c); expect(copy.data.has(`gm/photo/${id}`)).toBe(true); expect(m.data.size).toBeGreaterThan(0)
  })
  it('only ever hold a small JPEG', () => {
    expect(cleanPhoto(image)).toBe(image)
    for (const bad of ['https://example.com/a.jpg', 'data:image/svg+xml;base64,AAAA', 'data:image/jpeg;base64,AA"onload=', `data:image/jpeg;base64,${'A'.repeat(70_000)}`, 5, null]) expect(cleanPhoto(bad)).toBeUndefined()
  })
  it('crop to a square that stays inside the picture', () => {
    expect(cropSquare(400, 200, { x: 0.5, y: 0.5, zoom: 1 })).toEqual({ side: 200, left: 100, top: 0 })
    expect(cropSquare(400, 200, { x: 0, y: 1, zoom: 2 })).toEqual({ side: 100, left: 0, top: 100 })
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

describe('scenes and play', () => {
  const at = (min: number) => Date.parse('2027-01-01T19:00:00Z') + min * 60_000
  const scene = (id: string, over = {}) => normalizeScene(id, { session: 's2', title: id, minutes: 10, ...over })
  it('makes scenes from ordinary notes', () => {
    const made = scenesFromNotes('s2', 'Bring dice.\n\n## The tavern (25 min)\nA thief.\n\n## Empty\n\n### The fight on the bridge\nRats.\n')
    expect(made.map((s) => [s.title, s.mode, s.minutes])).toEqual([['Before you start', 'story', undefined], ['The tavern', 'story', 25], ['The fight on the bridge', 'battle', undefined]])
    expect(scenesFromNotes('s2', '').map((s) => s.title)).toEqual(['The session'])
    expect(scenesFromNotes('s2', 'Just a line.')[0]).toMatchObject({ title: 'The session', notes: 'Just a line.' })
  })
  it('keeps time for each scene, through a pause and a closed laptop', () => {
    let p = startPlay('s2', 'a', at(0))
    p = { ...settle(p, at(12)), scene: 'b' }
    expect([sceneSeconds(p, 'a', at(15)), sceneSeconds(p, 'b', at(15)), totalSeconds(p, at(15))].map((x) => x / 60)).toEqual([12, 3, 15])
    expect(behind(p, [scene('a'), scene('b')], at(25)) / 60).toBe(5)
    expect(behind(p, [scene('a'), scene('skipped', { optional: true }), scene('b')], at(25)) / 60).toBe(5)
    p = settle(p, at(20), false)
    expect(totalSeconds(p, at(90)) / 60).toBe(20)
    p = settle(p, at(90), true)
    expect(totalSeconds(p, at(95)) / 60).toBe(25)
    expect(totalSeconds(p, at(90 + 60 * 24)) / 60).toBe(20)
  })
  it('finds who a hook is for, and what to call them', () => {
    const party = [{ id: 'oda', sheet: { name: 'Sister Oda Wick' } }, { id: 'x1', sheet: { name: 'Mabel Appleblossom' } }]
    expect([whoIs(party, 'Oda')?.id, whoIs(party, 'Mabel Appleblossom')?.id, whoIs(party, 'x1')?.id, whoIs(party, 'Wren')]).toEqual(['oda', 'x1', 'x1', undefined])
    expect(callName('Sister Oda Wick')).toBe('Oda')
  })
  const file = { format: SCENES_FORMAT, prep: { cast: [{ id: 'bess', name: 'Bess' }] }, scenes: [{ id: 'tavern', title: 'Tavern', cast: ['bess'] }, { title: 'Bridge', mode: 'battle' }] }
  it('reads a scenes file, and refuses one that mentions people who aren’t in it', () => {
    const { prep, scenes } = readScenes(JSON.stringify(file), 's2', [])
    expect(scenes.map((s) => [s.id, s.session, s.order, s.mode])).toEqual([['tavern', 's2', 0, 'story'], ['s2-bridge', 's2', 1, 'battle']])
    expect(readScenes(JSON.stringify(scenesFile(prep, scenes)), 's2', scenes)).toEqual({ prep, scenes })
    expect(readScenes(JSON.stringify(file), 's1', scenes).scenes.every((s) => !scenes.some((x) => x.id === s.id))).toBe(true)
    expect(() => readScenes(JSON.stringify({ ...file, prep: {} }), 's2', [])).toThrow(/mentions the person “bess”/)
    expect(() => readScenes('{}', 's2', [])).toThrow(/isn’t a scenes file/)
    expect(readFile(JSON.stringify(file))).toMatchObject({ type: 'scenes', scenes: scenes.map((s) => ({ title: s.title })) })
    expect(() => readFile(JSON.stringify({ ...file, prep: {} }))).toThrow(/mentions the person “bess”/)
  })
  it('survives the campaign file, and is listed as a change', () => {
    const { prep, scenes } = readScenes(JSON.stringify(file), 's2', [])
    const play = { ...startPlay('s2', 'tavern', at(0)), trackers: { trust: 2 }, clues: ['bell'] }
    const c: Campaign = { ...campaign(), scenes, preps: [prep], plays: [play] }, back = fromBundle(JSON.parse(JSON.stringify(toBundle(c))))
    expect([inOrder(back.scenes, 's2'), back.preps, back.plays]).toEqual([scenes, [prep], [play]])
    expect(changesFrom(c, back)).toEqual([])
    expect(changesFrom(campaign(), c).map((x) => x.kind)).toEqual(['scene', 'scene', 'prep', 'play'])
  })
  it('ignores anything malformed', () => {
    expect(normalizeScene('a', { mode: 'dance', beats: ['x', 3, ''], rolls: [{}, { what: 'y', difficulty: 'hard' }] })).toMatchObject({ mode: 'story', beats: ['x'], rolls: [{ what: 'y' }] })
    expect(normalizePrep('a', { foes: [{ name: 'no id' }], cast: 'none' })).toMatchObject({ foes: [], cast: [] })
    expect(normalizePlay('a', { foes: { k: { hp: 2 } }, modes: { a: 'battle', b: 'x' } })).toMatchObject({ foes: { k: { hp: 2, stress: 0 } }, modes: { a: 'battle' } })
    expect(sceneProblems([scene('a', { foes: [{ foe: 'rat' }] })], [])).toHaveLength(1)
  })
})
