// Groups of fields for a character. The wizard shows one at a time; the editor shows them all.
import { useEffect, useState } from 'preact/hooks'
import { TRAITS, type Sheet, type StatBlock } from '../core/model'
import { fillTraits, heritageFeatures, keepsakes, statsFor, usualKit } from '../core/rules'
import { find, srd, type Heritage } from '../core/srd'
import { Field, Prose, Select } from './bits'
import { ANCESTRY_CONSTELLATIONS, COMMUNITY_CONSTELLATIONS, CONSTELLATIONS } from '../data/constellations'
import { cardUse, type Use } from '../data/card-uses'
import { EVENTS, QUOTES, type Idea } from '../data/experiences'
import { suggestNames } from '../data/names'
import { SkyGrid } from './SkyGrid'
import { traitName } from './Sheet'
import { describeShape, TraitShape } from './TraitShape'

export interface Edit { sheet: Sheet; set: (patch: Partial<Sheet>) => void }

/** A list of options where each can be opened and read before choosing. */
function Choices<T extends { name: string; blurb?: string }>(p: { legend: string; options: T[]; value?: string; onPick: (v: string) => void; more?: (o: T) => preact.ComponentChildren; tag?: (o: T) => string }) {
  return (
    <fieldset class="choices">
      <legend>{p.legend}</legend>
      {p.options.map((o) => (
        <div class={o.name === p.value ? 'choice on' : 'choice'}>
          <label><input type="radio" name={p.legend} checked={o.name === p.value} onChange={() => p.onPick(o.name)} /><span><strong>{o.name}</strong>{p.tag && <small>{p.tag(o)}</small>}</span></label>
          <details><summary>Read more<span class="sr"> about {o.name}</span></summary>{o.blurb && <p>{o.blurb}</p>}{p.more?.(o)}</details>
        </div>
      ))}
    </fieldset>
  )
}
const featureList = (fs: { name: string; text: string }[]) => fs.map((f) => <div><strong>{f.name}</strong><Prose text={f.text} /></div>)

/** The first few sentences of a description, and the rest of it. */
const opening = (text = '', sentences: number) => { const all = text.split(/(?<=\.) /); return [all.slice(0, sentences).join(' '), all.slice(sentences).join(' ')] }

/** What was chosen for each class, so trying another one doesn't throw any of it away. */
export type Kept = Record<string, Partial<Sheet>>

export function ClassFields({ sheet, set, kept, express }: Edit & { kept: Kept; express?: boolean }) {
  const cls = find(srd.classes, sheet.class)
  const pick = (name: string) => {
    if (cls) kept[cls.name] = { subclass: sheet.subclass, cards: sheet.cards, background: sheet.background, connections: sheet.connections }
    const next = find(srd.classes, name)!
    const qa = (qs: string[]) => qs.map((question) => ({ question, answer: '' }))
    const usual = cls && TRAITS.every((t, i) => sheet.traits[t] === cls.suggested.traits[i])
    const was = cls && usualKit(cls), keeps = cls ? keepsakes(cls) : []
    const usualGear = was && was.primary === sheet.primary && was.secondary === sheet.secondary && was.armor === sheet.armor
    set({ class: name, ...(usual && { traits: {} }), ...(usualGear && { primary: undefined, secondary: undefined, armor: undefined }), inventory: sheet.inventory.filter((x) => !keeps.includes(x)), ...(kept[name] ?? { subclass: undefined, cards: sheet.cards.filter((c) => next.domains.includes(find(srd.cards, c)?.domain ?? '')), background: qa(next.background), connections: qa(next.connections) }) })
  }
  // The first couple of sentences say enough to choose by.
  const [intro, rest] = opening(cls?.blurb, express ? 1 : 2)
  return <>
    <SkyGrid legend="Class" options={srd.classes} art={CONSTELLATIONS} value={cls?.name} onPick={pick}>{cls && <>
      <h2>{cls.name}</h2>
      <p>{intro}</p>
      {!express && <><dl>
        <div><dt>Hit Points</dt><dd>{cls.hp}</dd><dd class="hint">Harm they can take</dd></div>
        <div><dt>Evasion</dt><dd>{cls.evasion}</dd><dd class="hint">How hard to hit</dd></div>
        <div><dt>Domains</dt><dd>{cls.domains.join(' and ')}</dd><dd class="hint">Where their cards come from</dd></div>
      </dl>
      <details key={cls.name}><summary>What a {cls.name.toLowerCase()} can do</summary>{rest && <p>{rest}</p>}{featureList([cls.hope, ...cls.features])}</details></>}
    </>}</SkyGrid>
    {cls && !express && <Choices legend={`Which kind of ${cls.name.toLowerCase()}?`} options={srd.subclasses.filter((s) => cls.subclasses.includes(s.name)).map((s) => ({ ...s, blurb: undefined, why: s.blurb }))} value={sheet.subclass} tag={(s) => `${s.why} ${s.spellcast ? `Casts spells with ${s.spellcast}.` : 'No spells.'}`} more={(s) => featureList(s.foundation)} onPick={(subclass) => set({ subclass })} />}
  </>
}

