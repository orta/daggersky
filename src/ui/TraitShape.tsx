import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { TRAITS, type Sheet, type Trait } from '../core/model'
import { signed } from '../core/rules'
import { traitName } from './Sheet'

type Traits = Sheet['traits']
const ABOUT: Record<Trait, { does: string; good: string; bad: string }> = {
  agility: { does: 'Sprint, leap, dodge', good: 'quick', bad: 'slow on their feet' },
  strength: { does: 'Lift, smash, grapple', good: 'strong', bad: 'easily shoved' },
  finesse: { does: 'Sneak, tinker, steal', good: 'deft', bad: 'all thumbs' },
  instinct: { does: 'Notice, sense, navigate', good: 'sharp-eyed', bad: 'easily surprised' },
  presence: { does: 'Charm, perform, deceive', good: 'magnetic', bad: 'easily overlooked' },
  knowledge: { does: 'Recall, analyse, understand', good: 'learned', bad: 'no scholar' },
}

/** The character in a few words: "Magnetic, deft and quick, but easily shoved." */
export function describeShape(traits: Traits): string {
  const good = TRAITS.filter((t) => (traits[t] ?? 0) > 0).sort((a, b) => traits[b]! - traits[a]!).map((t) => ABOUT[t].good)
  const bad = TRAITS.filter((t) => (traits[t] ?? 0) < 0).map((t) => ABOUT[t].bad)
  const list = good.length > 1 ? `${good.slice(0, -1).join(', ')} and ${good.at(-1)}` : good[0] ?? 'unremarkable'
  return `${list[0].toUpperCase()}${list.slice(1)}${bad.length ? `, but ${bad.join(' and ')}` : ''}.`
}

// Everything is measured in hundredths of the chart's width, from its centre.
const TALL = 112
const angle = (i: number) => ((i * 60 - 90) * Math.PI) / 180
const radius = (n: number) => [8.5, 15.5, 23, 31][Math.min(2, Math.max(-1, n)) + 1]
const point = (i: number, r: number) => ({ x: Math.cos(angle(i)) * r, y: Math.sin(angle(i)) * r })
const ring = (r: number) => TRAITS.map((_, i) => { const p = point(i, r); return `${p.x},${p.y}` }).join(' ')

interface Drag { from: number; over: number; x: number; y: number; startX: number; startY: number; moved: boolean }

