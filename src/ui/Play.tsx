import type { ComponentChildren } from 'preact'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { lineage, partyAt, withSheet, type Member } from '../core/history'
import { slugId, type Campaign, type Session, type Sheet } from '../core/model'
import { statsFor } from '../core/rules'
import {
  behind, callName, emptyPrep, hpFor, inOrder, isMinion, MODES, QUICK_FOES, sceneSeconds, scenesFromNotes, settle, startPlay, totalSeconds, whoIs,
  type Foe, type Mode, type Play, type Prep, type Scene,
} from '../core/scenes'
import type { CampaignStore } from '../core/store'
import { suggestNames } from '../data/names'
import { go } from './App'
import { Dialog, Field, Prose, Slots } from './bits'
import { Mark } from './Mark'
import { Portrait } from './Photo'
import { SheetView } from './Sheet'

export const MODE_NAMES: Record<Mode, string> = { story: 'Story', battle: 'Battle', rest: 'Rest' }
const mins = (seconds: number) => Math.round(seconds / 60)
const clock = (seconds: number) => `${Math.floor(seconds / 3600)}:${String(Math.floor(seconds / 60) % 60).padStart(2, '0')}`
const STAR = 'M0-10L2.400-2.400 8 0 2.400 2.400 0 12-2.400 2.400-8 0-2.400-2.400z'

/* ---- What the rules say, in few words ---- */

const SMALL = ['A foe attacks.', 'They mark a Stress.', 'Someone or something new turns up.', 'The stakes go up.']
const BIG = ['They’re in danger right now.', 'Several foes turn on them.', 'They’re cut off from the others.', 'They lose a chance for good.']
const OUTCOMES: { name: string; short: string; text: string; ideas?: string[]; fear?: boolean; won: boolean }[] = [
  { name: 'Success with Hope', short: 'Yes, and…', text: 'They get what they wanted, and they gain a Hope. Show how the world reacts.', won: true },
  { name: 'Success with Fear', short: 'Yes, but…', text: 'They get what they wanted, and it costs them something small.', ideas: SMALL, fear: true, won: true },
  { name: 'Failure with Hope', short: 'No, but…', text: 'They don’t get it, and something small goes wrong. They gain a Hope. Then it’s your move.', ideas: SMALL, won: false },
  { name: 'Failure with Fear', short: 'No, and…', text: 'They don’t get it, and it gets worse. Then it’s your move.', ideas: BIG, fear: true, won: false },
  { name: 'Critical success', short: 'Both dice match', text: 'It works, with a bonus you choose. They gain a Hope and clear a Stress. If it was an attack, add the highest the damage dice could roll.', won: true },
]
const MOVES = ['Show how the world reacts.', 'Ask a question, and build on the answer.', 'Have someone act on what they want.', 'Hint at trouble that’s coming.', 'Reveal something they won’t like.', 'Change the place: a fire, a flood, a locked door.', 'Use something from a character’s past.', 'Ask someone to mark a Stress.']
const FIXES: Prep['fixes'] = [
  { problem: 'Nobody knows what to do', fix: 'Something happens. Someone runs in, a noise comes from outside, a person they know asks for help.' },
  { problem: 'They’ve gone somewhere you didn’t plan', fix: 'Say yes. Then move the next thing you planned to where they are.' },
  { problem: 'One player is doing all the talking', fix: 'Thank them, then ask someone else by name what they’re doing while that happens.' },
  { problem: 'Someone has gone quiet', fix: 'Have a character in the story speak to theirs, by name, and ask them something.' },
  { problem: 'You can’t remember a rule', fix: 'Pick a trait, say “Difficulty 12”, and keep going. Look it up later.' },
  { problem: 'A fight is dragging', fix: 'The foes run, give up, or something ends it. Or halve the Hit Points they have left.' },
  { problem: 'You’re running out of time', fix: 'Skip the optional scenes and go to the one the evening needs most.' },
]
const TRAIT_USES = [['Agility', 'Sprint, leap, keep your footing'], ['Strength', 'Lift, smash, grapple'], ['Finesse', 'Hide, tinker, steer'], ['Instinct', 'Notice, sense a lie, find the way'], ['Presence', 'Charm, perform, deceive'], ['Knowledge', 'Remember, work out, understand']]
const DIFFICULTIES = [['5', 'Hear a loud noise, win over a friendly neighbour'], ['10', 'Spot an average liar, leap your own height'], ['15', 'Break down a wooden door, charm a wary stranger'], ['20', 'Disarm a complicated trap, sense an assassin'], ['25', 'Turn an enemy against their ruler'], ['30', 'Talk a hostile god into a favour']]

type Panel = 'stuck' | 'roll' | 'jot' | 'rules' | 'clues' | 'secret' | 'foe' | 'here' | 'end' | ''

interface Props { store: CampaignStore; c: Campaign; session: Session; /** The session's own page. */ home: string; /** Tells this campaign's copies on this computer apart. */ place: string }

