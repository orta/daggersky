import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { CampaignFiles, type Files } from '../core/files'
import { partyAt } from '../core/history'
import { newId, type Campaign, type Session, type Sheet } from '../core/model'
import { hasRevision, joinPrompt, planChanges, planOf, revisePrompt, type PlanChange, type Remark, type Review } from '../core/rehearsal'
import { emptyPrep, inOrder, scenesFromNotes, startPlay, type Play } from '../core/scenes'
import type { CampaignStore } from '../core/store'
import { siteLink } from './App'
import { CopyButton, Dialog, Field, Problem, useTask } from './bits'
import { Marking, type Target } from './Mark'
import { Table } from './Play'

const IDEAS = ['This is too long.', 'I don’t know what to say here.', 'What if they don’t do this?', 'I’d lose my place here.', 'More of this.']

/** The screen a session is run from, for practice. Only the notes left on it are kept. */
export function RehearseView({ store, c, session: s, home, campaign }: { store: CampaignStore; c: Campaign; session: Session; home: string; campaign: string }) {
  const own = inOrder(c.scenes, s.id), prep = c.preps.find((p) => p.id === s.id) ?? emptyPrep(s.id)
  const body = c.notes.find((n) => n.id === `session.${s.id}`)?.body ?? ''
  const scenes = useMemo(() => (own.length ? own : scenesFromNotes(s.id, body)), [c.scenes, s.id, body])
  const review: Review = c.reviews.find((r) => r.id === s.id) ?? { id: s.id, body: '', remarks: [] }
  const back = hasRevision(review, planOf(c, s.id)), waiting = !!review.before && !back

  // Practice marks, never saved. The clock stays off until it's asked for.
  const [play, setPlay] = useState<Play>(() => ({ ...startPlay(s.id, scenes[0].id, Date.now()), since: undefined }))
  const [fear, setFear] = useState(() => Math.min(12, partyAt(c.sessions, s.id).length))
  const [sheets, setSheets] = useState<Record<string, Sheet>>({})
  const [now, setNow] = useState(Date.now)
  const [writing, setWriting] = useState<{ on: Target; existing?: Remark }>()
  const [open, setOpen] = useState(back)
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 5000); return () => clearInterval(t) }, [])
  useEffect(() => { if (back) setOpen(true) }, [back])

  /* An agent in this same browser can use the page directly, and can wait here for notes to be handed over. */
  const [heard, setHeard] = useState(0)
  const near = now - heard < 90_000
  useEffect(() => {
    const files = new CampaignFiles(store)
    const ready = () => { const r = store.campaign!.reviews.find((x) => x.id === s.id); return !!r?.before && !hasRevision(r, planOf(store.campaign!, s.id)) }
    const api = {
      list: () => files.list(), read: (...paths: string[]) => files.read(...paths), write: (changes: Files | string) => files.write(changes),
      /** Waits up to this many seconds for the GM to hand over their notes. Gives back what to do, or null if there's nothing yet. */
      waitForNotes: async (seconds = 20) => {
        for (const end = Date.now() + Math.min(60, Math.max(0, seconds)) * 1000; ; await new Promise((r) => setTimeout(r, 400))) {
          setHeard(Date.now()); setNow(Date.now())
          if (ready()) { await store.flush(); return revisePrompt(s.title, s.id, siteLink(`${campaign}/edit`)) }
          if (Date.now() >= end) return null
        }
      },
    }
    Object.assign(window, { daggersky: api })
    return () => { if ((window as any).daggersky === api) delete (window as any).daggersky }
  }, [store, s.id, s.title])

  const save = (r: Partial<Review>, delay?: number) => store.setReview({ ...(store.campaign!.reviews.find((x) => x.id === s.id) ?? review), ...r }, delay)
  const keep = (on: Target, text: string, existing?: Remark) => {
    const all = store.campaign!.reviews.find((x) => x.id === s.id)?.remarks ?? []
    save({ remarks: existing ? (text ? all.map((x) => (x.id === existing.id ? { ...x, text, reply: text === x.text ? x.reply : undefined } : x)) : all.filter((x) => x.id !== existing.id)) : text ? [...all, { id: newId(), ...on, text }] : all })
  }
  const party = partyAt(c.sessions, s.id).map((m) => (sheets[m.id] ? { ...m, sheet: sheets[m.id] } : m))
  const scene = scenes.find((x) => x.id === play.scene) ?? scenes[0]
  const onScene: Target = { scene: scene.id, about: 'The scene', quote: scene.title }

  const windows = <>
    {writing && <Write {...writing} title={scenes.find((x) => x.id === writing.on.scene)?.title} onSave={(text) => { keep(writing.on, text, writing.existing); setWriting(undefined) }} onClose={() => setWriting(undefined)} />}
    {open && !writing && <Notes {...{ store, c, s, review, back, waiting, near, scenes, campaign, save, keep }} onEdit={(r) => setWriting({ on: r, existing: r })} onClose={() => setOpen(false)} />}
  </>
  return <Marking.Provider value={{ remarks: review.remarks, scene: scene.id, write: (on, existing) => setWriting({ on, existing }) }}>
    <Table {...{ store, c, s, home, prep, scenes, party, fear, play, now }} setFear={(n) => setFear(Math.min(12, Math.max(0, n)))} change={(fn) => setPlay((x) => fn(x))} setSheet={(id, sheet) => setSheets((x) => ({ ...x, [id]: sheet }))}
      rehearsal={{ count: review.remarks.length, state: back ? 'back' : waiting ? 'waiting' : 'writing', near, onNotes: () => setOpen(true), onNote: () => setWriting({ on: onScene }), windows }} />
  </Marking.Provider>
}