/** The six traits as a constellation. Drag a number onto another trait, or pick one and then the other, to swap them. */
export function TraitShape({ traits, onChange, casts }: { traits: Traits; onChange: (t: Traits) => void; casts?: string }) {
  const chart = useRef<HTMLDivElement>(null), line = useRef<SVGPolygonElement>(null)
  const stars = useRef<(HTMLButtonElement | null)[]>([])
  const at = useRef(TRAITS.map((t, i) => point(i, radius(traits[t] ?? 0))))
  const drag = useRef<Drag | null>(null)
  const justDragged = useRef(false)
  const frame = useRef(0)
  const now = useRef(traits); now.current = traits
  const [picked, setPicked] = useState<number>()
  const [over, setOver] = useState<number>()
  const [said, setSaid] = useState('')

  const draw = () => {
    at.current.forEach((p, i) => { const el = stars.current[i]; if (el) { el.style.left = `${50 + p.x}%`; el.style.top = `${50 + (p.y * 100) / TALL}%` } })
    // While one number hovers over another's place, join the shape up as it would be.
    const d = drag.current?.moved ? drag.current : null
    line.current?.setAttribute('points', TRAITS.map((_, i) => at.current[d && i === d.from ? d.over : d && i === d.over ? d.from : i]).map((p) => `${p.x},${p.y}`).join(' '))
  }
  /** Glides everything towards where it belongs, and stops once it's there. */
  const settle = () => {
    cancelAnimationFrame(frame.current)
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches
    let last = performance.now()
    const step = (time: number) => {
      const ease = still ? 1 : 1 - Math.exp(-Math.max(0, time - last) / 55), d = drag.current?.moved ? drag.current : null
      last = time
      let moving = false
      at.current.forEach((p, i) => {
        if (d && i === d.from) { p.x = d.x; p.y = d.y; return }
        const to = point(d && i === d.over ? d.from : i, radius(now.current[TRAITS[i]] ?? 0))
        p.x += (to.x - p.x) * ease; p.y += (to.y - p.y) * ease
        if (Math.hypot(to.x - p.x, to.y - p.y) > 0.05) moving = true; else Object.assign(p, to)
      })
      draw()
      if (moving) frame.current = requestAnimationFrame(step)
    }
    frame.current = requestAnimationFrame(step)
  }
  useLayoutEffect(draw)
  useEffect(() => { settle() }, [traits])
  useEffect(() => () => cancelAnimationFrame(frame.current), [])

  const swap = (a: number, b: number) => {
    const [ta, tb] = [TRAITS[a], TRAITS[b]], next = { ...traits, [ta]: traits[tb], [tb]: traits[ta] }
    // Each button belongs to a trait, so they trade places on screen along with their numbers.
    ;[at.current[a], at.current[b]] = [at.current[b], at.current[a]]
    setSaid(`${traitName(ta)} ${signed(next[ta])}, ${traitName(tb)} ${signed(next[tb])}.`)
    onChange(next)
  }
  const choose = (i: number) => {
    if (justDragged.current) { justDragged.current = false; return }
    if (picked === undefined) { setPicked(i); return }
    if (picked !== i) swap(picked, i)
    setPicked(undefined)
  }
  const place = (e: PointerEvent) => { const r = chart.current!.getBoundingClientRect(); return { x: ((e.clientX - r.left - r.width / 2) * 100) / r.width, y: ((e.clientY - r.top - r.height / 2) * 100) / r.width } }
  const down = (i: number) => (e: PointerEvent) => {
    if (e.button || drag.current) return
    justDragged.current = false
    ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
    drag.current = { from: i, over: i, ...place(e), startX: e.clientX, startY: e.clientY, moved: false }
  }
  const move = (e: PointerEvent) => {
    const d = drag.current
    if (!d) return
    if (!d.moved) { if (Math.hypot(e.clientX - d.startX, e.clientY - d.startY) < 6) return; d.moved = true; setPicked(undefined) }
    const p = place(e), far = Math.hypot(p.x, p.y)
    // Held inside the chart. Any direction counts as the trait that way, so there's no small target to hit.
    const scale = far > 40 ? 40 / far : 1
    d.x = p.x * scale; d.y = p.y * scale
    if (far > 5) d.over = (Math.round((Math.atan2(p.y, p.x) * 180 / Math.PI + 90) / 60) + 6) % 6
    setOver(d.over); settle()
  }
  const up = (e: PointerEvent) => {
    const d = drag.current
    drag.current = null; setOver(undefined)
    if (!d?.moved) return
    justDragged.current = e.type === 'pointerup' // the click that follows isn't a tap
    setTimeout(() => { justDragged.current = false })
    if (e.type === 'pointerup' && d.over !== d.from) swap(d.from, d.over); else settle()
  }

  return <div class="shape" role="group" aria-label="Traits" ref={chart} onKeyDown={(e) => { if (e.key === 'Escape') setPicked(undefined) }}>
    <svg viewBox={`-50 ${-TALL / 2} 100 ${TALL}`} aria-hidden="true">
      {[-1, 0, 1, 2].map((n) => <polygon class="ring" points={ring(radius(n))} />)}
      {TRAITS.map((_, i) => { const p = point(i, radius(2)); return <line x1="0" y1="0" x2={p.x} y2={p.y} /> })}
      <polygon class="drawn" ref={line} />
    </svg>
    {TRAITS.map((t, i) => {
      const n = traits[t] ?? 0
      return <>
        <div key={`${t} label`} class={`trait-label spoke${i}${over === i || picked === i ? ' on' : ''}`} aria-hidden="true" onClick={() => choose(i)}>
          <strong>{traitName(t)}</strong><span>{ABOUT[t].does}</span>{casts === traitName(t) && <em>Your spells</em>}
        </div>
        <button key={t} type="button" ref={(el) => { stars.current[i] = el }} class={`star n${n}${over !== undefined && drag.current?.from === i ? ' held' : ''}`}
          aria-label={`${traitName(t)}, ${signed(n)}. ${ABOUT[t].does}`} aria-pressed={picked === i}
          onPointerDown={down(i)} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onClick={() => choose(i)}>{signed(n)}</button>
      </>
    })}
    <p class="sr" role="status">{picked !== undefined ? `${traitName(TRAITS[picked])} picked. Choose the trait to swap it with.` : said}</p>
  </div>
}