/** An ancestry or community: what it's like, then what it gives you, since that's the choice being made. */
function AboutHeritage({ of: h, express, children }: { of: Heritage & { note?: string }; express?: boolean; children?: preact.ComponentChildren }) {
  const [intro, rest] = opening(h.blurb, 1)
  return <>
    <h2>{h.name}</h2>
    <p>{intro}</p>
    <div class="gives">{featureList(express ? h.features.map((x) => ({ ...x, text: opening(x.text, 1)[0] })) : h.features)}</div>
    {!express && rest && <details key={h.name}><summary>Read more<span class="sr"> about {h.name}</span></summary><p>{rest}</p>{h.note && <p>{h.note}</p>}</details>}
    {!express && children}
  </>
}

export function AncestryFields({ sheet, set, express }: Edit & { express?: boolean }) {
  const ancestry = find(srd.ancestries, sheet.ancestry)
  return <SkyGrid legend="Ancestry" many options={srd.ancestries} art={ANCESTRY_CONSTELLATIONS} value={ancestry?.name} onPick={(name) => set({ ancestry: name, ancestry2: sheet.ancestry2 === name ? undefined : sheet.ancestry2 })}>
    {ancestry && <AboutHeritage of={ancestry} express={express}>
      <details open={!!sheet.ancestry2}><summary>Mix with another ancestry</summary>
        <Select label="Other ancestry" value={sheet.ancestry2} blank="No, just the one" options={srd.ancestries.map((a) => a.name).filter((n) => n !== ancestry.name)} onChange={(v) => set({ ancestry2: v || undefined })} />
        {sheet.ancestry2 && <p class="hint">You get {heritageFeatures(sheet).map((x) => x.name).join(` from ${ancestry.name} and `)} from {sheet.ancestry2}.</p>}
      </details>
    </AboutHeritage>}
  </SkyGrid>
}

export function CommunityFields({ sheet, set, express }: Edit & { express?: boolean }) {
  const community = find(srd.communities, sheet.community)
  return <SkyGrid legend="Community" options={srd.communities} art={COMMUNITY_CONSTELLATIONS} value={community?.name} onPick={(name) => set({ community: name })}>
    {community && <AboutHeritage of={community} express={express} />}
  </SkyGrid>
}

export function TraitFields({ sheet, set, free }: Edit & { free?: boolean }) {
  const cls = find(srd.classes, sheet.class)
  // Both subclasses of a class cast with the same trait, so either will do before one's been chosen.
  const sub = find(srd.subclasses, sheet.subclass ?? cls?.subclasses[0])
  const traits = free ? sheet.traits : fillTraits(sheet.traits, cls?.suggested.traits)
  // Nobody starts from a blank: the class's own spread is there to adjust.
  useEffect(() => { if (traits !== sheet.traits) set({ traits }) }, [traits])
  if (free) return <fieldset class="group">
    <legend>Traits</legend>
    <div class="grid3">{TRAITS.map((t) => <Field label={traitName(t)} type="number" value={sheet.traits[t] === undefined ? '' : String(sheet.traits[t])} onInput={(v) => set({ traits: { ...sheet.traits, [t]: v === '' ? undefined : Number(v) } })} />)}</div>
  </fieldset>
  const suggested = cls && fillTraits({}, cls.suggested.traits)
  const changed = suggested && TRAITS.some((t) => suggested[t] !== traits[t])
  return <div class="group">
    <p class="shape-words">{describeShape(traits)}</p>
    <TraitShape traits={traits} onChange={(t) => set({ traits: t })} casts={sub?.spellcast} />
    <p class="hint">Drag a number onto another trait to swap them. Or tap one, then the other.{cls && !changed && ` This is the usual shape for a ${cls.name.toLowerCase()}.`}{sub?.spellcast && ` You cast spells with ${sub.spellcast}, so a good number there helps.`}</p>
    {changed && <button type="button" onClick={() => set({ traits: suggested })}>Back to the usual shape for a {cls.name.toLowerCase()}</button>}
  </div>
}

