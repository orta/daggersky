import { useState } from 'preact/hooks'
import { slugId, type Campaign, type Session } from '../core/model'
import { emptyPrep, inOrder, MODES, normalizeScene, readScenes, scenesFile, scenesFromNotes, type Mode, type Scene } from '../core/scenes'
import type { CampaignStore } from '../core/store'
import { Dialog, Field, Problem, saveFile, Select, useTask } from './bits'
import { MODE_NAMES } from './Play'

/** The scenes planned for a session, on its page. */
export function SceneList({ store, c, session: s }: { store: CampaignStore; c: Campaign; session: Session }) {
  const scenes = inOrder(c.scenes, s.id), prep = c.preps.find((p) => p.id === s.id)
  const [editing, setEditing] = useState<Scene>()
  const [bringing, setBringing] = useState(false)
  const notes = c.notes.find((n) => n.id === `session.${s.id}`)?.body ?? ''
  const fromNotes = notes.trim() ? scenesFromNotes(s.id, notes) : []
  const total = scenes.reduce((n, x) => n + (x.minutes ?? 0), 0)
  const add = () => setEditing(normalizeScene(slugId(`${s.id}-scene-${scenes.length + 1}`, c.scenes.map((x) => x.id)), { session: s.id, order: (scenes.at(-1)?.order ?? -1) + 1, title: 'New scene' }))
  return <section class="gmnotes scenes">
    <div class="section-head"><h3>Scenes</h3><p>Never shown to players</p><button class="plain" onClick={() => setBringing(true)}>Bring in a file</button>{scenes.length > 0 && <button class="plain" onClick={() => saveFile(`${s.id}-scenes.json`, JSON.stringify(scenesFile(prep ?? emptyPrep(s.id), scenes), null, 2))}>Save a copy</button>}<button class="plain" onClick={add}>Add a scene</button></div>
    {scenes.length === 0 ? <p class="hint">{fromNotes.length > 1 ? 'None yet. Until there are, playing this session makes one from each heading in your notes.' : 'None yet. You can still play the session, or plan scenes here or with an AI agent through “Edit campaign”.'}</p>
      : <><ol>{scenes.map((x) => <li><button onClick={() => setEditing(x)}><strong>{x.title}</strong><span>{[x.part !== x.title && x.part, MODE_NAMES[x.mode], x.minutes && `${x.minutes} min`, x.optional && 'optional'].filter(Boolean).join(', ')}</span></button></li>)}</ol>
        <p class="hint">{[`${scenes.length} ${scenes.length === 1 ? 'scene' : 'scenes'}`, total && `${total} minutes`, prep?.clues.length && `${prep.clues.length} clues`, prep?.cast.length && `${prep.cast.length} people`, prep?.foes.length && `${prep.foes.length} foes`].filter(Boolean).join(', ')}.</p></>}
    {scenes.length === 0 && fromNotes.length > 1 && <div class="actions"><button onClick={() => fromNotes.forEach((x) => store.setScene(x, 0))}>Make {fromNotes.length} scenes from your notes</button></div>}
    {editing && <EditScene key={editing.id} store={store} scene={editing} all={scenes} onClose={() => setEditing(undefined)} />}
    {bringing && <BringIn store={store} c={c} session={s} onClose={() => setBringing(false)} />}
  </section>
}

const lines = (v: string) => v.split('\n').map((x) => x.trim()).filter(Boolean)