export function PlayView({ store, c, session: s, home, place }: Props) {
  const play = c.plays.find((p) => p.id === s.id)
  const note = c.notes.find((n) => n.id === `session.${s.id}`) ?? { id: `session.${s.id}`, body: '' }
  const prep = c.preps.find((p) => p.id === s.id) ?? emptyPrep(s.id)
  const scenes = useMemo(() => { const own = inOrder(c.scenes, s.id); return own.length ? own : scenesFromNotes(s.id, note.body) }, [c.scenes, s.id, note.body])
  const party = partyAt(c.sessions, s.id)
  const earlier = lineage(c.sessions, s.id).slice(0, -1).reverse().map((x) => c.notes.find((n) => n.id === `session.${x.id}`)?.fear).find((f) => f !== undefined)
  const fear = note.fear ?? earlier ?? Math.min(12, party.length)
  const [now, setNow] = useState(Date.now)
  const [ready, setReady] = useState(false)
  const copy = `daggersky:play:${place}/${s.id}`

  // Everything that changes in play goes through here, so the copy on this computer knows it's newer.
  const change = (fn: (p: Play) => Play) => { const p = store.campaign!.plays.find((x) => x.id === s.id); if (p) store.setPlay({ ...fn(p), at: new Date().toISOString() }) }
  const setFear = (n: number) => { const old = store.campaign!.notes.find((x) => x.id === note.id) ?? note; store.setNote({ ...old, fear: Math.min(12, Math.max(0, n)) }); change((p) => p) }
  const setSheet = (id: string, sheet: Sheet) => { const at = store.campaign!.sessions.find((x) => x.id === s.id)!; store.setSession(withSheet(at, id, sheet)); change((p) => p) }

  // Bring back anything that never reached the server, such as when the connection dropped and the page was closed.
  useEffect(() => {
    try {
      const old = JSON.parse(localStorage.getItem(copy) ?? 'null')
      if (old && !old.saved && old.play?.at >= (play?.at ?? '')) {
        store.setPlay(old.play)
        if (Number.isInteger(old.fear)) store.setNote({ ...note, fear: old.fear })
        let at = s
        for (const m of party) if (old.marks?.[m.id] && JSON.stringify(old.marks[m.id]) !== JSON.stringify(m.sheet.marks)) at = withSheet(at, m.id, { ...m.sheet, marks: old.marks[m.id] })
        if (at !== s) store.setSession(at)
      }
    } catch (e) { console.warn(e) }
    setReady(true)
    const tick = setInterval(() => { setNow(Date.now()); if (store.save === 'failed') store.retry() }, 15_000)
    return () => clearInterval(tick)
  }, [])
  useEffect(() => {
    if (ready && play) try { localStorage.setItem(copy, JSON.stringify({ play, fear, marks: Object.fromEntries(party.map((m) => [m.id, m.sheet.marks])), saved: store.save === 'saved' })) } catch {}
  })

  if (!ready) return <main class="play" />
  const shared = { store, c, s, home, prep, scenes, party, fear, setFear, change, setSheet }
  return play && !play.endedAt ? <Table {...shared} play={play} now={Math.max(now, Date.parse(play.at) || 0)} /> : <Before {...shared} play={play} />
}

/** Practising: the same screen, with notes to leave in place of a record to keep. */
interface Rehearsal { count: number; state: 'writing' | 'waiting' | 'back'; near: boolean; /** Its own windows, which share this screen's colours. */ windows: ComponentChildren; onNotes: () => void; onNote: () => void }
interface Shared { store: CampaignStore; c: Campaign; s: Session; home: string; prep: Prep; scenes: Scene[]; party: Member[]; fear: number; setFear: (n: number) => void; change: (fn: (p: Play) => Play) => void; setSheet: (id: string, sheet: Sheet) => void }
const photoOf = (c: Campaign, id: string) => c.photos.find((p) => p.id === id)?.image
const flip = (list: string[], x: string) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x])

/* ---- Before it starts ---- */

function Before({ store, c, s, home, scenes, party, fear, setFear, play }: Shared & { play?: Play }) {
  const [away, setAway] = useState<string[]>(play?.away ?? [])
  const total = scenes.reduce((n, x) => n + (x.minutes ?? 0), 0)
  const begin = () => {
    setFear(fear)
    const t = Date.now()
    store.setPlay(play ? { ...play, away, endedAt: undefined, since: new Date(t).toISOString(), at: new Date(t).toISOString() } : { ...startPlay(s.id, scenes[0].id, t), away }, 0)
  }
  return <main class="play before" data-mode="story">
    <div>
      <p><a href={home}>Back to the session</a></p>
      <h1>{s.title}</h1>
      <p class="lede">{play ? 'You’ve finished this one. You can pick it up where you stopped.' : `${scenes.length} ${scenes.length === 1 ? 'scene' : 'scenes'}${total ? `, about ${total} minutes` : ''}. First up: ${scenes[0].title}.`}</p>
      {party.length > 0 && <section><h2>Who’s here?</h2><Here c={c} party={party} away={away} onChange={setAway} /></section>}
      <section><h2>Your Fear</h2><p class="hint">Fear carries over from one session to the next. A new campaign starts with 1 for each character.</p><Slots label="Fear" kind="fear" value={fear} max={12} onChange={setFear} /></section>
      <button class="primary big" onClick={begin}>{play ? 'Carry on' : 'Begin'}</button>
      <p class="hint">The clock starts when you choose this. Everything you mark is saved as you go, and it’s all still here if you close the laptop.</p>
    </div>
  </main>
}

function Here({ c, party, away, onChange }: { c: Campaign; party: Member[]; away: string[]; onChange: (away: string[]) => void }) {
  return <ul class="here">{party.map((m) => <li><label><input type="checkbox" checked={!away.includes(m.id)} onChange={() => onChange(flip(away, m.id))} /><Portrait photo={photoOf(c, m.id)} sheet={m.sheet} /><span><strong>{m.sheet.name}</strong>{m.sheet.player}</span></label></li>)}</ul>
}

/* ---- At the table ---- */

