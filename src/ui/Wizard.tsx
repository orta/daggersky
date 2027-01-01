import { useEffect, useRef, useState } from 'preact/hooks'
import { packCharacter, unpackInvite, type InviteLink } from '../core/links'
import { emptySheet, normalizeSheet, type Sheet } from '../core/model'
import { sheetGaps } from '../core/rules'
import { campaignPath, siteLink } from './App'
import { CopyButton, Field, Problem, Prose, saveFile } from './bits'
import { CardFields, ClassFields, GearFields, HeritageFields, PersonFields, StoryFields, TraitFields, type Edit } from './fields'
import { SheetView } from './Sheet'

const STEPS: { name: string; title: string; intro: string; Body: (e: Edit) => preact.JSX.Element }[] = [
  { name: 'Class', title: 'Choose a class', intro: 'What your character is good at. This shapes everything else, so read around a little.', Body: ClassFields },
  { name: 'Heritage', title: 'Choose an ancestry and community', intro: 'What they are, and where they grew up.', Body: HeritageFields },
  { name: 'Traits', title: 'Share out the traits', intro: 'Six numbers you’ll add to your dice. Everyone is bad at something.', Body: TraitFields },
  { name: 'Kit', title: 'Pack their kit', intro: 'What they fight with, wear and carry. You can change any of this later.', Body: GearFields },
  { name: 'Cards', title: 'Pick their domain cards', intro: 'The special things they can do from the start.', Body: CardFields },
  { name: 'Story', title: 'Tell their story', intro: 'What’s happened to them so far.', Body: StoryFields },
  { name: 'Person', title: 'Say who they are', intro: 'Last, give them a name.', Body: PersonFields },
]

export function Wizard({ link }: { link: string }) {
  const [invite, setInvite] = useState<InviteLink>()
  const [error, setError] = useState('')
  const [sheet, setSheet] = useState<Sheet>(emptySheet)
  const [step, setStep] = useState(-1)
  const [handle, setHandle] = useState('')
  const [result, setResult] = useState('')
  const top = useRef<HTMLHeadingElement>(null)
  const store = invite && `daggersky:draft:${invite.key}:${invite.invite}`

  useEffect(() => {
    unpackInvite(link).then((i) => {
      setInvite(i)
      try {
        const saved = JSON.parse(localStorage.getItem(`daggersky:draft:${i.key}:${i.invite}`) ?? 'null')
        if (saved) { setSheet({ ...emptySheet(), ...saved.sheet }); setStep(Math.min(STEPS.length, saved.step)); setHandle(saved.handle ?? '') }
      } catch {}
    }, (e) => setError(e.message))
  }, [link])
  useEffect(() => { if (store && step >= 0) try { localStorage.setItem(store, JSON.stringify({ sheet, step, handle })) } catch {} }, [sheet, step, handle, store])

  const done = step === STEPS.length
  useEffect(() => {
    if (!done || !invite) return
    let live = true
    packCharacter({ did: invite.did, key: invite.key, invite: invite.invite, handle: handle.trim().replace(/^@/, '') || undefined, sheet: normalizeSheet(sheet) }).then((p) => live && setResult(siteLink(`#/add/${p}`)))
    return () => { live = false }
  }, [done, sheet, handle, invite])

  const move = (n: number) => { setStep(n); scrollTo(0, 0); setTimeout(() => top.current?.focus()) }
  const set = (patch: Partial<Sheet>) => setSheet((s) => ({ ...s, ...patch }))

  if (error) return <main class="narrow"><h1>This invite won’t open</h1><Problem text={error} /></main>
  if (!invite) return <p class="loading" role="status">Opening your invite…</p>
  if (step < 0) return (
    <main class="narrow">
      <h1>{invite.gm || 'Your GM'} has invited you to {invite.campaign}</h1>
      {invite.pitch && <Prose text={invite.pitch} />}
      {invite.party.length > 0 && <section><h2>Who you’d be joining</h2><ul class="bare two">{invite.party.map((p) => <li><strong>{p.name}</strong> {p.what}</li>)}</ul></section>}
      <p>Making a character takes about 15 minutes. You don’t need an account or to know the rules. Your choices are kept in this browser as you go.</p>
      <button class="primary" onClick={() => move(0)}>Make a character</button>
    </main>
  )

  const gaps = sheetGaps(normalizeSheet(sheet))
  const ready = sheet.name.trim().length > 0
  const S = STEPS[step]
  return (
    <main class="wizard">
      <nav aria-label="Steps"><ol>{[...STEPS.map((s) => s.name), 'Send'].map((n, i) => <li><button type="button" class={i === step ? 'here' : i < step ? 'past' : ''} aria-current={i === step ? 'step' : undefined} onClick={() => move(i)}>{n}</button></li>)}</ol></nav>
      {S ? <section>
        <h1 tabIndex={-1} ref={top}>{S.title}</h1>
        <p class="lede">{S.intro}</p>
        <S.Body sheet={sheet} set={set} />
        <div class="actions sticky">
          <button type="button" onClick={() => move(step - 1)}>Back</button>
          <button type="button" class="primary" onClick={() => move(step + 1)}>{step === STEPS.length - 1 ? 'Finish' : `Next: ${STEPS[step + 1].name.toLowerCase()}`}</button>
        </div>
      </section> : <section>
        <h1 tabIndex={-1} ref={top}>{ready ? `Send ${sheet.name} to ${invite.gm || 'your GM'}` : 'Nearly there'}</h1>
        {!ready ? <><p>Your character needs a name before you can send them.</p><button class="primary" onClick={() => move(STEPS.length - 1)}>Add a name</button></> : <>
          {gaps.length > 0 && <div class="gaps"><strong>Still open</strong><ul>{gaps.map((g) => <li>{g}</li>)}</ul><p>You can send them as they are and sort this out with your GM.</p></div>}
          <div class="panel">
            <Field label="Your atproto or Bluesky handle, if you have one" hint="With it, your GM can let you see the party and what happened in each session. Leave it empty if you don’t have one." value={handle} onInput={setHandle} placeholder="you.bsky.social" />
            <p>Copy this link and send it back the way your invite arrived. It holds your whole character, and only people with the link can read it.</p>
            <div class="actions">
              <CopyButton primary text={result} label="Copy link for your GM" />
              {'share' in navigator && <button type="button" onClick={() => navigator.share({ title: sheet.name, url: result }).catch(() => {})}>Share…</button>}
              <button type="button" onClick={() => saveFile(`${sheet.name}.json`, JSON.stringify(normalizeSheet(sheet), null, 2))}>Save as a file</button>
            </div>
            <input class="link" readOnly value={result} aria-label="Link for your GM" onFocus={(e) => e.currentTarget.select()} />
            {invite.did !== 'local' && handle.trim() && <p class="hint">Once your GM has added you, the campaign will open at <a href={campaignPath(invite.did, invite.key)}>this page</a>.</p>}
          </div>
          <SheetView sheet={normalizeSheet(sheet)} />
          <div class="actions"><button type="button" onClick={() => move(STEPS.length - 1)}>Back</button></div>
        </>}
      </section>}
    </main>
  )
}