function EditScene({ store, scene, all, onClose }: { store: CampaignStore; scene: Scene; all: Scene[]; onClose: () => void }) {
  const [d, setD] = useState({
    title: scene.title, part: scene.part ?? '', mode: scene.mode as string, minutes: String(scene.minutes ?? ''), optional: !!scene.optional, must: scene.must ?? '', read: scene.read ?? '',
    beats: scene.beats.join('\n'), steer: scene.steer.join('\n'), when: scene.moveOn?.when ?? '', say: scene.moveOn?.say ?? '', notes: scene.notes ?? '',
  })
  const set = (k: keyof typeof d) => (v: string) => setD((x) => ({ ...x, [k]: v }))
  const at = all.findIndex((x) => x.id === scene.id), saved = at >= 0
  const swap = (by: number) => { const order = [...all]; const [x] = order.splice(at, 1); order.splice(at + by, 0, x); order.forEach((y, i) => { if (y.order !== i) store.setScene({ ...y, order: i }, 0) }) }
  return <Dialog title={saved ? 'Edit scene' : 'New scene'} wide onClose={onClose}>
    <form onSubmit={(e) => { e.preventDefault(); const now = all.find((x) => x.id === scene.id) ?? scene; store.setScene(normalizeScene(scene.id, { ...now, ...d, minutes: Number(d.minutes) || undefined, beats: lines(d.beats), steer: lines(d.steer), moveOn: { when: d.when, say: d.say } }), 0); onClose() }}>
      <Field label="Title" value={d.title} onInput={set('title')} max={200} />
      <div class="grid3"><Select label="Starts as" value={d.mode} options={MODES.map((m: Mode) => ({ value: m, label: MODE_NAMES[m] }))} onChange={set('mode')} /><Field label="Minutes" type="number" value={d.minutes} onInput={set('minutes')} /><Field label="Act" value={d.part} onInput={set('part')} max={200} placeholder="Act 1" /></div>
      <label class="check"><input type="checkbox" checked={d.optional} onChange={(e) => { const optional = e.currentTarget.checked; setD((x) => ({ ...x, optional })) }} /><span>Optional: can be skipped if time is short</span></label>
      <Field label="What must happen" hint="One sentence. It stays at the top of the screen." rows={2} value={d.must} onInput={set('must')} />
      <Field label="Read aloud" rows={3} value={d.read} onInput={set('read')} />
      <Field label="Beats" hint="One on each line. You can tick them off." rows={4} value={d.beats} onInput={set('beats')} />
      <Field label="How to steer" hint="One on each line." rows={3} value={d.steer} onInput={set('steer')} />
      <div class="grid2"><Field label="Move on when" value={d.when} onInput={set('when')} /><Field label="A line to end on" value={d.say} onInput={set('say')} placeholder="The clock strikes two." /></div>
      <Field label="Notes" rows={3} value={d.notes} onInput={set('notes')} max={100000} />
      <div class="actions"><button class="primary" disabled={!d.title.trim()}>Save scene</button>
        {saved && at > 0 && <button type="button" onClick={() => swap(-1)}>Move earlier</button>}{saved && at < all.length - 1 && <button type="button" onClick={() => swap(1)}>Move later</button>}
        {saved && <button type="button" class="danger" onClick={() => { if (confirm(`Delete the scene “${scene.title}”? This can’t be undone.`)) { store.removeScene(scene.id); onClose() } }}>Delete</button>}</div>
    </form>
    {scene.rolls.length + scene.hooks.length + scene.cast.length + scene.clues.length + scene.foes.length > 0 && <p class="hint">Its rolls, clues, people and foes are kept as they are. To change those, use “Edit campaign”.</p>}
  </Dialog>
}

/** Puts a scenes file into a session, in place of any scenes it had. */
export async function putScenes(store: CampaignStore, c: Campaign, session: string, source: string) {
  const { prep, scenes } = readScenes(source, session, c.scenes)
  for (const x of inOrder(c.scenes, session)) if (!scenes.some((y) => y.id === x.id)) store.removeScene(x.id)
  store.setPrep(prep); scenes.forEach((x) => store.setScene(x, 0))
  await store.flush()
  if (store.save === 'failed') throw new Error(store.saveError)
}

function BringIn({ store, c, session: s, onClose }: { store: CampaignStore; c: Campaign; session: Session; onClose: () => void }) {
  const [text, setText] = useState('')
  const t = useTask(), old = inOrder(c.scenes, s.id)
  const save = () => t.run(async () => { await putScenes(store, c, s.id, text); onClose() })
  return <Dialog title="Bring in scenes" onClose={onClose}>
    <p>Choose a scenes file, or paste one. {old.length > 0 && <strong>It replaces the {old.length} scenes already in “{s.title}”.</strong>}</p>
    <label class="button">Choose a file<input class="sr" type="file" accept=".json,application/json" onChange={async (e) => { const f = e.currentTarget.files?.[0]; if (f) setText(await f.text()) }} /></label>
    <Field label="Or paste it here" rows={6} value={text} onInput={setText} code />
    <Problem text={t.error} />
    <div class="actions"><button class="primary" disabled={t.busy || !text.trim()} onClick={save}>{old.length ? 'Replace the scenes' : 'Add the scenes'}</button></div>
  </Dialog>
}