export function Table(p: Shared & { play: Play; now: number; rehearsal?: Rehearsal }) {
  const { rehearsal: reh, store, c, home, prep, scenes, fear, setFear, change, setSheet, play, now } = p
  const [panel, setPanel] = useState<Panel>('')
  const [who, setWho] = useState('')
  const at = Math.max(0, scenes.findIndex((x) => x.id === play.scene)), scene = scenes[at], next = scenes[at + 1]
  const mode = play.modes[scene.id] ?? scene.mode
  const party = p.party.filter((m) => !play.away.includes(m.id))
  const part = scene.part ?? scene.title
  const had = play.spotlight[part] ?? []
  const spent = sceneSeconds(play, scene.id, now), late = behind(play, scenes, now), planned = scenes.reduce((n, x) => n + (x.optional ? 0 : x.minutes ?? 0), 0)
  const main = useRef<HTMLDivElement>(null)

  const setMode = (m: Mode) => change((x) => ({ ...x, modes: { ...x.modes, [scene.id]: m } }))
  const toggleBattle = () => change((x) => { const on = scenes.find((y) => y.id === x.scene) ?? scene; return { ...x, modes: { ...x.modes, [on.id]: (x.modes[on.id] ?? on.mode) === 'battle' ? 'story' : 'battle' } } })
  /** From wherever the session is now, so quick key presses all count. */
  const step = (by: number) => change((x) => { const to = scenes[scenes.findIndex((y) => y.id === x.scene) + by]; return to ? { ...settle(x, Date.now()), scene: to.id } : x })
  const open = (id: string) => { if (id !== scene.id) change((x) => ({ ...settle(x, Date.now()), scene: id })) }
  const pause = () => change((x) => settle(x, Date.now(), !x.since))
  const spotlight = (id: string) => change((x) => ({ ...x, spotlight: { ...x.spotlight, [part]: flip(x.spotlight[part] ?? [], id) } }))
  const count = (id: string, by: number, max: number) => change((x) => ({ ...x, trackers: { ...x.trackers, [id]: Math.min(max, Math.max(0, (x.trackers[id] ?? 0) + by)) } }))
  const clue = (id: string) => change((x) => ({ ...x, clues: flip(x.clues, id) }))

  useEffect(() => { main.current?.querySelectorAll('.col').forEach((e) => { e.scrollTop = 0 }) }, [scene.id])
  useLayoutEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]') || (e.target as HTMLElement).closest?.('input, textarea, select')) return
      const to = ({ s: 'stuck', r: 'roll', j: reh ? '' : 'jot', l: 'rules' } as Record<string, Panel>)[e.key.toLowerCase()]
      if (to) setPanel(to)
      else if (reh && e.key.toLowerCase() === 'n') reh.onNote()
      else if (e.key.toLowerCase() === 'b') toggleBattle()
      else if (e.key === 'ArrowRight') step(1)
      else if (e.key === 'ArrowLeft') step(-1)
      else return
      e.preventDefault()
    }
    addEventListener('keydown', on)
    return () => removeEventListener('keydown', on)
  })

  const close = () => setPanel('')
  const sheet = p.party.find((m) => m.id === who)
  const quiet = party.filter((m) => !had.includes(m.id))
  const cut = late > 300 && !reh ? scenes.slice(at).find((x) => x.cut)?.cut ?? 'Skip an optional scene, or end this one early.' : ''

  return <main class={reh ? 'play rehearsing' : 'play'} data-mode={mode}>
    <header>
      <div class="play-top">
        <a class="leave" href={home}>Leave</a>
        <SceneLine scenes={scenes} play={play} now={now} at={at} onOpen={open} />
        <button class="clock" onClick={pause} title={play.since ? 'Pause the clock' : 'Start the clock again'}>
          <strong>{play.since ? clock(totalSeconds(play, now)) : 'Paused'}</strong><span>{late > 300 ? `${mins(late)} min behind` : planned ? `of ${clock(planned * 60)}` : 'so far'}</span>
        </button>
      </div>
      <div class="play-tools">
        <Slots label="Fear" kind="fear" value={fear} max={12} onChange={setFear} />
        {prep.trackers.map((t) => <span class="counter" title={t.note}><span>{t.name}</span><button aria-label={`One less ${t.name}`} onClick={() => count(t.id, -1, t.max)}>−</button><strong>{play.trackers[t.id] ?? 0}/{t.max}</strong><button aria-label={`One more ${t.name}`} onClick={() => count(t.id, 1, t.max)}>+</button></span>)}
        {prep.clues.length > 0 && <button onClick={() => setPanel('clues')}>Clues {play.clues.length}/{prep.clues.length}</button>}
        {prep.secret && <button onClick={() => setPanel('secret')}>The secret</button>}
        <span class="gap" />
        <button class={reh ? '' : 'primary'} onClick={() => setPanel('stuck')}>Stuck? <kbd>S</kbd></button>
        <button onClick={() => setPanel('roll')}>A roll <kbd>R</kbd></button>
        {!reh && <button onClick={() => setPanel('jot')}>Jot <kbd>J</kbd></button>}
        <button onClick={() => setPanel('rules')}>Look up <kbd>L</kbd></button>
        {!reh && <button onClick={() => setPanel('end')}>End session</button>}
      </div>
      {reh && <div class="practice"><p><strong>Rehearsing.</strong> Only your notes are saved.</p>{reh.near && <span>Claude is here</span>}
        <button onClick={reh.onNote}>Note on this scene <kbd>N</kbd></button><button onClick={reh.onNotes}>{reh.state === 'back' ? 'See the new version' : reh.state === 'waiting' ? 'With Claude' : `Notes (${reh.count})`}</button></div>}
      {store.save === 'failed' && <p class="problem" role="alert">{reh ? 'Your notes aren’t saved yet.' : 'Not saved to your account yet. It’s safe on this computer, and it’ll keep trying.'} {reh && <button onClick={() => store.retry()}>Try again</button>} {store.signedOut ? <>You’ve been signed out. <a href="#/" target="_blank">Sign in from a new tab</a>, then come back to this one.</> : store.saveError}</p>}
    </header>

    <div class="stage" ref={main}>
      <div class="scene-head">
        <div>
          <p class="sub">{[scene.part !== scene.title && scene.part, scene.optional && 'Optional', `${at + 1} of ${scenes.length}`].filter(Boolean).join(' · ')}</p>
          <h1>{scene.title}</h1><Mark about="The scene" quote={scene.title} only />
        </div>
        <p class={scene.minutes && spent > scene.minutes * 60 ? 'scene-clock over' : 'scene-clock'}>{mins(spent)}{scene.minutes ? ` of ${scene.minutes}` : ''} min</p>
        <div class="modes" role="group" aria-label="How this scene is being run">{MODES.map((m) => <button aria-pressed={m === mode} onClick={() => setMode(m)}>{MODE_NAMES[m]}</button>)}</div>
      </div>
      {cut && <p class="cut"><strong>You’re {mins(late)} minutes behind.</strong> {cut}</p>}
      {scene.must && <p class="must"><span>Must happen</span>{scene.must}<Mark about="Must happen" quote={scene.must} /></p>}

      <div class="cols">
        {mode === 'battle' ? <Battle {...{ scene, prep, play, change, onAdd: () => setPanel('foe') }} /> : <Story {...{ scene, prep, play, change }} />}
        <div class="col">
          {mode === 'battle' && <BattleHelp scene={scene} />}
          {mode === 'rest' && <RestHelp fear={fear} setFear={setFear} party={party.length} level={Math.max(1, ...party.map((m) => m.sheet.level))} />}
          {mode === 'battle' && scene.beats.length > 0 && <Beats {...{ scene, play, change }} />}
          {scene.steer.length > 0 && <section><h2>How to steer</h2><ul>{scene.steer.map((x) => <li><Text text={x} /><Mark about="How to steer" quote={x} /></li>)}</ul></section>}
          {scene.trouble.length > 0 && <section><h2>Watch out</h2><dl class="trouble">{scene.trouble.map((x) => <div><dt>{x.if}</dt><dd><Text text={x.then} /></dd><Mark about="Watch out" quote={`${x.if}: ${x.then}`} /></div>)}</dl></section>}
          <People cast={prep.cast.filter((n) => scene.cast.includes(n.id))} />
          {mode === 'story' && !scene.cast.length && !scene.steer.length && !scene.trouble.length && <section><h2>If you’re not sure what’s next</h2><ul>{MOVES.slice(0, 4).map((x) => <li>{x}</li>)}</ul></section>}
        </div>
        <Side {...{ c, scene, prep, play, party: p.party, clue, had, spotlight }} />
      </div>

      <div class="onward">
        <p>{scene.moveOn?.when && <><strong>Move on when</strong> {scene.moveOn.when} </>}{scene.moveOn?.say && <q>{scene.moveOn.say.replace(/^[“"]|[”"]$/g, '')}</q>}<Mark about="Move on when" quote={[scene.moveOn?.when, scene.moveOn?.say].filter(Boolean).join(' / ')} /></p>
        {next ? <button class="primary" onClick={() => open(next.id)}>Next: {next.title} <kbd>→</kbd></button> : reh ? <button class="primary" onClick={reh.onNotes}>{reh.state === 'back' ? 'See the new version' : 'That’s the end: see your notes'}</button> : <button class="primary" onClick={() => setPanel('end')}>End session</button>}
      </div>
    </div>

    <ul class="strip" aria-label="The party">{party.map((m) => {
      const st = statsFor(m.sheet), k = m.sheet.marks, mark = (key: 'hp' | 'stress' | 'hope') => (n: number) => setSheet(m.id, { ...m.sheet, marks: { ...k, [key]: n } })
      const lit = had.includes(m.id), first = callName(m.sheet.name)
      return <li class={`${lit ? 'lit' : ''} ${k.hp >= st.hp ? 'fallen' : ''}`}>
        <div class="strip-head">
          <button class="face" onClick={() => setWho(m.id)} title={`${m.sheet.name}’s sheet`}><Portrait photo={photoOf(c, m.id)} sheet={m.sheet} /><span><strong>{first}</strong>{m.sheet.player}</span></button>
          <button class="lamp" aria-pressed={lit} aria-label={`${first} has had a moment`} title={lit ? `${first} has had a moment in this part` : `Mark that ${first} has had a moment`} onClick={() => spotlight(m.id)}><svg viewBox="-12 -13 24 28" aria-hidden="true"><path d={STAR} /></svg></button>
        </div>
        <Slots label="HP" value={k.hp} max={st.hp} onChange={mark('hp')} /><Slots label="Stress" value={k.stress} max={st.stress} onChange={mark('stress')} /><Slots label="Hope" kind="hope" value={k.hope} max={6} onChange={mark('hope')} />
        <p class="guard" title={`An attack hits on ${st.evasion} or more. Under ${st.major} damage marks 1 HP, ${st.major} or more marks 2, ${st.severe} or more marks 3.`}><span>Hit on <b>{st.evasion}</b></span><span>2 HP at <b>{st.major}</b>, 3 at <b>{st.severe}</b></span></p>
      </li>
    })}
      {play.away.length > 0 && <li class="absent"><button class="plain" onClick={() => setPanel('here')}>{play.away.length} not here</button></li>}
    </ul>

    {sheet && <Dialog title={sheet.sheet.name} wide onClose={() => setWho('')}><SheetView sheet={sheet.sheet} onChange={(x) => setSheet(sheet.id, x)} /></Dialog>}
    {panel === 'stuck' && <Stuck {...{ scene, prep, quiet, part, onClose: close }} />}
    {panel === 'roll' && <RollHelp {...{ scene, mode, fear, setFear, onClose: close }} />}
    {panel === 'jot' && <Jot onClose={close} jots={play.jots} onSave={(text) => change((x) => ({ ...x, jots: [...x.jots, { at: new Date().toISOString(), scene: scene.id, text }] }))} onRemove={(j) => change((x) => ({ ...x, jots: x.jots.filter((y) => y.at !== j.at || y.text !== j.text) }))} />}
    {panel === 'rules' && <Rules onClose={close} />}
    {panel === 'here' && <Dialog title="Who’s here?" onClose={close}><Here c={c} party={p.party} away={play.away} onChange={(away) => change((x) => ({ ...x, away }))} /></Dialog>}
    {panel === 'secret' && <Dialog title="The secret" wide onClose={close}><Prose text={prep.secret!} /><Mark about="The secret" quote={prep.secret!} shared /></Dialog>}
    {panel === 'clues' && <Dialog title={`Clues: ${play.clues.length} of ${prep.clues.length} found`} wide onClose={close}><Clues list={prep.clues} found={play.clues} onFind={clue} where={(id) => scenes.find((x) => x.clues.includes(id))?.title} /></Dialog>}
    {panel === 'foe' && <AddFoe {...{ prep, scene, play, change, onClose: close }} />}
    {panel === 'end' && <End {...p} onClose={close} />}
    {reh?.windows}
  </main>
}

