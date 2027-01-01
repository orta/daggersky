import { describe, expect, it } from 'vitest'
import type { Backend, Rec, Scope } from '../src/core/backend'
import { fromBundle, toBundle } from '../src/core/bundle'
import { CampaignFiles } from '../src/core/files'
import { hasRevision, planChanges, planOf } from '../src/core/rehearsal'
import { CampaignStore } from '../src/core/store'

class Memory implements Backend {
  did = 'local'; key = 'k'; canEdit = true
  recs: Record<Scope, Map<string, Rec>> = { party: new Map(), gm: new Map() }
  async load() { return structuredClone({ party: [...this.recs.party.values()], gm: [...this.recs.gm.values()] }) }
  async put(s: Scope, collection: any, id: string, value: object) { this.recs[s].set(`${collection}/${id}`, { collection, id, value: JSON.parse(JSON.stringify(value)) }) }
  async remove(s: Scope, c: any, id: string) { this.recs[s].delete(`${c}/${id}`) }
}
async function rehearsed() {
  const m = new Memory()
  await m.put('party', 'campaign', 'self', { name: 'The Long Road', pitch: '', createdAt: '2027-01-01T00:00:00Z' })
  await m.put('party', 'branch', 'main', { name: 'Main', kind: 'main' })
  await m.put('gm', 'branch', 'side', { name: 'Side', kind: 'oneshot' })
  await m.put('party', 'session', 's0', { branch: 'main', title: 'Zero', status: 'played', summary: '', party: [] })
  await m.put('gm', 'session', 's1', { branch: 'main', parent: 's0', title: 'One', status: 'planned', summary: '', party: [] })
  await m.put('gm', 'prep', 's1', { secret: 'The mayor did it.', cast: [{ id: 'bess', name: 'Bess', lines: [] }] })
  await m.put('gm', 'scene', 'a', { session: 's1', order: 0, title: 'The inn', read: 'A very long speech.', beats: ['Rain', 'A knock'], cast: ['bess'] })
  await m.put('gm', 'scene', 'b', { session: 's1', order: 1, title: 'The road' })
  const store = new CampaignStore(m); await store.load()
  const plan = () => planOf(store.campaign!, 's1'), review = () => store.campaign!.reviews.find((r) => r.id === 's1')
  store.setReview({ id: 's1', body: '', remarks: [{ id: 'n1', scene: 'a', about: 'Read aloud', quote: 'A very long speech.', text: 'Too long.' }, { id: 'n2', text: 'Needs a fight.' }] }, 0)
  await store.flush()
  return { m, store, plan, review, files: new CampaignFiles(store) }
}
async function revised() {
  const x = await rehearsed()
  x.store.setReview({ ...x.review()!, sentAt: '2027-01-02T00:00:00Z', before: x.plan() }, 0); await x.store.flush(); await x.store.load()
  const r = await x.files.read('gm/note/rehearsal.s1', 'gm/scene', 'gm/prep/s1')
  const note = r['gm/note/rehearsal.s1']
  note.body = 'Shorter, with a fight.'; note.remarks[0].reply = 'Cut to one line.'
  const went = () => x.files.write({ 'gm/scene/a': { ...r['gm/scene/a'], read: 'Rain on the roof.' }, 'gm/scene/b': null, 'gm/scene/c': { session: 's1', order: 1, title: 'Ambush', mode: 'battle' }, 'gm/prep/s1': { ...r['gm/prep/s1'], secret: 'The mayor’s wife did it.' }, 'gm/note/rehearsal.s1': note })
  return { ...x, went }
}

describe('rehearsing', () => {
  it('keeps notes where players can’t see them, and out of the ordinary notes', async () => {
    const { m, store } = await rehearsed()
    expect(JSON.stringify([...m.recs.party.values()])).not.toContain('Too long')
    expect(store.campaign!.notes).toEqual([])
    expect(store.campaign!.reviews[0].remarks).toHaveLength(2)
  })
  it('hands over notes, and sees what came back', async () => {
    const { plan, review, files, went } = await revised()
    expect(hasRevision(review(), plan())).toBe(false)
    expect((await files.list()).map((f) => f.path).filter((p) => p.includes('/note/'))).toEqual(['gm/note/rehearsal.s1']) // the earlier version isn't there to trip over
    expect((await went()).saved).toHaveLength(4)
    expect(hasRevision(review(), plan())).toBe(true)
    expect(review()!.remarks.map((r) => r.reply)).toEqual(['Cut to one line.', undefined])
    expect(planChanges(review()!.before!, plan()).map((c) => [c.title, c.what, c.parts.map((p) => p.label)])).toEqual([
      ['The inn', 'changed', ['Read aloud']], ['Ambush', 'new', ['Title', 'Starts as']], ['The road', 'gone', []], ['Shared by every scene', 'changed', ['The secret']],
    ])
  })
  it('puts the old version back exactly', async () => {
    const { store, plan, review, went } = await revised(), old = JSON.stringify(plan())
    await went(); store.restorePlan('s1', review()!.before!); store.setReview({ ...review()!, before: undefined, sentAt: undefined }, 0)
    await store.flush(); await store.load()
    expect(JSON.stringify(plan())).toBe(old)
    expect([review()!.before, review()!.remarks.length]).toEqual([undefined, 2])
  })
  it('refuses a reply to notes that have changed since they were read', async () => {
    const { store, review, went } = await revised()
    store.setReview({ ...review()!, remarks: [...review()!.remarks, { id: 'n3', text: 'One more.' }] }, 0); await store.flush()
    await expect(went()).rejects.toThrow(/changed since you read it/)
  })
  it('leaves nothing behind', async () => {
    const { m, store, review } = await revised()
    store.setReview({ id: 's1', body: '', remarks: [] }, 0); await store.flush()
    expect([...m.recs.gm.keys()].filter((k) => k.startsWith('note/'))).toEqual([])
    store.setReview({ ...review()!, remarks: [{ id: 'x', text: 'y' }], before: planOf(store.campaign!, 's1') }, 0); store.removeSession('s1'); await store.flush()
    expect([...m.recs.gm.keys()]).toEqual(['branch/side'])
  })
  it('goes in and out of a campaign file', async () => {
    const { store } = await rehearsed()
    expect(fromBundle(JSON.parse(JSON.stringify(toBundle(store.campaign!)))).reviews).toEqual(store.campaign!.reviews)
  })
  it('notices scenes that only swapped places', async () => {
    const { plan } = await rehearsed(), p = plan()
    expect(planChanges(p, { ...p, scenes: [p.scenes[1], p.scenes[0]] }).map((c) => c.what)).toEqual(['moved', 'moved'])
    expect(planChanges(p, p)).toEqual([])
  })
})
