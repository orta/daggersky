import { TRAITS, type Sheet } from '../core/model'
import { heritageFeatures, sheetGaps, signed, statsFor } from '../core/rules'
import { find, srd, type Feature } from '../core/srd'
import { Prose, Slots } from './bits'

const Features = ({ title, from, list }: { title: string; from?: string; list: Feature[] }) =>
  list.length ? <section><h3>{title}{from && <small>{from}</small>}</h3>{list.map((f) => <details><summary>{f.name}</summary><Prose text={f.text} /></details>)}</section> : null

export const heritage = (s: Sheet) => [[s.ancestry, s.ancestry2].filter(Boolean).join(' and '), s.class?.toLowerCase()].filter(Boolean).join(' ')
export const traitName = (t: string) => t[0].toUpperCase() + t.slice(1)

export function Trackers({ sheet, onChange }: { sheet: Sheet; onChange?: (s: Sheet) => void }) {
  const st = statsFor(sheet), m = sheet.marks
  const set = onChange && ((k: 'hp' | 'stress' | 'armor' | 'hope') => (n: number) => onChange({ ...sheet, marks: { ...m, [k]: n } }))
  return (
    <div class="trackers">
      <Slots label="Hit Points" value={m.hp} max={st.hp} onChange={set?.('hp')} />
      <Slots label="Stress" value={m.stress} max={st.stress} onChange={set?.('stress')} />
      {(st.armor > 0 || m.armor > 0) && <Slots label="Armour" value={m.armor} max={st.armor} onChange={set?.('armor')} />}
      <Slots label="Hope" kind="hope" value={m.hope} max={6} onChange={set?.('hope')} />
    </div>
  )
}

export function SheetView({ sheet, onChange, showGaps }: { sheet: Sheet; onChange?: (s: Sheet) => void; showGaps?: boolean }) {
  const st = statsFor(sheet)
  const cls = find(srd.classes, sheet.class), sub = find(srd.subclasses, sheet.subclass), com = find(srd.communities, sheet.community)
  const gaps = showGaps ? sheetGaps(sheet) : []
  const weapons = [sheet.primary, sheet.secondary].filter((w): w is string => !!w).map((n) => ({ n, w: find(srd.weapons, n) }))
  const nums: [string, string | number, string[] | undefined][] = [
    ['Evasion', st.evasion, st.why.evasion], ['Armour', st.armor, st.why.armor],
    ['Major damage', `${st.major}+`, st.why.major], ['Severe damage', `${st.severe}+`, st.why.severe],
  ]
  return (
    <article class="sheet">
      <p class="lede">Level {sheet.level} {heritage(sheet) || 'adventurer'}{sheet.subclass && `, ${sheet.subclass}`}{sheet.community && `, ${sheet.community}`}{sheet.pronouns && `. ${sheet.pronouns}`}</p>
      {gaps.length > 0 && <div class="gaps"><strong>To sort out</strong><ul>{gaps.map((g) => <li>{g}</li>)}</ul></div>}
      <dl class="traits">{TRAITS.map((t) => <div><dt>{traitName(t)}</dt><dd>{signed(st.traits[t])}</dd></div>)}</dl>
      <dl class="numbers">{nums.map(([k, v, why]) => <div title={why?.join(', ')}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <Trackers sheet={sheet} onChange={onChange} />
      <div class="sheet-cols">
        <div>
          {weapons.length > 0 && <section><h3>Weapons</h3>{weapons.map(({ n, w }) => <div class="item"><strong>{n}</strong>{w && <span>{w.trait} {signed(st.traits[w.trait.toLowerCase() as 'agility'])}, {w.range}, {w.damage.replace('phy', 'physical').replace('mag', 'magic')}, {w.burden.toLowerCase()}</span>}{w?.features.map((f) => <span><em>{f.name}:</em> {f.text}</span>)}</div>)}</section>}
          {sheet.experiences.length > 0 && <section><h3>Experiences</h3><ul class="bare">{sheet.experiences.map((e) => <li>{e.name} <b>{signed(e.bonus)}</b></li>)}</ul></section>}
          <section><h3>Carrying</h3><ul class="bare">{sheet.armor && <li>{sheet.armor}</li>}{sheet.inventory.map((i) => <li>{i}</li>)}<li>Gold: {[[sheet.marks.handfuls, 'handful'], [sheet.marks.bags, 'bag'], [sheet.marks.chests, 'chest']].filter(([n]) => n).map(([n, w]) => `${n} ${w}${n === 1 ? '' : 's'}`).join(', ') || 'none'}</li></ul></section>
          {sheet.description && <section><h3>Looks</h3><Prose text={sheet.description} /></section>}
          {sheet.background.length > 0 && <section><h3>Background</h3>{sheet.background.map((q) => <div class="qa"><p>{q.question}</p><Prose text={q.answer} /></div>)}</section>}
          {sheet.connections.length > 0 && <section><h3>Connections</h3>{sheet.connections.map((q) => <div class="qa"><p>{q.question}</p><Prose text={q.answer} /></div>)}</section>}
        </div>
        <div>
          {sheet.cards.length > 0 && <section><h3>Domain cards</h3>{sheet.cards.map((n) => { const c = find(srd.cards, n); return c ? <details><summary>{c.name}<small>{c.domain} {c.type.toLowerCase()}, recall {c.recall}</small></summary><Prose text={c.text} /></details> : <div class="item"><strong>{n}</strong></div> })}</section>}
          <Features title="Features" list={sheet.features} />
          {cls && <Features title="Class" from={cls.name} list={[{ ...cls.hope, name: `${cls.hope.name} (Hope)` }, ...cls.features]} />}
          {sub && <Features title="Subclass" from={sub.name} list={sub.foundation} />}
          <Features title="Ancestry" from={sheet.ancestry} list={heritageFeatures(sheet)} />
          {com && <Features title="Community" from={com.name} list={com.features} />}
        </div>
      </div>
    </article>
  )
}