/** The session as a line of stars. Battles burn purple, optional scenes are hollow. */
function SceneLine({ scenes, play, now, at, onOpen }: { scenes: Scene[]; play: Play; now: number; at: number; onOpen: (id: string) => void }) {
  const y = (i: number) => [62, 30, 48, 22, 58, 36, 68, 28, 52, 40][i % 10], x = (i: number) => ((i + 0.5) / scenes.length) * 100
  return <nav class="scene-line" aria-label="Scenes">
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <polyline points={scenes.map((_, i) => `${x(i)},${y(i)}`).join(' ')} /><polyline class="walked" points={scenes.slice(0, at + 1).map((_, i) => `${x(i)},${y(i)}`).join(' ')} />
    </svg>
    <ol>{scenes.map((s, i) => <li><button class={`${play.modes[s.id] ?? s.mode} ${s.optional ? 'optional' : ''} ${i !== at && sceneSeconds(play, s.id, now) > 0 ? 'seen' : ''}`} style={{ top: `${y(i)}%` }} aria-current={i === at ? 'step' : undefined} aria-label={s.title} title={`${s.title}${s.minutes ? `, ${s.minutes} min` : ''}${s.optional ? ', optional' : ''}`} onClick={() => onOpen(s.id)}><svg viewBox="-12 -13 24 28" aria-hidden="true"><path d={STAR} /></svg></button></li>)}</ol>
  </nav>
}

