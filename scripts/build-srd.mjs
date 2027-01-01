// Rebuilds src/data/srd.json from a clone of https://github.com/seansbox/daggerheart-srd
//   node scripts/build-srd.mjs ../daggerheart-srd
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const root = join(process.argv[2] ?? '../daggerheart-srd', '.build/03_json')
const load = (f) => JSON.parse(readFileSync(join(root, `${f}.json`), 'utf8').replace(/^\uFEFF/, ''))
const feats = (list = []) => list.map(({ name, text }) => ({ name, text }))
const questions = (list = []) => list.map((q) => q.question)

const srd = {
  classes: load('classes').map((c) => ({
    name: c.name, blurb: c.description.split('\n')[0], domains: [c.domain_1, c.domain_2],
    evasion: +c.evasion, hp: +c.hp, items: c.items, subclasses: [c.subclass_1, c.subclass_2],
    suggested: {
      traits: c.suggested_traits.split(',').map((n) => +n), primary: c.suggested_primary,
      secondary: c.suggested_secondary ?? '', armor: c.suggested_armor,
    },
    hope: { name: c.hope_feature_name, text: c.hope_feature_text },
    features: feats(c.feature), background: questions(c.background), connections: questions(c.connection),
  })),
  subclasses: load('subclasses').map((s) => ({
    name: s.name, blurb: s.description.replace(/^_|_$/g, ''), spellcast: s.spellcast_trait ?? '', foundation: feats(s.foundation),
    specialization: feats(s.specialization), mastery: feats(s.mastery),
  })),
  ancestries: load('ancestries').map((a) => ({ name: a.name, blurb: a.description.split('\n')[0], features: feats(a.feature) })),
  communities: load('communities').map((c) => ({ name: c.name, blurb: c.description.split('\n')[0], note: c.note, features: feats(c.feature) })),
  weapons: load('weapons').map((w) => ({
    name: w.name, tier: +w.tier, slot: w.primary_or_secondary, kind: w.physical_or_magical, trait: w.trait,
    range: w.range, damage: w.damage, burden: w.burden, features: feats(w.feature),
  })),
  armor: load('armor').map((a) => {
    const [major, severe] = a.base_thresholds.split('/').map((n) => +n)
    return { name: a.name, tier: +a.tier, major, severe, score: +a.base_score, features: feats(a.feature) }
  }),
  cards: load('abilities').map((a) => ({ name: a.name, domain: a.domain, level: +a.level, type: a.type, recall: +a.recall, text: a.text })),
}
writeFileSync('src/data/srd.json', JSON.stringify(srd))
console.log(Object.entries(srd).map(([k, v]) => `${k}: ${v.length}`).join(', '))
