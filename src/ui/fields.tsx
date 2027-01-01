// Groups of fields for a character. The wizard shows one at a time; the editor shows them all.
import { TRAITS, type Sheet, type StatBlock } from '../core/model'
import { heritageFeatures, signed, STANDARD_TRAITS, statsFor } from '../core/rules'
import { find, srd, type Heritage } from '../core/srd'
import { Field, Prose, Select } from './bits'
import { traitName } from './Sheet'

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

export function ClassFields({ sheet, set }: Edit) {
  const cls = find(srd.classes, sheet.class)
  return <>
    <Choices legend="Class" options={srd.classes} value={cls?.name} tag={(c) => `${c.domains.join(' and ')}. ${c.hp} Hit Points, ${c.evasion} Evasion`} more={(c) => featureList([{ ...c.hope, name: c.hope.name }, ...c.features])}
      onPick={(name) => {
        const next = find(srd.classes, name)!
        const qa = (qs: string[]) => qs.map((question) => ({ question, answer: '' }))
        set({ class: name, subclass: undefined, cards: sheet.cards.filter((c) => next.domains.includes(find(srd.cards, c)?.domain ?? '')), background: qa(next.background), connections: qa(next.connections) })
      }} />
    {cls && <Choices legend="Subclass" options={srd.subclasses.filter((s) => cls.subclasses.includes(s.name))} value={sheet.subclass} tag={(s) => (s.spellcast ? `Casts spells with ${s.spellcast}` : 'No spellcasting')} more={(s) => featureList(s.foundation)} onPick={(subclass) => set({ subclass })} />}
  </>
}

const more = (h: Heritage) => featureList(h.features)
export function HeritageFields({ sheet, set }: Edit) {
  return <>
    <Choices legend="Ancestry" options={srd.ancestries} value={sheet.ancestry} tag={(a) => a.features.map((f) => f.name).join(', ')} more={more} onPick={(ancestry) => set({ ancestry, ancestry2: sheet.ancestry2 === ancestry ? undefined : sheet.ancestry2 })} />
    {sheet.ancestry && <div class="panel">
      <Select label="Mixed ancestry" value={sheet.ancestry2} blank="No, just the one" options={srd.ancestries.map((a) => a.name).filter((n) => n !== sheet.ancestry)} onChange={(v) => set({ ancestry2: v || undefined })} />
      {sheet.ancestry2 && <p class="hint">You get {heritageFeatures(sheet).map((f) => f.name).join(' from the first and ')} from the second.</p>}
    </div>}
    <Choices legend="Community" options={srd.communities} value={sheet.community} tag={(c) => c.features.map((f) => f.name).join(', ')} more={more} onPick={(community) => set({ community })} />
  </>
}

export function TraitFields({ sheet, set, free }: Edit & { free?: boolean }) {
  const cls = find(srd.classes, sheet.class), sub = find(srd.subclasses, sheet.subclass)
  const used = Object.values(sheet.traits)
  const left = [...STANDARD_TRAITS]
  used.forEach((n) => { const i = left.indexOf(n!); if (i >= 0) left.splice(i, 1) })
  const hints: Record<string, string> = { agility: 'Sprint, leap, dodge', strength: 'Lift, smash, grapple', finesse: 'Sneak, tinker, steal', instinct: 'Notice, sense, navigate', presence: 'Charm, perform, deceive', knowledge: 'Recall, analyse, understand' }
  return <fieldset class="group">
    <legend>Traits</legend>
    {!free && <p class="hint">Share out +2, +1, +1, 0, 0 and −1.{left.length > 0 && ` Still to place: ${left.map(signed).join(', ')}.`}{sub?.spellcast && ` You cast spells with ${sub.spellcast}, so a good number there helps.`}</p>}
    <div class="grid3">{TRAITS.map((t) => free
      ? <Field label={traitName(t)} type="number" value={sheet.traits[t] === undefined ? '' : String(sheet.traits[t])} onInput={(v) => set({ traits: { ...sheet.traits, [t]: v === '' ? undefined : Number(v) } })} />
      : <div><Select label={traitName(t)} value={sheet.traits[t] === undefined ? '' : String(sheet.traits[t])} blank="Choose" options={[...new Set([...left, ...(sheet.traits[t] === undefined ? [] : [sheet.traits[t]!])])].sort((a, b) => b - a).map((n) => ({ value: String(n), label: signed(n) }))} onChange={(v) => set({ traits: { ...sheet.traits, [t]: v === '' ? undefined : Number(v) } })} /><small>{hints[t]}</small></div>)}
    </div>
    {!free && cls && <button type="button" onClick={() => set({ traits: Object.fromEntries(TRAITS.map((t, i) => [t, cls.suggested.traits[i]])) })}>Use the suggested spread for a {cls.name.toLowerCase()}</button>}
  </fieldset>
}