/** Only in the editor, where every tier is on offer. The wizard has its own, in Kit.tsx. */
export function GearFields({ sheet, set }: Edit) {
  const cls = find(srd.classes, sheet.class), magic = !cls || !!find(srd.subclasses, sheet.subclass)?.spellcast
  const ok = (w: { kind?: string }) => magic || w.kind !== 'Magical'
  const weapons = (slot: string) => srd.weapons.filter((w) => w.slot === slot && ok(w)).map((w) => ({ value: w.name, label: `${w.name}: ${w.trait}, ${w.range}, ${w.damage}, ${w.burden.toLowerCase()}` }))
  const hands = find(srd.weapons, sheet.primary)?.burden === 'Two-Handed' && cls?.name !== 'Warrior'
  const st = statsFor(sheet)
  return <fieldset class="group">
    <legend>Equipment</legend>
    {!magic && <p class="hint">Magical weapons need a Spellcast trait, which your subclass doesn’t have, so they’re left out.</p>}
    <Select label="Main weapon" value={sheet.primary} blank="Choose" options={weapons('Primary')} onChange={(primary) => set({ primary: primary || undefined, ...(find(srd.weapons, primary)?.burden === 'Two-Handed' && cls?.name !== 'Warrior' ? { secondary: undefined } : {}) })} />
    {hands && !sheet.secondary ? <p class="hint">That weapon takes both hands, so there’s no second one.</p>
      : <Select label="Second weapon or shield" value={sheet.secondary} blank="None" options={weapons('Secondary')} onChange={(v) => set({ secondary: v || undefined })} />}
    <Select label="Armour" value={sheet.armor} blank="None" options={srd.armor.map((a) => ({ value: a.name, label: `${a.name}: score ${a.score}${a.features.map((f) => `, ${f.text}`).join('')}` }))} onChange={(v) => set({ armor: v || undefined })} />
    <p class="hint">With this kit: {st.evasion} Evasion, {st.armor} armour slots, Major damage at {st.major}, Severe at {st.severe}.</p>
    <Field label="Also carrying" hint="One thing per line." rows={5} value={sheet.inventory.join('\n')} onInput={(v) => set({ inventory: v.split('\n') })} />
  </fieldset>
}

export function CardFields({ sheet, set }: Edit) {
  const [open, setOpen] = useState<Use>('story')
  const cls = find(srd.classes, sheet.class)
  const max = sheet.level === 1 ? (sheet.subclass === 'School of Knowledge' ? 3 : 2) : 99
  const known = sheet.cards.filter((c) => find(srd.cards, c))
  if (!cls) return <p>Choose a class first. It decides which cards you can have.</p>
  const cards = srd.cards.filter((c) => (cls.domains.includes(c.domain) && c.level <= sheet.level) || known.includes(c.name))
  const tabs = USES.map(([use, name]) => ({ use, name, cards: cards.filter((c) => cardUse(c.name) === use) })).filter((t) => t.cards.length)
  const tab = tabs.find((t) => t.use === open) ?? tabs[0]
  const toggle = (name: string) => set({ cards: sheet.cards.includes(name) ? sheet.cards.filter((x) => x !== name) : [...sheet.cards, name] })
  const turn = (e: KeyboardEvent) => {
    const by = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!by) return
    e.preventDefault()
    const next = (tabs.indexOf(tab) + by + tabs.length) % tabs.length
    setOpen(tabs[next].use); ((e.currentTarget as Element).children[next] as HTMLElement).focus()
  }
  return <fieldset class="group">
    <legend>Domain cards</legend>
    <p class="hint">{sheet.level === 1 ? `Choose ${max}. ` : ''}{cls.name}s draw from {cls.domains.join(' and ')}.</p>
    {/* The cards themselves are spread over the tabs, so what's been picked is listed here. */}
    <div class="picked"><strong role="status">{sheet.level === 1 ? `${sheet.cards.length} of ${max} chosen` : `${sheet.cards.length} chosen`}</strong>{sheet.cards.map((n) => <button key={n} type="button" aria-label={`Put back ${n}`} onClick={() => toggle(n)}>{n} <span aria-hidden="true">×</span></button>)}</div>
    {tabs.length > 1 && <div class="tabs" role="tablist" aria-label="What the cards are for" onKeyDown={turn}>{tabs.map((t) => <button key={t.use} type="button" role="tab" id={`tab-${t.use}`} aria-controls="tab-cards" aria-selected={t === tab} tabIndex={t === tab ? 0 : -1} onClick={() => setOpen(t.use)}>{t.name} <small>{t.cards.length}</small></button>)}</div>}
    {tab && <div class="choices" {...(tabs.length > 1 ? { id: 'tab-cards', role: 'tabpanel', 'aria-labelledby': `tab-${tab.use}` } : {})}>{tab.cards.map((c) => {
      const on = sheet.cards.includes(c.name)
      return <div key={c.name} class={on ? 'choice on' : 'choice'}>
        <label><input type="checkbox" checked={on} disabled={!on && sheet.cards.length >= max} onChange={() => toggle(c.name)} /><span><strong>{c.name}</strong><small>{c.domain} {c.type.toLowerCase()}{sheet.level > 1 && `, level ${c.level}`}</small></span></label>
        <Prose text={c.text} />
      </div>
    })}</div>}
  </fieldset>
}
const USES: [Use, string][] = [['story', 'Story'], ['battle', 'Battle'], ['both', 'Both']]

