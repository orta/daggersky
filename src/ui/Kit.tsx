import type { ComponentChildren } from 'preact'
import { useEffect, useState } from 'preact/hooks'
import type { Trait } from '../core/model'
import { fillTraits, keepsakes, signed, statsFor, usualKit } from '../core/rules'
import { find, srd, type Armor, type Weapon } from '../core/srd'
import { GEAR } from '../data/gear-constellations'
import { Field, Prose } from './bits'
import type { Edit } from './fields'
import { Sky, SkyGrid } from './SkyGrid'

type Slot = 'primary' | 'secondary' | 'armor'
const REACH: Record<string, string> = {
  Melee: 'right next to you', 'Very Close': 'a few steps away, up to about 10 feet', Close: 'across a room, up to about 30 feet',
  Far: 'up to about 100 feet away', 'Very Far': 'up to about 300 feet away',
}
const POTIONS = [{ name: 'Minor Health Potion', does: 'Drink it to clear 1d4 Hit Points.' }, { name: 'Minor Stamina Potion', does: 'Drink it to clear 1d4 Stress.' }]
const short = (name: string) => name.replace(/ Armor$/, '')
const dice = (w: Weapon) => w.damage.replace(/ \w+$/, '')
const features = (x: Weapon | Armor) => x.features.map((f) => <div><strong>{f.name}</strong><Prose text={f.text} /></div>)