export function GearFields({ sheet, set, allTiers }: Edit & { allTiers?: boolean }) {
  const cls = find(srd.classes, sheet.class), magic = !cls || !!find(srd.subclasses, sheet.subclass)?.spellcast
  const ok = (w: { tier: number; kind?: string }) => (allTiers || w.tier === 1) && (magic || w.kind !== 'Magical')
  const weapons = (slot: string) => srd.weapons.filter((w) => w.slot === slot && ok(w)).map((w) => ({ value: w.name, label: `${w.name}: ${w.trait}, ${w.range}, ${w.damage}, ${w.burden.toLowerCase()}` }))
  const hands = find(srd.weapons, sheet.primary)?.burden === 'Two-Handed' && cls?.name !== 'Warrior'
  const st = statsFor(sheet)
  return <fieldset class="group">
    <legend>Equipment</legend>
    {!magic && <p class="hint">Magical weapons need a Spellcast trait, which your subclass doesn’t have, so they’re left out.</p>}
    <Select label="Main weapon" value={sheet.primary} blank="Choose" options={weapons('Primary')} onChange={(primary) => set({ primary: primary || undefined, ...(find(srd.weapons, primary)?.burden === 'Two-Handed' && cls?.name !== 'Warrior' ? { secondary: undefined } : {}) })} />
    {hands && !sheet.secondary ? <p class="hint">That weapon takes both hands, so there’s no second one.</p>
      : <Select label="Second weapon or shield" value={sheet.secondary} blank="None" options={weapons('Secondary')} onChange={(v) => set({ secondary: v || undefined })} />}
    <Select label="Armour" value={sheet.armor} blank="None" options={srd.armor.filter((a) => allTiers || a.tier === 1).map((a) => ({ value: a.name, label: `${a.name}: score ${a.score}${a.features.map((f) => `, ${f.text}`).join('')}` }))} onChange={(v) => set({ armor: v || undefined })} />
    <p class="hint">With this kit: {st.evasion} Evasion, {st.armor} armour slots, Major damage at {st.major}, Severe at {st.severe}.</p>
    {!allTiers && <button type="button" disabled={!cls} onClick={() => cls && set({ primary: find(srd.weapons, cls.suggested.primary)?.name, secondary: find(srd.weapons, cls.suggested.secondary)?.name, armor: find(srd.armor, cls.suggested.armor)?.name })}>Use the suggested kit{cls && ` for a ${cls.name.toLowerCase()}`}</button>}
    <Field label="Also carrying" hint={`One thing per line.${cls && !allTiers ? ` A ${cls.name.toLowerCase()} starts with ${cls.items[0].toLowerCase()}${cls.items.slice(1)}, and everyone picks a Minor Health Potion or a Minor Stamina Potion.` : ''}`} rows={5} value={sheet.inventory.join('\n')} onInput={(v) => set({ inventory: v.split('\n') })} />
  </fieldset>
}