/** One Experience, with a few to borrow or start from. */
function ExperienceSlot(p: { title: string; hint: string; placeholder: string; ideas: Idea[]; value: string; onInput: (v: string) => void }) {
  const [from, setFrom] = useState(0)
  const shown = [0, 1, 2].map((i) => p.ideas[(from + i) % p.ideas.length])
  return <div class="group slot-group">
    <Field label={p.title} hint={p.hint} value={p.value} max={300} placeholder={p.placeholder} onInput={p.onInput} />
    <div class="ideas" role="group" aria-label={`Ideas for: ${p.title}`}>
      <div class="idea-list">{shown.map((x) => <button key={x.text} type="button" aria-pressed={p.value === x.text} onClick={() => p.onInput(x.text)}><strong>{x.text}</strong><small>Helps you {x.helps}.</small></button>)}</div>
      <button type="button" class="plain" onClick={() => setFrom((from + 3) % p.ideas.length)}>More ideas</button>
    </div>
  </div>
}

/** For a new character: one thing from their past, and one in their own words. */
export function NewExperienceFields({ sheet, set }: Edit) {
  const exp = [0, 1].map((i) => sheet.experiences[i] ?? { name: '', bonus: 2 })
  const put = (i: number) => (name: string) => set({ experiences: [...exp.map((x, j) => (j === i ? { ...x, name } : x)), ...sheet.experiences.slice(2)] })
  const community = find(srd.communities, sheet.community)?.name, cls = find(srd.classes, sheet.class)?.name
  // Without a community or class to go on, take turns between all of them.
  const all = (o: Record<string, Idea[]>) => [0, 1, 2, 3, 4, 5].flatMap((i) => Object.values(o).map((l) => l[i]))
  return <div class="group two-slots">
    <p>When one fits what you’re doing, spend a Hope to add +2 to the roll. The best ones are easy to picture and useful in more than one kind of scene. Use these as they are, change them, or write your own.</p>
    <ExperienceSlot key={`e${community}`} title="Something that happened to them" hint={community ? `One moment from their past. These suit someone ${community}.` : 'One moment from their past.'} placeholder="Night shift on the moors" ideas={community ? EVENTS[community] : all(EVENTS)} value={exp[0].name} onInput={put(0)} />
    <ExperienceSlot key={`q${cls}`} title="Something they’d say" hint={cls ? `A line they’re known for. These sound like a ${cls.toLowerCase()}.` : 'A line they’re known for.'} placeholder="“I can fix it”" ideas={cls ? QUOTES[cls] : all(QUOTES)} value={exp[1].name} onInput={put(1)} />
  </div>
}

export function ExperienceFields({ sheet, set }: Edit) {
  const exp = [...sheet.experiences, ...Array(Math.max(0, 2 - sheet.experiences.length)).fill({ name: '', bonus: 2 })]
  const setExp = (i: number, patch: object) => set({ experiences: exp.map((x, j) => (j === i ? { ...x, ...patch } : x)) })
  return <fieldset class="group">
    <legend>Experiences</legend>
    <p class="hint">Things your character has done or is known for, in a few words. One thing that happened to them and one thing they’d say makes a good pair: Night shift on the moors, and “I can fix it”. Spend a Hope to add one to a roll.</p>
    {exp.map((e, i) => <div class="pair"><Field label={`Experience ${i + 1}`} value={e.name} max={300} onInput={(name) => setExp(i, { name })} />{sheet.level > 1 || e.bonus !== 2 ? <Field label="Bonus" type="number" value={String(e.bonus)} onInput={(v) => setExp(i, { bonus: Number(v) })} /> : <b class="bonus">+2</b>}</div>)}
    {sheet.level > 1 && <button type="button" onClick={() => set({ experiences: [...exp, { name: '', bonus: 2 }] })}>Add an Experience</button>}
  </fieldset>
}