/** One line of prep. Bold and italics work, and it stays a single line of text. */
function Text({ text }: { text: string }) { return <Prose text={text} /> }

interface Working { scene: Scene; prep: Prep; play: Play; change: Shared['change'] }

function Beats({ scene, play, change }: Omit<Working, 'prep'>) {
  const done = play.done[scene.id] ?? []
  return <section><h2>Beats</h2><ul class="ticks">{scene.beats.map((b) => <li><label class={done.includes(b) ? 'done' : ''}><input type="checkbox" checked={done.includes(b)} onChange={() => change((x) => ({ ...x, done: { ...x.done, [scene.id]: flip(x.done[scene.id] ?? [], b) } }))} /><Text text={b} /></label><Mark about="Beats" quote={b} /></li>)}</ul></section>
}

function Story({ scene, prep, play, change }: Working) {
  const empty = !scene.read && !scene.beats.length && !scene.notes && !(scene.endings && prep.endings.length)
  return <div class="col">
    {scene.read && <section class="aloud"><h2>Read aloud</h2><Prose text={scene.read} /><Mark about="Read aloud" quote={scene.read} /></section>}
    {scene.endings && prep.endings.length > 0 && <section><h2>How it ends</h2><ul class="ticks endings">{prep.endings.map((e) => <li><label><input type="radio" name="ending" checked={play.ending === e.when} onChange={() => change((x) => ({ ...x, ending: e.when }))} /><div><strong>{e.when}</strong>{(play.ending === e.when || !play.ending) && <Prose text={e.text} />}</div></label><Mark about="Endings" quote={`${e.when}: ${e.text}`} shared /></li>)}</ul></section>}
    {scene.beats.length > 0 && <Beats {...{ scene, play, change }} />}
    {scene.notes && <section><h2>Notes</h2><Prose text={scene.notes} /><Mark about="Notes" quote={scene.notes} /></section>}
    {empty && <section><h2>Nothing written for this one</h2><p>Start by asking someone what their character is doing. The clock, the party and the help all still work, and “Jot” keeps anything you make up.</p></section>}
  </div>
}

function People({ cast }: { cast: Prep['cast'] }) {
  return cast.length ? <section><h2>People</h2>{cast.map((n) => <details class="npc" open={cast.length < 3}><summary><strong>{n.name}</strong>{n.play && <span>{n.play}</span>}<Mark about="People" quote={n.name} /></summary>{n.who && <p>{n.who}</p>}{n.wants && <p><b>Wants:</b> {n.wants}</p>}{n.lines.length > 0 && <ul>{n.lines.map((l) => <li><q>{l.replace(/^[“"]|[”"]$/g, '')}</q></li>)}</ul>}</details>)}</section> : null
}

function Side({ c, scene, prep, play, party, clue, had, spotlight }: { c: Campaign; scene: Scene; prep: Prep; play: Play; party: Member[]; clue: (id: string) => void; had: string[]; spotlight: (id: string) => void }) {
  const clues = prep.clues.filter((x) => scene.clues.includes(x.id))
  const hooks = scene.hooks.map((h) => ({ ...h, m: whoIs(party, h.who) })).filter((h) => !h.m || !play.away.includes(h.m.id))
  return <div class="col">
    {scene.rolls.length > 0 && <section><h2>Rolls</h2><ul class="rolls">{scene.rolls.map((r) => <li><b>{[r.trait, r.difficulty].filter(Boolean).join(' ') || 'No roll'}</b><div>{r.what}{r.then && <p class="sub">→ {r.then}</p>}{r.fail && <p class="sub">If not: {r.fail}</p>}</div><Mark about="Rolls" quote={[r.trait, r.difficulty, r.what].filter(Boolean).join(' ')} /></li>)}</ul></section>}
    {clues.length > 0 && <section><h2>Clues here</h2><Clues list={clues} found={play.clues} onFind={clue} /></section>}
    {hooks.length > 0 && <section><h2>For someone</h2><ul class="hooks">{hooks.map((h) => <li class={h.m && had.includes(h.m.id) ? 'done' : ''}>{h.m && <button onClick={() => spotlight(h.m!.id)} title="Mark that they’ve had a moment"><Portrait photo={photoOf(c, h.m.id)} sheet={h.m.sheet} /></button>}<div><strong>{h.m ? callName(h.m.sheet.name) : h.who}</strong>{h.m?.sheet.player && <span class="sub"> ({h.m.sheet.player})</span>}<Text text={h.text} /></div><Mark about="For someone" quote={`${h.who}: ${h.text}`} /></li>)}</ul></section>}
    {!scene.rolls.length && !clues.length && !hooks.length && <section><h2>Calling for a roll</h2><p>Pick a trait, then a Difficulty. <b>12</b> is a good guess.</p><dl class="uses">{TRAIT_USES.map(([t, u]) => <div><dt>{t}</dt><dd>{u}</dd></div>)}</dl></section>}
  </div>
}

