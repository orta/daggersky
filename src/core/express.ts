import { EVENTS, QUOTES } from '../data/experiences'
import { emptySheet, type Sheet } from './model'
import { fillTraits, keepsakes, usualKit } from './rules'
import { find, srd } from './srd'

// Express asks for a class, ancestry, community, traits and name, and fills in the rest from here.
// Picks are ones that are easy to play the first time, not the strongest.

/** Ancestries whose features mostly help in a fight. They get the first subclass, and the others the second. */
const FIGHTERS = ['Drakona', 'Dwarf', 'Firbolg', 'Galapa', 'Giant', 'Katari', 'Orc', 'Simiah', 'Goblin']
const SUBCLASS: Record<string, [string, string]> = {
  Bard: ['Troubadour', 'Wordsmith'], Druid: ['Warden of the Elements', 'Warden of Renewal'], Guardian: ['Vengeance', 'Stalwart'],
  Ranger: ['Wayfinder', 'Wayfinder'], // Beastbound needs a second sheet, for the animal
  Rogue: ['Nightwalker', 'Syndicate'], Seraph: ['Divine Wielder', 'Winged Sentinel'], Sorcerer: ['Primal Origin', 'Elemental Origin'],
  Warrior: ['Call of the Slayer', 'Call of the Brave'], Wizard: ['School of War', 'School of Knowledge'],
}
const CARDS: Record<string, { battle: string; story?: string }> = {
  Arcana: { battle: 'Rune Ward', story: 'Wall Walk' }, Blade: { battle: 'Get Back Up' }, Bone: { battle: 'I See It Coming' },
  Codex: { battle: 'Book of Ava', story: 'Book of Illiat' }, Grace: { battle: 'Enrapture', story: 'Deft Deceiver' },
  Midnight: { battle: 'Rain of Blades', story: 'Pick and Pull' }, Sage: { battle: 'Vicious Entangle', story: 'Nature\'s Tongue' },
  Splendor: { battle: 'Bolt Beacon', story: 'Mending Touch' }, Valor: { battle: 'I Am Your Shield' },
}
/** Communities that live by their wits or their words. Their first domain gives the story card, rather than the battle one. */
const TALKERS = ['Highborne', 'Loreborne', 'Orderborne', 'Slyborne', 'Wanderborne']

/** What to fill in, leaving alone anything that's been chosen. Empty until there's a class. */
export function expressPicks(s: Sheet): Partial<Sheet> {
  const cls = find(srd.classes, s.class)
  if (!cls) return {}
  const out: Partial<Sheet> = {}
  if (!s.subclass) out.subclass = SUBCLASS[cls.name][FIGHTERS.includes(s.ancestry ?? '') ? 0 : 1]
  const traits = fillTraits(s.traits, cls.suggested.traits)
  if (traits !== s.traits) out.traits = traits
  const kit = usualKit(cls)
  if (!s.primary) { out.primary = kit.primary; if (!s.secondary && kit.secondary) out.secondary = kit.secondary }
  if (!s.armor) out.armor = kit.armor
  if (s.inventory.join() === emptySheet().inventory.join()) out.inventory = [...s.inventory, keepsakes(cls)[0], 'Minor Health Potion']

  const [a, b] = cls.domains.map((d) => CARDS[d]), talks = TALKERS.includes(s.community ?? '')
  const split = (talks && a.story) || !b.story ? [a.story, b.battle] : [a.battle, b.story]
  const cards = top(s.cards, [...split, a.battle, b.battle], (out.subclass ?? s.subclass) === 'School of Knowledge' ? 3 : 2)
  if (cards) out.cards = cards

  // One thing that happened to them, and one thing they'd say.
  const ideas = [EVENTS[s.community ?? '']?.[0], QUOTES[cls.name][0]], named = (i: number) => !!s.experiences[i]?.name.trim()
  if (!named(0) || !named(1)) out.experiences = [...ideas.map((idea, i) => (named(i) ? s.experiences[i] : idea && { name: idea.text, bonus: 2 })).filter((x) => !!x), ...s.experiences.slice(2)]
  return out
}
/** Tops a list up to `count`, or nothing if it's already there. */
function top(have: string[], from: (string | undefined)[], count: number): string[] | undefined {
  if (have.length >= count) return undefined
  return [...have, ...new Set(from.filter((x): x is string => !!x && !have.includes(x)))].slice(0, count)
}

/** What Express filled in, and what was there before. */
export interface Given { picks: Partial<Sheet>; before: Partial<Sheet> }

export function give(s: Sheet): Given | undefined {
  const picks = expressPicks(s), keys = Object.keys(picks) as (keyof Sheet)[]
  return keys.length ? { picks, before: Object.fromEntries(keys.map((k) => [k, s[k]])) } : undefined
}
/** Takes back whatever Express filled in, except what's been changed since. */
export function takeBack(s: Sheet, { picks, before }: Given): Sheet {
  const out = { ...s } as Record<string, unknown>
  for (const k of Object.keys(picks) as (keyof Sheet)[]) if (JSON.stringify(s[k]) === JSON.stringify(picks[k])) out[k] = before[k] ?? emptySheet()[k]
  return out as unknown as Sheet
}