/** What they're holding and wearing, drawn in the sky. Each part opens the choices for it. */
export function KitFields({ sheet, set }: Edit) {
  const cls = find(srd.classes, sheet.class), sub = find(srd.subclasses, sheet.subclass ?? cls?.subclasses[0])
  const [slot, setSlot] = useState<Slot>('primary')
  const [all, setAll] = useState(false)
  const usual = cls && usualKit(cls)
  // Nobody starts empty-handed: the class's own kit is there to change.
  useEffect(() => { if (usual && !sheet.primary && !sheet.secondary && !sheet.armor) set(usual) }, [])

  const primary = find(srd.weapons, sheet.primary), secondary = find(srd.weapons, sheet.secondary), armor = find(srd.armor, sheet.armor)
  const full = primary?.burden === 'Two-Handed' && cls?.name !== 'Warrior' && !secondary
  const st = statsFor(sheet), traits = fillTraits(sheet.traits, cls?.suggested.traits)
  const trait = (w: Weapon) => traits[w.trait.toLowerCase() as Trait] ?? 0

  const weapons = srd.weapons.filter((w) => w.tier === 1 && w.slot === (slot === 'primary' ? 'Primary' : 'Secondary') && (!cls || sub?.spellcast || w.kind !== 'Magical')).sort((a, b) => trait(b) - trait(a))
  const suits = weapons.filter((w) => trait(w) > 0)
  const chosen = slot === 'primary' ? primary : secondary
  const showAll = all || slot === 'secondary' || !suits.length || (!!chosen && !suits.includes(chosen))
  const shown = showAll ? weapons : suits
  const hold = (name: string) => set(slot === 'primary'
    ? { primary: name, ...(find(srd.weapons, name)?.burden === 'Two-Handed' && cls?.name !== 'Warrior' && { secondary: undefined }) }
    : { secondary: name })
  const art = Object.fromEntries([
    ...shown.map((w) => [w.name, { ...GEAR[w.name], hint: `${w.range}, ${dice(w)}` }]),
    ...srd.armor.filter((a) => a.tier === 1).map((a) => [a.name, { ...GEAR[a.name], hint: `${a.score} slots` }]),
  ])

  const slots: { id: Slot; label: string; item?: Weapon | Armor; name?: string; note: string }[] = [
    { id: 'primary', label: 'Main hand', item: primary, name: sheet.primary, note: primary ? `${primary.range}, ${dice(primary)}` : 'Choose a weapon' },
    { id: 'secondary', label: 'Other hand', item: full ? primary : secondary, name: full ? 'Both hands full' : sheet.secondary, note: full ? `Holding the ${primary!.name.toLowerCase()}` : secondary ? `${secondary.range}, ${dice(secondary)}` : 'Empty' },
    { id: 'armor', label: 'Armour', item: armor, name: sheet.armor && short(sheet.armor), note: armor ? `${armor.score} slots` : 'None' },
  ]
  const numbers: [string, string | number, string][] = [
    ['Evasion', st.evasion, 'How hard to hit'], ['Armour', st.armor, 'Hits they can soften'],
    ['Major', `${st.major}+`, 'Damage that costs 2 Hit Points'], ['Severe', `${st.severe}+`, 'Damage that costs 3'],
  ]
  const keeps = cls ? keepsakes(cls) : []
  const changed = usual && (['primary', 'secondary', 'armor'] as const).some((k) => usual[k] !== sheet[k])

  return <div class="group">
    <div class="loadout">
      <div class="loadout-slots" role="group" aria-label="Their kit">{slots.map((s) => <button type="button" key={s.id} class={s.id === 'secondary' && full ? 'faint' : undefined} aria-pressed={slot === s.id} onClick={() => setSlot(s.id)}>
        <small>{s.label}</small>
        {s.item && GEAR[s.item.name] ? <Sky {...GEAR[s.item.name]} /> : <svg viewBox="0 0 100 100" aria-hidden="true"><circle class="empty" cx="50" cy="50" r="30" /></svg>}
        <strong>{s.name ?? 'Nothing'}</strong><span>{s.note}</span>
      </button>)}</div>
      <dl>{numbers.map(([k, v, what]) => <div><dt>{k}</dt><dd>{v}</dd><dd class="what">{what}</dd></div>)}</dl>
    </div>
    {changed && <button type="button" onClick={() => set(usual)}>Back to the usual kit for a {cls!.name.toLowerCase()}</button>}

    {slot === 'armor' ? <>
      <h2 class="kit-title">Choose their armour</h2>
      <SkyGrid key="armor" legend="Armour" many options={srd.armor.filter((a) => a.tier === 1)} art={art} value={armor?.name} onPick={(name) => set({ armor: name })}>{armor && <>
        <h2>{armor.name}</h2>
        <p>Takes the edge off {armor.score} hits before it needs repairing. Heavier armour shrugs off more, but makes them easier to hit.</p>
        {features(armor)}
      </>}</SkyGrid>
      {armor && <button type="button" onClick={() => set({ armor: undefined })}>Go without armour</button>}
    </> : slot === 'secondary' && full ? <>
      <h2 class="kit-title">Both hands are full</h2>
      <p>The {primary!.name.toLowerCase()} takes two hands. To carry a shield or a second weapon, pick a one-handed weapon first.</p>
      <button type="button" onClick={() => setSlot('primary')}>Change the main weapon</button>
    </> : <>
      <h2 class="kit-title">{slot === 'primary' ? 'Choose their weapon' : 'Choose a shield or second weapon'}</h2>
      {!showAll && <p class="hint">These use the traits they’re best at.</p>}
      <SkyGrid key={slot} legend={slot === 'primary' ? 'Main weapon' : 'Second weapon or shield'} many options={shown} art={art} value={chosen?.name} onPick={hold}>{chosen && <>
        <h2>{chosen.name}</h2>
        <p>Hits someone {REACH[chosen.range]}. Roll with {chosen.trait} ({signed(trait(chosen))}), and do {dice(chosen)} {chosen.kind.toLowerCase()} damage. Takes {chosen.burden === 'Two-Handed' ? 'both hands' : 'one hand'}.</p>
        {features(chosen)}
      </>}</SkyGrid>
      {!showAll && <button type="button" onClick={() => setAll(true)}>Show {weapons.length - suits.length} more, for weaker traits</button>}
      {slot === 'secondary' && secondary && <button type="button" onClick={() => set({ secondary: undefined })}>Leave this hand empty</button>}
    </>}

    <h2 class="kit-title">In their bag</h2>
    <OneOf title="A potion" options={POTIONS.map((p) => ({ name: p.name, more: p.does }))} sheet={sheet} set={set} />
    {keeps.length > 1 && <OneOf title="A keepsake" options={keeps.map((name) => ({ name }))} sheet={sheet} set={set} />}
    <Field label="Everything they’re carrying" hint="One thing per line. Add anything you like." rows={5} value={sheet.inventory.join('\n')} onInput={(v) => set({ inventory: v.split('\n') })} />
  </div>
}

/** Things where you take one and leave the other. */
function OneOf({ title, options, sheet, set }: Edit & { title: string; options: { name: string; more?: ComponentChildren }[] }) {
  const names = options.map((o) => o.name)
  return <div class="ideas" role="group" aria-label={title}>
    <p class="hint">{title}. Take one.</p>
    <div class="idea-list">{options.map((o) => <button type="button" key={o.name} aria-pressed={sheet.inventory.includes(o.name)} onClick={() => set({ inventory: [...sheet.inventory.filter((x) => x.trim() && !names.includes(x)), o.name] })}><strong>{o.name}</strong>{o.more && <small>{o.more}</small>}</button>)}</div>
  </div>
}