function Clues({ list, found, onFind, where }: { list: Prep['clues']; found: string[]; onFind: (id: string) => void; where?: (id: string) => string | undefined }) {
  return <ul class="ticks">{list.map((x) => <li><label class={found.includes(x.id) ? 'done' : ''}><input type="checkbox" checked={found.includes(x.id)} onChange={() => onFind(x.id)} /><div><Text text={x.text} />{x.find && <p class="sub">{x.find}</p>}{where?.(x.id) && <p class="sub">{where(x.id)}</p>}</div></label><Mark about="Clues" quote={x.text} shared /></li>)}</ul>
}

/* ---- Battle ---- */

function Battle({ scene, prep, play, change, onAdd }: Working & { onAdd: () => void }) {
  const planned = scene.foes.flatMap((f) => { const foe = prep.foes.find((x) => x.id === f.foe); return foe ? [{ foe, count: f.count, extra: false }] : [] })
  const all = [...planned, ...play.extra.filter((x) => x.scene === scene.id).map((x) => ({ ...x, extra: true }))]
  const mark = (key: string, patch: Partial<{ hp: number; stress: number }>) => change((x) => ({ ...x, foes: { ...x.foes, [key]: { ...(x.foes[key] ?? { hp: 0, stress: 0 }), ...patch } } }))
  return <div class="col">
    <section><div class="section-head"><h2>Foes</h2><button onClick={onAdd}>Add a foe</button></div>
      {all.length === 0 && <p>No foes planned here. Add one and the numbers are filled in for you.</p>}
      {all.map(({ foe, count, extra }) => {
        const key = (i: number) => `${scene.id}:${foe.id}:${i}`, got = (i: number) => play.foes[key(i)] ?? { hp: 0, stress: 0 }, small = isMinion(foe)
        const gone = small ? got(0).hp >= count : Array.from({ length: count }, (_, i) => got(i).hp >= foe.hp).every(Boolean)
        return <article class={gone ? 'foe gone' : 'foe'}>
          <header><h3>{foe.name}</h3><span class="sub">{foe.type}</span>{extra && <button class="plain" onClick={() => change((x) => ({ ...x, extra: x.extra.filter((y) => y.foe.id !== foe.id) }))}>Take away</button>}</header>
          <p class="foe-numbers"><span>Hit it on <b>{foe.difficulty}</b></span><span>Attacks with <b>d20{foe.attack < 0 ? '−' : '+'}{Math.abs(foe.attack)}</b></span>{foe.weapon && <span>{foe.weapon}</span>}</p>
          {small ? <Slots label="Down" value={got(0).hp} max={count} onChange={(hp) => mark(key(0), { hp })} />
            : Array.from({ length: count }, (_, i) => { const m = got(i), down = m.hp >= foe.hp, hit = (n: number) => mark(key(i), { hp: Math.min(foe.hp, m.hp + n) }); return <div class={down ? 'one down' : 'one'}>
              {count > 1 && <strong>{foe.name} {i + 1}{down && ', down'}</strong>}{count === 1 && down && <strong>Down</strong>}
              <Slots label="HP" value={m.hp} max={foe.hp} onChange={(hp) => mark(key(i), { hp })} />
              {foe.stress > 0 && <Slots label="Stress" value={m.stress} max={foe.stress} onChange={(stress) => mark(key(i), { stress })} />}
              {!down && foe.major && foe.severe && <div class="damage" role="group" aria-label={`Damage to ${foe.name}${count > 1 ? ` ${i + 1}` : ''}`}><span>Damage</span><button onClick={() => hit(hpFor('minor'))}>1 to {foe.major - 1}</button><button onClick={() => hit(hpFor('major'))}>{foe.major} to {foe.severe - 1}</button><button onClick={() => hit(hpFor('severe'))}>{foe.severe} or more</button></div>}
            </div> })}
          {foe.features.length > 0 && <details open={all.length < 3}><summary>What it can do</summary><dl>{foe.features.map((f) => <div><dt>{f.name}</dt><dd>{f.text}</dd></div>)}</dl></details>}
          {!extra && <Mark about="Foes" quote={foe.name} />}
        </article>
      })}
    </section>
  </div>
}

function BattleHelp({ scene }: { scene: Scene }) {
  return <>
    {(scene.win || scene.lose) && <section>{scene.win && <p><b>They win</b> if {scene.win}<Mark about="They win if" quote={scene.win} /></p>}{scene.lose && <p><b>They lose:</b> {scene.lose}<Mark about="They lose" quote={scene.lose} /></p>}</section>}
    <section><h2>Your turn</h2>
      <p>There’s no turn order. You act when a player <b>fails</b> or rolls <b>with Fear</b>, or when you spend a Fear to cut in.</p>
      <ol><li>Pick one foe. It can move a little, then attack or use an action.</li><li>To attack, roll a <b>d20</b> and add its number. It hits if you reach the character’s <b>Hit on</b> number below.</li><li>Roll its damage. The line below <b>Hit on</b> says how many Hit Points that marks. Anything less marks 1. The player can mark an Armour Slot to take one off.</li><li>Spend a Fear for each extra foe. Then ask a player, by name, “What do you do?”</li></ol>
    </section>
  </>
}

function RestHelp({ fear, setFear, party, level }: { fear: number; setFear: (n: number) => void; party: number; level: number }) {
  const some = `1d4+${level >= 8 ? 4 : level >= 5 ? 3 : level >= 2 ? 2 : 1}`
  return <section><h2>Taking a rest</h2>
    <p>Each player picks <b>two</b>. They can pick the same one twice.</p>
    <dl class="trouble">
      <div><dt>Short rest, about an hour</dt><dd>Clear {some} Hit Points, {some} Stress or {some} Armour Slots. Or prepare: gain a Hope, or 2 each if they do it together.</dd></div>
      <div><dt>Long rest, a night’s sleep</dt><dd>Clear all Hit Points, all Stress or all Armour Slots. Or prepare, as above. Or work on a project.</dd></div>
      <div><dt>You gain Fear</dt><dd>Short rest: roll 1d4. Long rest: roll 1d4 and add {party}.<span class="actions">{[1, 2, 3, 4].map((n) => <button onClick={() => setFear(fear + n)}>+{n}</button>)}<button onClick={() => setFear(fear + party)}>+{party} for the party</button></span></dd></div>
    </dl>
    <p class="sub">After three short rests, the next has to be a long one.</p>
    <p>Good things to ask: “Who’s awake first?” “What are you not telling the others?”</p>
  </section>
}

