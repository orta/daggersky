import { useEffect, useMemo, useRef, useState } from 'preact/hooks'
import { expressPicks, give, takeBack, type Given } from '../core/express'
import { packCharacter, unpackInvite, type InviteLink } from '../core/links'
import { emptySheet, normalizeSheet, type Sheet } from '../core/model'
import { sheetGaps } from '../core/rules'
import { campaignPath, siteLink } from './App'
import { CopyButton, Field, Problem, Prose, saveFile } from './bits'
import { AncestryFields, CardFields, ClassFields, CommunityFields, NewExperienceFields, PersonFields, StoryFields, TraitFields, type Edit, type Kept } from './fields'
import { KitFields } from './Kit'
import { SheetView } from './Sheet'

interface Step { name: string; title: string; intro: string; optional?: boolean; /** Still asked in Express, which fills in the others. */ quick?: boolean; Body: (e: Edit & { kept: Kept; express: boolean }) => preact.JSX.Element }
const STEPS: Step[] = [
  { name: 'Class', quick: true, title: 'Choose a class', intro: 'What your character is good at. Pick any to read about it, and change your mind as often as you like.', Body: ClassFields },
  { name: 'Ancestry', quick: true, title: 'Choose an ancestry', intro: 'What your character is. Each one gives you two features.', Body: AncestryFields },
  { name: 'Community', quick: true, title: 'Choose a community', intro: 'Where they grew up, and what it taught them.', Body: CommunityFields },
  { name: 'Traits', quick: true, title: 'What shape is your character?', intro: 'Six numbers you’ll add to your dice. The further out, the better they are at it.', Body: TraitFields },
  { name: 'Kit', title: 'Pack their kit', intro: 'What they fight with, wear and carry. Tap any part to change it.', Body: KitFields },
  { name: 'Cards', title: 'Pick their domain cards', intro: 'The special things they can do from the start.', Body: CardFields },
  { name: 'Experiences', title: 'Give them two Experiences', intro: 'One thing that happened to them, and one thing they’d say.', Body: NewExperienceFields },
  { name: 'Story', optional: true, title: 'Tell their story', intro: 'Skip this if you like, or come back to it once you’ve met the other characters.', Body: StoryFields },
  { name: 'Person', quick: true, title: 'Say who they are', intro: 'Last, give them a name.', Body: (e) => <PersonFields {...e} ideas /> },
]
const SEND = 'Send'
/** Drafts used to remember a step by its number, in this order. */
const OLD_STEPS = ['Class', 'Ancestry', 'Traits', 'Kit', 'Cards', 'Experiences', 'Person', SEND]