function Write({ on, existing, title, onSave, onClose }: { on: Target; existing?: Remark; title?: string; onSave: (text: string) => void; onClose: () => void }) {
  const [text, setText] = useState(existing?.text ?? '')
  const form = useRef<HTMLFormElement>(null)
  useLayoutEffect(() => { const t = form.current?.querySelector('textarea'); t?.focus(); t?.setSelectionRange(t.value.length, t.value.length) }, [])
  return <Dialog title={existing ? 'Your note' : 'Leave a note'} onClose={onClose}>
    <form ref={form} onSubmit={(e) => { e.preventDefault(); if (text.trim()) onSave(text.trim()) }} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && (e.target as Element).tagName === 'TEXTAREA') { e.preventDefault(); if (text.trim()) onSave(text.trim()) } }}>
      <p class="sub">{[title, on.about !== 'The scene' && on.about].filter(Boolean).join(', ') || 'The whole session'}</p>
      {on.quote && on.about !== 'The scene' && <blockquote>{on.quote}</blockquote>}
      <Field label="What should change, or what bothered you?" rows={3} value={text} onInput={setText} max={8000} />
      {!existing && <div class="ideas">{IDEAS.map((x) => <button type="button" onClick={() => { setText((t) => (t.trim() ? `${t.trim()} ${x}` : x)); form.current?.querySelector('textarea')?.focus() }}>{x}</button>)}</div>}
      {existing?.reply && <p><b>Claude:</b> {existing.reply}</p>}
      <div class="actions"><button class="primary" disabled={!text.trim()}>Keep it <kbd>↵</kbd></button>{existing && <button type="button" class="danger" onClick={() => onSave('')}>Delete this note</button>}</div>
    </form>
  </Dialog>
}

