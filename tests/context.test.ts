import { writeFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { Backend, Rec, Scope } from '../src/core/backend'
import { changesFrom, fromBundle, toBundle } from '../src/core/bundle'
import { contextFile, EXAMPLES, SCENES } from '../src/core/context'
import { CampaignFiles } from '../src/core/files'
import { emptySheet } from '../src/core/model'
import { CampaignStore } from '../src/core/store'

class Memory implements Backend {
  did = 'local'; key = 'k'; canEdit = true
  recs: Record<Scope, Map<string, Rec>> = { party: new Map(), gm: new Map() }
  async load() { return structuredClone({ party: [...this.recs.party.values()], gm: [...this.recs.gm.values()] }) }
  async put(s: Scope, collection: any, id: string, value: object) { this.recs[s].set(`${collection}/${id}`, { collection, id, value: structuredClone(value) }) }
  async remove(s: Scope, c: any, id: string) { this.recs[s].delete(`${c}/${id}`) }
}
async function campaign() {
  const m = new Memory()
  await m.put('party', 'campaign', 'self', { name: 'The Long Road', pitch: '', createdAt: '2027-01-01T00:00:00Z' })
  await m.put('party', 'branch', 'main', { name: 'Main', kind: 'main' })
  await m.put('party', 'session', 'session-1', { branch: 'main', title: 'One', status: 'played', summary: '', party: [{ id: 'violet', sheet: { ...emptySheet(), name: 'Violet' } }] })
  const store = new CampaignStore(m); await store.load()
  return { m, store, files: new CampaignFiles(store) }
}

describe('daggersky-context.md', () => {
  const text = contextFile('https://example.com/', [{ name: 'The Long Road', link: 'https://example.com/#/c/did:plc:x/k' }], '1 January 2027')
  it('says where the campaigns are and how every kind of file is written', () => {
    expect(text).toContain('- **The Long Road**: https://example.com/#/c/did:plc:x/k/edit')
    for (const x of ['gm/note/campaign', 'gm/prep/', '## Character sheets', '"traits"', 'daggersky.campaign/1', 'daggersky.scenes/1', 'Foes that aren']) expect(text).toContain(x)
    expect(text).not.toMatch(/undefined|\[object|characterNotes`\.\n\n## Scenes/)
    expect(text.match(/^```/gm)!.length % 2).toBe(0)
    if (process.env.CONTEXT_OUT) writeFileSync(process.env.CONTEXT_OUT, text)
  })
  it('gives examples the site accepts', async () => {
    const { m, files } = await campaign()
    expect((await files.write(EXAMPLES)).saved.sort()).toEqual(Object.keys(EXAMPLES).sort())
    const json = SCENES.slice(SCENES.indexOf('"gm/scene/'), SCENES.lastIndexOf('\n\nFoes that')).replace(/\s\/\/ .*$/gm, '').replace(/\n}\n"gm\/prep/, '\n},\n"gm/prep').replaceAll('session-2', 'heist-1').replace('<character id>', 'violet')
    expect((await files.write(`{${json}}`)).saved).toHaveLength(2)
    expect([...m.recs.party.keys()]).toHaveLength(3) // nothing private ended up where the players can see it
  })
  it('keeps notes on the whole campaign through an export', async () => {
    const { store, files } = await campaign(), before = store.campaign!
    await files.write({ 'gm/note/campaign': { body: 'The mayor did it.' } })
    const back = fromBundle(JSON.parse(JSON.stringify(toBundle(store.campaign!))))
    expect(changesFrom(before, back).map((c) => [c.kind, c.label])).toEqual([['note', 'The whole campaign']])
    expect((await files.list()).find((f) => f.path === 'gm/note/campaign')?.about).toBe('GM notes on the whole campaign')
  })
})