export function Wizard({ link, express }: { link: string; express: boolean }) {
  const [invite, setInvite] = useState<InviteLink>()
  const [error, setError] = useState('')
  const [chosen, setSheet] = useState<Sheet>(emptySheet)
  const [given, setGiven] = useState<Given>()
  const [at, setAt] = useState<string>()
  const [handle, setHandle] = useState('')
  const [result, setResult] = useState('')
  const top = useRef<HTMLHeadingElement>(null)
  const row = useRef<HTMLElement>(null)
  const kept = useRef<Kept>({})
  const store = invite && `daggersky:draft:${invite.key}:${invite.invite}`

  useEffect(() => {
    unpackInvite(link).then((i) => {
      setInvite(i)
      try {
        const saved = JSON.parse(localStorage.getItem(`daggersky:draft:${i.key}:${i.invite}`) ?? 'null')
        if (saved) { setSheet({ ...emptySheet(), ...saved.sheet }); setGiven(saved.given); setAt(saved.at ?? OLD_STEPS[saved.step]); setHandle(saved.handle ?? '') }
      } catch {}
    }, (e) => setError(e.message))
  }, [link])
  useEffect(() => { if (store && at) try { localStorage.setItem(store, JSON.stringify({ sheet: chosen, given, at, handle })) } catch {} }, [chosen, given, at, handle, store])

  // In Express the picks are laid over what's been chosen, so they follow every change. Turning it off leaves them
  // there to adjust, and turning it back on takes them away again.
  const sheet = useMemo(() => (express ? { ...chosen, ...expressPicks(chosen) } : chosen), [chosen, express])
  const was = useRef(express)
  useEffect(() => {
    if (!invite) return
    if (express && given) { setSheet((s) => takeBack(s, given)); setGiven(undefined) }
    if (!express && was.current) { const g = give(chosen); setGiven(g); if (g) setSheet((s) => ({ ...s, ...g.picks })) }
    was.current = express
  }, [express, invite])

  const steps = STEPS.filter((s) => !express || s.quick)
  // A step that Express leaves out gives way to the next one it keeps.
  const S = at === SEND ? undefined : steps.find((s) => STEPS.indexOf(s) >= STEPS.findIndex((x) => x.name === at))
  const step = S ? steps.indexOf(S) : steps.length

  // On a phone the steps are a row that runs off the screen, so bring the current one into it.
  useEffect(() => { const nav = row.current, here = nav?.querySelector<HTMLElement>('.here'); if (nav && here) nav.scrollLeft = here.offsetLeft - (nav.clientWidth - here.offsetWidth) / 2 }, [step, at, express, invite])

  const done = at === SEND
  useEffect(() => {
    if (!done || !invite) return
    let live = true
    packCharacter({ did: invite.did, key: invite.key, invite: invite.invite, handle: handle.trim().replace(/^@/, '') || undefined, sheet: normalizeSheet(sheet) }).then((p) => live && setResult(siteLink(`#/add/${p}`)))
    return () => { live = false }
  }, [done, sheet, handle, invite])

  const move = (n: number) => { setAt(n < 0 ? undefined : steps[n]?.name ?? SEND); scrollTo(0, 0); setTimeout(() => top.current?.focus()) }
  const set = (patch: Partial<Sheet>) => {
    // Another class wants different things, so picks that were made for the last one go.
    const stale = patch.class && patch.class !== chosen.class ? given : undefined
    if (stale) setGiven(undefined)
    setSheet((s) => ({ ...(stale ? takeBack(s, stale) : s), ...patch }))
  }

  if (error) return <main class="narrow"><h1>This invite won’t open</h1><Problem text={error} /></main>
  if (!invite) return <p class="loading" role="status">Opening your invite…</p>
  if (!at) return (
    <main class="narrow">
      <h1>{invite.gm || 'Your GM'} has invited you to {invite.campaign}</h1>
      {invite.pitch && <Prose text={invite.pitch} />}
      {invite.party.length > 0 && <section><h2>Who you’d be joining</h2><ul class="bare two">{invite.party.map((p) => <li><strong>{p.name}</strong> {p.what}</li>)}</ul></section>}
      <p>Making a character takes about 15 minutes. {express ? 'Express is on, so you’ll choose a class, ancestry, community, traits and name, and we’ll pick the rest.' : 'In a hurry? Turn on Express at the top, and we’ll pick most of it for you.'} You don’t need an account or to know the rules. Your choices are kept in this browser as you go.</p>
      <button class="primary" onClick={() => move(0)}>Make a character</button>
    </main>
  )

  const gaps = sheetGaps(normalizeSheet(sheet))
  const ready = sheet.name.trim().length > 0
  return (
    <main class="wizard">
      <nav aria-label="Steps" ref={row}><ol>{[...steps.map((s) => s.name), SEND].map((n, i) => <li><button type="button" class={i === step ? 'here' : i < step ? 'past' : ''} aria-current={i === step ? 'step' : undefined} onClick={() => move(i)}>{n}{steps[i]?.optional && <small> optional</small>}</button></li>)}</ol></nav>
      {S ? <section>
        <h1 tabIndex={-1} ref={top}>{S.title}{S.optional && <small> Optional</small>}</h1>
        <p class="lede">{S.intro}</p>
        <S.Body sheet={chosen} set={set} kept={kept.current} express={express} />
        <div class="actions sticky">
          <button type="button" onClick={() => move(step - 1)}>Back</button>
          <button type="button" class="primary" onClick={() => move(step + 1)}>{step === steps.length - 1 ? 'Finish' : `Next: ${steps[step + 1].name.toLowerCase()}`}</button>
        </div>
      </section> : <section>
        <h1 tabIndex={-1} ref={top}>{ready ? `Send ${sheet.name} to ${invite.gm || 'your GM'}` : 'Nearly there'}</h1>
        {!ready ? <><p>Your character needs a name before you can send them.</p><button class="primary" onClick={() => move(steps.length - 1)}>Add a name</button></> : <>
          {gaps.length > 0 && <div class="gaps"><strong>Still open</strong><ul>{gaps.map((g) => <li>{g}</li>)}</ul><p>You can send them as they are and sort this out with your GM.</p></div>}
          {express && chosen.class && <p>Express picked their subclass, kit, cards and Experiences. To change any of them, turn it off at the top of the page.</p>}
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
          <div class="actions"><button type="button" onClick={() => move(steps.length - 1)}>Back</button></div>
        </>}
      </section>}
    </main>
  )
}