function AddFoe({ prep, scene, change, play, onClose }: Working & { onClose: () => void }) {
  const [count, setCount] = useState('1')
  const add = (foe: Omit<Foe, 'id'>) => {
    const id = slugId(foe.name, [...prep.foes.map((f) => f.id), ...play.extra.map((x) => x.foe.id)])
    change((x) => ({ ...x, extra: [...x.extra, { scene: scene.id, count: Math.min(60, Math.max(1, Number(count) || 1)), foe: { ...foe, id } }] })); onClose()
  }
  const Row = ({ f }: { f: Omit<Foe, 'id'> }) => <li><button onClick={() => add(f)}><strong>{f.name}</strong><span>{[f.type, `Difficulty ${f.difficulty}`, isMinion(f as Foe) ? '' : `${f.hp} HP`, f.weapon].filter(Boolean).join(', ')}</span></button></li>
  return <Dialog title="Add a foe" onClose={onClose}>
    <Field label="How many?" type="number" value={count} onInput={setCount} />
    {prep.foes.length > 0 && <section><h3>From your prep</h3><ul class="entries">{prep.foes.map((f) => <Row f={f} />)}</ul></section>}
    <section><h3>Made up on the spot</h3><p class="hint">Typical numbers for characters at level 1. Describe it however you like.</p><ul class="entries">{QUICK_FOES.map((f) => <Row f={f} />)}</ul></section>
  </Dialog>
}

/* ---- Help ---- */

function Stuck({ scene, prep, quiet, part, onClose }: { scene: Scene; prep: Prep; quiet: Member[]; part: string; onClose: () => void }) {
  const [names, setNames] = useState(() => suggestNames({}, 4))
  const fixes = prep.fixes.length ? prep.fixes : FIXES
  return <Dialog title="Stuck?" wide onClose={onClose}>
    {scene.must && <p class="must"><span>This scene needs</span>{scene.must}</p>}
    <div class="stuck">
      <section><h3>What’s wrong?</h3>{[...scene.trouble.map((t) => ({ problem: t.if, fix: t.then })), ...fixes].map((f) => <details name="fix"><summary>{f.problem}</summary><Prose text={f.fix} /></details>)}</section>
      <div>
        <section><h3>Do one of these</h3><ul>{MOVES.map((m) => <li>{m}</li>)}</ul></section>
        {quiet.length > 0 && <section><h3>No moment yet in “{part}”</h3><p>{quiet.map((m) => `${callName(m.sheet.name)}${m.sheet.player ? ` (${m.sheet.player})` : ''}`).join(', ')}</p></section>}
        <section><h3>A name, quickly</h3><p>{names.join(', ')} <button class="plain" onClick={() => setNames(suggestNames({}, 4))}>More</button></p></section>
      </div>
    </div>
  </Dialog>
}

function RollHelp({ scene, mode, fear, setFear, onClose }: { scene: Scene; mode: Mode; fear: number; setFear: (n: number) => void; onClose: () => void }) {
  const [pick, setPick] = useState<number>()
  const o = pick === undefined ? undefined : OUTCOMES[pick], before = useRef(fear)
  const choose = (i: number) => { setPick(i); setFear(before.current + (OUTCOMES[i].fear ? 1 : 0)) }
  const planned = scene.rolls.filter((r) => (o?.won ? r.then : r.fail))
  return <Dialog title="What did they roll?" wide onClose={onClose}>
    <p>Did the total reach the Difficulty? Then, which die was higher: Hope or Fear?</p>
    <div class="outcomes" role="group" aria-label="Result">{OUTCOMES.map((x, i) => <button aria-pressed={i === pick} onClick={() => choose(i)}><strong>{x.name}</strong><span>{x.short}</span></button>)}</div>
    {o && <div class="outcome" role="status">
      <p class="lede">{o.text}</p>
      {o.fear && <p><b>{before.current >= 12 ? 'You’re already at 12 Fear, the most you can hold.' : `You gain a Fear. It’s been added: ${fear}.`}</b></p>}
      {o.ideas && <ul>{o.ideas.filter((x) => mode === 'battle' || !/foe/.test(x)).map((x) => <li>{x}</li>)}</ul>}
      {planned.length > 0 && <section><h3>In this scene</h3><ul class="rolls">{planned.map((r) => <li><b>{[r.trait, r.difficulty].filter(Boolean).join(' ')}</b><div>{r.what}<p class="sub">{o.won ? r.then : r.fail}</p></div></li>)}</ul></section>}
      <div class="actions"><button class="primary" onClick={onClose}>Done</button><button onClick={() => { setFear(before.current); setPick(undefined) }}>Undo</button></div>
    </div>}
    <p class="hint">A reaction roll, made to dodge or resist something, never gives Hope or Fear.</p>
  </Dialog>
}

function Jot({ jots, onSave, onRemove, onClose }: { jots: Play['jots']; onSave: (text: string) => void; onRemove: (j: Play['jots'][number]) => void; onClose: () => void }) {
  const [text, setText] = useState('')
  const form = useRef<HTMLFormElement>(null)
  useLayoutEffect(() => form.current?.querySelector('input')?.focus(), [])
  return <Dialog title="Jot something down" onClose={onClose}>
    <form ref={form} onSubmit={(e) => { e.preventDefault(); if (text.trim()) onSave(text.trim()); onClose() }}>
      <Field label="What happened, or what you made up" value={text} onInput={setText} max={2000} placeholder="The apothecary is called Hobb" auto="off" />
      <button class="primary">Keep it <kbd>↵</kbd></button>
    </form>
    {jots.length > 0 && <section><h3>So far</h3><ul class="rows">{[...jots].reverse().map((j) => <li><span>{j.text}</span><button class="plain" onClick={() => onRemove(j)}>Remove</button></li>)}</ul></section>}
  </Dialog>
}