export function CardFields({ sheet, set }: Edit) {
  const cls = find(srd.classes, sheet.class)
  const max = sheet.level === 1 ? (sheet.subclass === 'School of Knowledge' ? 3 : 2) : 99
  const known = sheet.cards.filter((c) => find(srd.cards, c))
  const other = sheet.cards.filter((c) => !known.includes(c))
  if (!cls) return <p>Choose a class first. It decides which cards you can have.</p>
  return <fieldset class="choices">
    <legend>Domain cards</legend>
    <p class="hint">{sheet.level === 1 ? `Choose ${max}. ` : ''}{cls.name}s draw from {cls.domains.join(' and ')}.</p>
    {srd.cards.filter((c) => (cls.domains.includes(c.domain) && c.level <= sheet.level) || known.includes(c.name)).map((c) => {
      const on = sheet.cards.includes(c.name)
      return <div class={on ? 'choice on' : 'choice'}>
        <label><input type="checkbox" checked={on} disabled={!on && sheet.cards.length >= max} onChange={() => set({ cards: on ? sheet.cards.filter((x) => x !== c.name) : [...sheet.cards, c.name] })} /><span><strong>{c.name}</strong><small>{c.domain} {c.type.toLowerCase()}{sheet.level > 1 && `, level ${c.level}`}</small></span></label>
        <Prose text={c.text} />
      </div>
    })}
    {other.length > 0 && <p class="hint">Also has: {other.join(', ')}</p>}
  </fieldset>
}

export function StoryFields({ sheet, set }: Edit) {
  const qa = (key: 'background' | 'connections') => sheet[key].map((q, i) => <Field label={q.question || 'Notes'} rows={3} value={q.answer} max={8000} onInput={(answer) => set({ [key]: sheet[key].map((x, j) => (j === i ? { ...x, answer } : x)) })} />)
  const exp = [...sheet.experiences, ...Array(Math.max(0, 2 - sheet.experiences.length)).fill({ name: '', bonus: 2 })]
  const setExp = (i: number, patch: object) => set({ experiences: exp.map((x, j) => (j === i ? { ...x, ...patch } : x)) })
  return <>
    <fieldset class="group">
      <legend>Experiences</legend>
      <p class="hint">Things your character has done or is known for, in a few words. “Night shift on the moors” or “I can fix it”. Spend a Hope to add one to a roll.</p>
      {exp.map((e, i) => <div class="pair"><Field label={`Experience ${i + 1}`} value={e.name} max={300} onInput={(name) => setExp(i, { name })} />{sheet.level > 1 || e.bonus !== 2 ? <Field label="Bonus" type="number" value={String(e.bonus)} onInput={(v) => setExp(i, { bonus: Number(v) })} /> : <b class="bonus">+2</b>}</div>)}
      {sheet.level > 1 && <button type="button" onClick={() => set({ experiences: [...exp, { name: '', bonus: 2 }] })}>Add an Experience</button>}
    </fieldset>
    {sheet.background.length > 0 && <fieldset class="group"><legend>Background</legend><p class="hint">Answer any that interest you and skip the rest.</p>{qa('background')}</fieldset>}
    {sheet.connections.length > 0 && <fieldset class="group"><legend>Connections</legend><p class="hint">Questions to ask the other players. These can wait until you’re together.</p>{qa('connections')}</fieldset>}
  </>
}

export function PersonFields({ sheet, set }: Edit) {
  return <fieldset class="group">
    <legend>Who they are</legend>
    <div class="grid2">
      <Field label="Character’s name" value={sheet.name} max={120} onInput={(name) => set({ name })} />
      <Field label="Pronouns" value={sheet.pronouns ?? ''} max={60} onInput={(pronouns) => set({ pronouns })} />
    </div>
    <Field label="Played by" value={sheet.player ?? ''} max={120} onInput={(player) => set({ player })} />
    <Field label="In a sentence" value={sheet.concept ?? ''} max={500} placeholder="A grumpy tinkerer who blocks for everyone" onInput={(concept) => set({ concept })} />
    <Field label="What people notice first" hint="Clothes, eyes, build, attitude." rows={4} max={8000} value={sheet.description ?? ''} onInput={(description) => set({ description })} />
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