export function StoryFields({ sheet, set }: Edit) {
  const qa = (key: 'background' | 'connections') => sheet[key].map((q, i) => <Field label={q.question || 'Notes'} rows={3} value={q.answer} max={8000} onInput={(answer) => set({ [key]: sheet[key].map((x, j) => (j === i ? { ...x, answer } : x)) })} />)
  return <>
    {!sheet.class && !sheet.background.length && !sheet.connections.length && <p>Choose a class first. The questions here come from it.</p>}
    {sheet.background.length > 0 && <fieldset class="group"><legend>Background</legend><p class="hint">Answer any that interest you and skip the rest.</p>{qa('background')}</fieldset>}
    {sheet.connections.length > 0 && <fieldset class="group"><legend>Connections</legend><p class="hint">Questions to ask the other players. These can wait until you’re together.</p>{qa('connections')}</fieldset>}
  </>
}

/** Names to borrow, for anyone staring at an empty box. */
function NameIdeas({ sheet, set }: Edit) {
  const [names, setNames] = useState(() => suggestNames(sheet))
  const from = [sheet.community, sheet.ancestry, sheet.class].filter(Boolean)
  return <div class="ideas" role="group" aria-label="Name ideas">
    <p class="hint">Stuck for a name? {from.length ? `These suit your ${from.join(' ')}.` : 'Try one of these.'} Tap one to use it.</p>
    <div class="actions">{names.map((n) => <button key={n} type="button" aria-pressed={sheet.name === n} onClick={() => set({ name: n })}>{n}</button>)}</div>
    <button type="button" class="plain" onClick={() => setNames(suggestNames(sheet))}>More names</button>
  </div>
}

export function PersonFields({ sheet, set, ideas, express }: Edit & { ideas?: boolean; express?: boolean }) {
  return <fieldset class="group">
    <legend>Who they are</legend>
    <div class="grid2">
      <Field label="Character’s name" value={sheet.name} max={120} onInput={(name) => set({ name })} />
      <Field label="Pronouns" value={sheet.pronouns ?? ''} max={60} onInput={(pronouns) => set({ pronouns })} />
    </div>
    {ideas && <NameIdeas sheet={sheet} set={set} />}
    <Field label="Played by" value={sheet.player ?? ''} max={120} onInput={(player) => set({ player })} />
    {!express && <>
      <Field label="In a sentence" value={sheet.concept ?? ''} max={500} placeholder="A grumpy tinkerer who blocks for everyone" onInput={(concept) => set({ concept })} />
      <Field label="What people notice first" hint="Clothes, eyes, build, attitude." rows={4} max={8000} value={sheet.description ?? ''} onInput={(description) => set({ description })} />
    </>}
  </fieldset>
}

/** Only in the editor: levels, homebrew and hand-set numbers. */
export function NumberFields({ sheet, set }: Edit) {
  const st = statsFor({ ...sheet, fixed: {} })
  const keys: [keyof StatBlock, string][] = [['evasion', 'Evasion'], ['hp', 'Hit Points'], ['stress', 'Stress'], ['armor', 'Armour'], ['major', 'Major threshold'], ['severe', 'Severe threshold']]
  const features = [...sheet.features]
  return <fieldset class="group">
    <legend>Level and numbers</legend>
    <div class="grid3">
      <Field label="Level" type="number" value={String(sheet.level)} onInput={(v) => set({ level: Math.min(10, Math.max(1, Number(v) || 1)) })} />
      {(['handfuls', 'bags', 'chests'] as const).map((k) => <Field label={`Gold, ${k}`} type="number" value={String(sheet.marks[k])} onInput={(v) => set({ marks: { ...sheet.marks, [k]: Number(v) || 0 } })} />)}
    </div>
    <p class="hint">Leave these empty to use the calculated number. Fill them in for homebrew, or bonuses the site doesn’t know about.</p>
    <div class="grid3">{keys.map(([k, label]) => <Field label={label} type="number" placeholder={String(st[k])} value={sheet.fixed[k] === undefined ? '' : String(sheet.fixed[k])} onInput={(v) => { const fixed = { ...sheet.fixed }; if (v === '') delete fixed[k]; else fixed[k] = Number(v); set({ fixed }) }} />)}</div>
    {features.map((f, i) => <div class="extra"><Field label="Extra feature" value={f.name} onInput={(name) => set({ features: features.map((x, j) => (i === j ? { ...x, name } : x)) })} /><Field label="What it does" rows={2} value={f.text} onInput={(text) => set({ features: features.map((x, j) => (i === j ? { ...x, text } : x)) })} /></div>)}
    <button type="button" onClick={() => set({ features: [...features, { name: '', text: '' }] })}>Add an extra feature</button>
  </fieldset>
}