function Rules({ onClose }: { onClose: () => void }) {
  const T = ({ title, rows, children }: { title: string; rows: string[][]; children?: ComponentChildren }) => <section><h3>{title}</h3><dl class="uses">{rows.map(([a, b]) => <div><dt>{a}</dt><dd>{b}</dd></div>)}</dl>{children}</section>
  return <Dialog title="Look up" wide onClose={onClose}>
    <div class="lookup">
      <T title="Which trait?" rows={TRAIT_USES} />
      <T title="How hard is it?" rows={DIFFICULTIES} />
      <T title="Taking damage" rows={[['Below Major', 'Mark 1 Hit Point'], ['Major or more', 'Mark 2'], ['Severe or more', 'Mark 3'], ['Armour', 'Mark a slot to take one off'], ['Last Hit Point', 'They fall, and choose a death move'], ['Stress is full', 'Vulnerable. Mark a Hit Point instead']]} />
      <T title="Spending Hope" rows={[['1 Hope', 'Help someone: they add a d6'], ['1 Hope', 'Use an Experience: add its number'], ['3 Hope', 'Team up: two roll, both use the better one'], ['3 Hope', 'Their class’s Hope feature']]} />
      <T title="Spending Fear" rows={[['1 Fear', 'Cut in and make a move'], ['1 Fear', 'Make another move, or use one more foe'], ['1 Fear', 'Use a feature that asks for it'], ['1 Fear', 'Add a foe’s Experience to a roll']]} />
      <T title="Conditions" rows={[['Vulnerable', 'Rolls against them have advantage'], ['Restrained', 'Can’t move, can still act'], ['Hidden', 'Rolls against them have disadvantage, until they attack or are seen']]} />
      <T title="How far?" rows={[['Melee', 'Close enough to touch'], ['Very Close', '5 to 10 feet'], ['Close', '10 to 30 feet'], ['Far', '30 to 100 feet'], ['Very Far', '100 to 300 feet']]} />
      <T title="Death moves" rows={[['Blaze of Glory', 'One last action, a sure critical success. Then they die'], ['Avoid Death', 'They drop, and things get worse. Roll the Hope Die: their level or less leaves a scar'], ['Risk It All', 'Roll both dice. Hope higher: back up, clearing that many. Fear higher: they die. Matching: clear everything']]} />
    </div>
    <p class="hint">Shortened from the Daggerheart System Reference Document 1.0, © Critical Role, LLC, under the DPCGL License.</p>
  </Dialog>
}

/* ---- The end ---- */

const LOG = 'How it went at the table'
function End({ store, s, home, prep, scenes, play, now, onClose }: Shared & { play: Play; now: number; onClose: () => void }) {
  const [summary, setSummary] = useState(s.summary)
  const [ending, setEnding] = useState(play.ending ?? '')
  const seen = scenes.filter((x) => sceneSeconds(play, x.id, now) > 0 || x.id === play.scene)
  const finish = () => {
    const t = Date.now(), note = store.campaign!.notes.find((n) => n.id === `session.${s.id}`) ?? { id: `session.${s.id}`, body: '' }, day = new Date(play.startedAt)
    const log = [
      `## ${LOG}`, '', `Took ${clock(totalSeconds(play, t))}.`, ...(ending ? [`Ending: ${ending}`] : []), '',
      ...seen.map((x) => `- ${x.title}: ${mins(sceneSeconds(play, x.id, t))} min`),
      ...(prep.clues.length ? ['', `Clues found: ${prep.clues.filter((x) => play.clues.includes(x.id)).map((x) => x.text).join('; ') || 'none'}`] : []),
      ...prep.trackers.map((x) => `${x.name}: ${play.trackers[x.id] ?? 0} of ${x.max}`),
      ...(play.jots.length ? ['', 'Jotted down:', ...play.jots.map((j) => `- ${j.text}`)] : []),
    ].filter((x, i, all) => x || all[i - 1]).join('\n')
    const body = note.body.replace(new RegExp(`\\n*## ${LOG}\\n[\\s\\S]*?(?=\\n## |$)`), '').trimEnd()
    store.setNote({ ...note, body: body ? `${body}\n\n${log}` : log })
    const at = store.campaign!.sessions.find((x) => x.id === s.id)!
    store.setSession({ ...at, status: 'played', playedOn: at.playedOn ?? `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`, summary }, 0)
    store.setPlay({ ...settle(play, t, false), ending: ending || undefined, endedAt: new Date(t).toISOString(), at: new Date(t).toISOString() }, 0)
    go(home.slice(1))
  }
  return <Dialog title="End the session" wide onClose={onClose}>
    <p>{clock(totalSeconds(play, now))} played, {seen.length} of {scenes.length} scenes{prep.clues.length > 0 && `, ${play.clues.length} of ${prep.clues.length} clues`}.</p>
    {prep.endings.length > 0 && <div class="field"><label for="ending">How did it end?</label><select id="ending" value={ending} onChange={(e) => setEnding(e.currentTarget.value)}><option value="">Not one of these</option>{prep.endings.map((e) => <option value={e.when}>{e.when}</option>)}</select></div>}
    <Field label="What happened, for the party" hint={s.shared ? 'The party can already see this session, so they’ll see this as soon as you finish.' : 'The party can read this once you share the session.'} rows={6} value={summary} max={100000} onInput={setSummary} />
    {play.jots.length > 0 && <section><h3>What you jotted down</h3><ul class="rows">{play.jots.map((j) => <li><span>{j.text}</span><button class="plain" onClick={() => setSummary((x) => `${x.trimEnd()}${x.trim() ? '\n' : ''}${j.text}`)}>Add to the summary</button></li>)}</ul></section>}
    <p class="hint">Your GM notes get the full record: times, clues, the ending and everything you jotted down. Players never see that.</p>
    <div class="actions"><button class="primary" onClick={finish}>Finish</button><button onClick={onClose}>Keep playing</button></div>
  </Dialog>
}
