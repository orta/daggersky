import raw from '../data/srd.json'

export interface Feature { name: string; text: string }
export interface SrdClass {
  name: string; blurb: string; domains: string[]; evasion: number; hp: number; items: string; subclasses: string[]
  suggested: { traits: number[]; primary: string; secondary: string; armor: string }
  hope: Feature; features: Feature[]; background: string[]; connections: string[]
}
export interface Subclass { name: string; blurb: string; spellcast: string; foundation: Feature[]; specialization: Feature[]; mastery: Feature[] }
export interface Heritage { name: string; blurb: string; features: Feature[] }
export interface Weapon { name: string; tier: number; slot: string; kind: string; trait: string; range: string; damage: string; burden: string; features: Feature[] }
export interface Armor { name: string; tier: number; major: number; severe: number; score: number; features: Feature[] }
export interface Card { name: string; domain: string; level: number; type: string; recall: number; text: string }

export const srd = raw as {
  classes: SrdClass[]; subclasses: Subclass[]; ancestries: Heritage[]; communities: Heritage[]
  weapons: Weapon[]; armor: Armor[]; cards: Card[]
}

/** Loose key, so "warden-renewal", "Warden of Renewal" and "warden of renewal" all meet. */
export const looseKey = (s: string) =>
  s.toLowerCase().replace(/['’]/g, '').split(/[^a-z0-9]+/).filter((w) => w && !['of', 'the', 'armor', 'armour'].includes(w)).join('-')

export function find<T extends { name: string }>(list: T[], name?: string): T | undefined {
  if (!name) return undefined
  const key = looseKey(name)
  return list.find((x) => x.name === name) ?? list.find((x) => looseKey(x.name) === key)
}
