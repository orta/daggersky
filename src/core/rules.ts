import { TRAITS, type Sheet, type StatBlock, type Trait } from './model'
import { find, srd, type Feature, type SrdClass } from './srd'

export const STANDARD_TRAITS = [2, 1, 1, 0, 0, -1]

/** Every trait with a number: what's chosen already, then the suggested spread, or what's left of the standard one. */
export function fillTraits(traits: Sheet['traits'], suggested?: number[]): Sheet['traits'] {
  if (TRAITS.every((t) => traits[t] !== undefined)) return traits
  if (suggested && TRAITS.every((t) => traits[t] === undefined)) return Object.fromEntries(TRAITS.map((t, i) => [t, suggested[i]]))
  const left = [...STANDARD_TRAITS]
  for (const t of TRAITS) { const i = left.indexOf(traits[t]!); if (i >= 0) left.splice(i, 1) }
  return Object.fromEntries(TRAITS.map((t) => [t, traits[t] ?? left.shift() ?? 0]))
}

export interface Stats extends StatBlock { traits: Partial<Record<Trait, number>>; why: Partial<Record<keyof StatBlock, string[]>> }

/** Work out the numbers on the sheet, and keep the working so it can be shown. */
export function statsFor(s: Sheet): Stats {
  const why: Record<keyof StatBlock, string[]> = { evasion: [], hp: [], stress: [], armor: [], major: [], severe: [] }
  const out: StatBlock = { evasion: 0, hp: 0, stress: 0, armor: 0, major: 0, severe: 0 }
  const add = (k: keyof StatBlock, n: number, from: string) => { if (n) { out[k] += n; why[k].push(`${from} ${n > 0 && why[k].length ? '+' : ''}${n}`) } }

  const cls = find(srd.classes, s.class)
  add('evasion', cls?.evasion ?? 10, cls?.name ?? 'Base')
  add('hp', cls?.hp ?? 6, cls?.name ?? 'Base')
  add('stress', 6, 'Base')
  const armor = find(srd.armor, s.armor)
  if (armor) {
    add('armor', armor.score, armor.name); add('major', armor.major, armor.name); add('severe', armor.severe, armor.name)
    add('major', s.level, 'Level'); add('severe', s.level, 'Level')
  } else { add('major', s.level, 'Level, unarmoured'); add('severe', 2 * s.level, 'Twice level, unarmoured') }

  const traits = { ...s.traits }
  for (const item of [armor, ...[s.primary, s.secondary].map((w) => find(srd.weapons, w))])
    for (const f of item?.features ?? [])
      for (const [, n, what] of f.text.matchAll(/([+-]\d+) to (Evasion|Armor Score|Agility|Strength|Finesse|Instinct|Presence|Knowledge)\b/g)) {
        if (what === 'Evasion') add('evasion', +n, item!.name)
        else if (what === 'Armor Score') add('armor', +n, item!.name)
        else { const t = what.toLowerCase() as Trait; if (traits[t] !== undefined) traits[t]! += +n }
      }

  const has = (name: string) => heritageFeatures(s).some((f) => f.name === name)
  const proficiency = s.level >= 8 ? 4 : s.level >= 5 ? 3 : s.level >= 2 ? 2 : 1
  if (has('Nimble')) add('evasion', 1, 'Nimble')
  if (has('Endurance')) add('hp', 1, 'Endurance')
  if (has('High Stamina')) add('stress', 1, 'High Stamina')
  if (has('Shell')) { add('major', proficiency, 'Shell'); add('severe', proficiency, 'Shell') }
  const sub = find(srd.subclasses, s.subclass)?.name
  if (sub === 'Stalwart') { add('major', 1, 'Unwavering'); add('severe', 1, 'Unwavering') }
  if (sub === 'Vengeance') add('stress', 1, 'At Ease')
  if (sub === 'School of War') add('hp', 1, 'Battlemage')

  for (const k of Object.keys(out) as (keyof StatBlock)[]) {
    add(k, s.adjust[k] ?? 0, 'Adjustment')
    if (s.fixed[k] !== undefined) { out[k] = s.fixed[k]!; why[k] = ['Set by hand'] }
  }
  return { ...out, traits, why }
}

/** The weapons and armour the rules suggest for a class. */
export const usualKit = (c: SrdClass): Pick<Sheet, 'primary' | 'secondary' | 'armor'> =>
  ({ primary: find(srd.weapons, c.suggested.primary)?.name, secondary: find(srd.weapons, c.suggested.secondary)?.name, armor: find(srd.armor, c.suggested.armor)?.name })
/** Each class starts with one of two odd things, which the rules write as "a this or a that". */
export const keepsakes = (c: SrdClass): string[] => c.items.split(' or ').map((x) => x[0].toUpperCase() + x.slice(1))

/** Ancestry features, allowing for mixed ancestry (first feature of one, second of the other). */
export function heritageFeatures(s: Sheet): Feature[] {
  const a = find(srd.ancestries, s.ancestry), b = find(srd.ancestries, s.ancestry2)
  return b ? [a?.features[0], b.features[1]].filter((f): f is Feature => !!f) : a?.features ?? []
}

/** Things worth fixing before play. Advice, never a block: tables have house rules. */
export function sheetGaps(s: Sheet): string[] {
  const out: string[] = []
  const cls = find(srd.classes, s.class)
  if (Object.keys(s.fixed).length >= 5) return out // homebrew: the rules below don't apply
  if (!cls) out.push('No class chosen')
  if (cls && !s.subclass) out.push('No subclass chosen')
  if (!s.ancestry) out.push('No ancestry chosen')
  if (!s.community) out.push('No community chosen')
  const missing = (['agility', 'strength', 'finesse', 'instinct', 'presence', 'knowledge'] as Trait[]).filter((t) => s.traits[t] === undefined)
  if (missing.length) out.push(`${missing.map((t) => t[0].toUpperCase() + t.slice(1)).join(' and ')} ${missing.length > 1 ? 'are' : 'is'} blank`)
  if (s.level === 1) {
    if (!missing.length && Object.values(s.traits).sort((a, b) => b! - a!).join() !== STANDARD_TRAITS.join()) out.push('Traits don’t match the standard +2, +1, +1, 0, 0, −1')
    if (s.experiences.length < 2) out.push('Needs two Experiences')
    const allowed = s.subclass && find(srd.subclasses, s.subclass)?.name === 'School of Knowledge' ? 3 : 2
    if (s.cards.length !== allowed) out.push(`Has ${s.cards.length} domain cards, expected ${allowed}`)
  }
  const sub = find(srd.subclasses, s.subclass)
  for (const w of [s.primary, s.secondary].map((n) => find(srd.weapons, n)))
    if (w?.kind === 'Magical' && cls && !sub?.spellcast) out.push(`${w.name} is magical, which needs a subclass with a Spellcast trait`)
  const primary = find(srd.weapons, s.primary)
  if (primary?.burden === 'Two-Handed' && s.secondary && cls?.name !== 'Warrior') out.push(`${primary.name} takes both hands, so there’s no room for a ${s.secondary}`)
  for (const c of s.cards.map((n) => find(srd.cards, n)))
    if (c && cls && !cls.domains.includes(c.domain)) out.push(`${c.name} is a ${c.domain} card, which ${cls.name}s don’t use`)
  return out
}

export const signed = (n?: number) => (n === undefined ? '–' : n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0')