interface NotesProps {
  store: CampaignStore; c: Campaign; s: Session; review: Review; back: boolean; waiting: boolean; near: boolean; scenes: { id: string; title: string }[]; campaign: string
  save: (r: Partial<Review>, delay?: number) => void; keep: (on: Target, text: string) => void; onEdit: (r: Remark) => void; onClose: () => void
}
function Notes({ store, c, s, review, back, waiting, near, scenes, campaign, save, keep, onEdit, onClose }: NotesProps) {
  const [more, setMore] = useState('')
  const t = useTask()
  const text = revisePrompt(s.title, s.id, siteLink(`${campaign}/edit`)), changes = review.before ? planChanges(review.before, planOf(c, s.id)) : []
  const titles = [...scenes, ...(review.before?.scenes ?? [])], left = review.remarks.filter((r) => !r.reply)
  const groups = [undefined, ...new Map(titles.map((x) => [x.id, x])).keys(), ...new Set(review.remarks.map((r) => r.scene).filter((id) => id && !titles.some((x) => x.id === id)))].map((id) => ({ id, title: id ? titles.find((x) => x.id === id)?.title ?? 'A scene that’s gone' : 'The whole session', list: review.remarks.filter((r) => r.scene === id) })).filter((g) => g.list.length)

  const handOver = () => t.run(async () => {
    save({ sentAt: new Date().toISOString(), before: planOf(c, s.id), body: '', remarks: review.remarks.map(({ reply: _, ...r }) => r) }, 0)
    await Promise.all([navigator.clipboard?.writeText(text).catch(() => {}), store.flush()])
    if (store.save === 'failed') throw new Error(store.saveError)
  })
  const finish = (r: Partial<Review>) => t.run(async () => { save({ sentAt: undefined, before: undefined, body: '', ...r }, 0); await store.flush(); if (store.save === 'failed') throw new Error(store.saveError); onClose() })
  const goBack = () => { if (confirm('Go back to the version you had before? Claude’s changes will be lost, and your notes will stay.')) { store.restorePlan(s.id, review.before!); finish({ remarks: review.remarks.map(({ reply: _, ...r }) => r) }) } }

  const list = <div class="remarks">{groups.map((g) => <section><h3>{g.title}</h3><ul class="said-list">{g.list.map((r) => <li>
    {r.quote && r.about !== 'The scene' && <p class="sub">{r.about}: “{r.quote.length > 140 ? `${r.quote.slice(0, 140)}…` : r.quote}”</p>}
    <p class="said">{r.text} {!waiting && <button class="plain" onClick={() => onEdit(r)}>Edit</button>}</p>
    {r.reply ? <p class="reply"><b>Claude:</b> {r.reply}</p> : back && <p class="reply none">No answer to this one.</p>}
  </li>)}</ul></section>)}</div>

  return <Dialog title={back ? 'A new version' : waiting ? 'With Claude' : 'Your notes'} wide onClose={onClose}>
    {back ? <>
      {review.body && <p class="lede">{review.body}</p>}
      <p>Look it over, rehearse it if you like, then choose. Until you do, the old version is kept.</p>
      <div class="actions"><button class="primary" disabled={t.busy} onClick={() => finish({ remarks: left })}>Keep the new version</button><button disabled={t.busy} onClick={goBack}>Go back to the old one</button><button onClick={onClose}>Rehearse it first</button></div>
      {left.length > 0 && left.length < review.remarks.length && <p class="hint">Notes without an answer stay here for the next round.</p>}
      {list}
      <section><h3>What changed</h3>{changes.length ? changes.map((x) => <Changed change={x} />) : <p>Nothing in the scenes or the prep.</p>}</section>
    </> : waiting ? <>
      <p>{near ? 'Claude is on this page and has your notes. The new version will open here when it’s ready.' : 'The instructions are copied. Paste them into your chat with Claude, and the new version will open here when it’s ready.'}</p>
      <div class="actions"><CopyButton primary={!near} text={text} label="Copy the instructions again" /><button disabled={t.busy} onClick={() => finish({})}>Take the notes back</button></div>
      <details><summary>See the instructions</summary><pre class="json">{text}</pre></details>
      {list}
    </> : <>
      {review.remarks.length === 0 ? <p>None yet. Go through the scenes as you would at the table, out loud if you can, and press the note button beside anything that trips you up.</p> : list}
      <form onSubmit={(e) => { e.preventDefault(); if (more.trim()) keep({}, more.trim()); setMore('') }}><Field label="Something about the whole session" rows={2} value={more} onInput={setMore} max={8000} /><button disabled={!more.trim()}>Add this note</button></form>
      {!near && <details><summary>Rehearsing in the Claude app?</summary><p>Claude can wait on this page while you go through it, and start as soon as you hand over your notes. Open this page in the app’s browser, sign in there, then paste this into the chat.</p><CopyButton text={joinPrompt(s.title, siteLink(`${campaign}/s/${s.id}/rehearse`))} label="Copy the invitation" /></details>}
      {review.remarks.length > 0 && <div class="actions"><button class="primary" disabled={t.busy || !!more.trim()} onClick={handOver}>{t.busy ? 'Saving…' : `Hand ${review.remarks.length === 1 ? 'this note' : `these ${review.remarks.length} notes`} to Claude`}</button><p class="hint">{near ? 'Claude is on this page, and will start straight away.' : 'This copies instructions to paste into your chat.'} You’ll get to compare versions, and nothing is lost.</p></div>}
    </>}
    <Problem text={t.error} />
  </Dialog>
}

const WHAT = { new: 'New scene', gone: 'Taken out', moved: 'Moved', changed: '' }
function Changed({ change: x }: { change: PlanChange }) {
  return <details class="changed" open={x.what === 'changed'}><summary><strong>{x.title}</strong>{WHAT[x.what] && <span>{WHAT[x.what]}</span>}</summary>
    {x.parts.length > 0 && <dl>{x.parts.map((d) => <div><dt>{d.label}</dt><dd>{x.what !== 'new' && d.gone.map((l) => <del>{l}</del>)}{d.added.map((l) => <ins>{l}</ins>)}</dd></div>)}</dl>}
  </details>
}
