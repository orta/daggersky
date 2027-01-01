import { Fragment, type ComponentChildren } from 'preact'
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks'
import { slugId } from '../core/model'
import type { Constellation } from '../data/constellations'

export function Sky({ stars, lines, bright }: Omit<Constellation, 'hint'>) {
  const [x, y] = stars[bright]
  return <svg viewBox="0 0 100 100" aria-hidden="true">
    {lines.map((l) => <polyline points={l.map((i) => stars[i].join()).join(' ')} />)}
    {stars.map(([cx, cy], i) => i !== bright && <circle cx={cx} cy={cy} r={i % 3 ? 2.1 : 2.9} />)}
    <path transform={`translate(${x} ${y})`} d="M0-9.500L2-2 9.500 0 2 2 0 9.500-2 2-9.500 0-2-2z" />
  </svg>
}

const BUTTONS = 86 // room for the Back and Next buttons, which stay at the bottom of the screen

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches

const WIDE = '(min-width: 821px)' // where the steps move to the side, as in style.css
function useWide() {
  const [wide, setWide] = useState(() => matchMedia(WIDE).matches)
  useEffect(() => { const m = matchMedia(WIDE), on = () => setWide(m.matches); on(); m.addEventListener('change', on); return () => m.removeEventListener('change', on) }, [])
  return wide
}

interface Props {
  legend: string
  options: { name: string }[]
  art: Record<string, Constellation>
  value?: string
  onPick: (name: string) => void
  /** Six across where there's room, for a long list. Otherwise three, which is what a phone fits. */
  many?: boolean
  children?: ComponentChildren
}

/** A choice of constellations, small enough for a phone. What's inside opens under the row of the chosen one. */
export function SkyGrid({ legend, options, art, value, onPick, many, children }: Props) {
  const COLUMNS = useWide() && many ? 6 : 3
  const about = useRef<HTMLDivElement>(null)
  const picked = useRef<{ card: HTMLElement; top: number; settled: () => void } | null>(null)
  const at = options.findIndex((c) => c.name === value)
  const rows = Array.from({ length: Math.ceil(options.length / COLUMNS) }, (_, r) => options.slice(r * COLUMNS, (r + 1) * COLUMNS))

  const pick = (name: string, card: HTMLElement) => {
    const top = card.getBoundingClientRect().top
    const change = () => new Promise<void>((settled) => {
      // Gone to another step in the meantime: keep the choice, but there's nothing here to wait for.
      if (card.isConnected) picked.current = { card, top, settled }; else settled()
      onPick(name)
    })
    if (still() || !document.startViewTransition) return void change()
    // The browser slides everything from where it was to where it ends up. Picking again cuts that short, which isn't an error.
    const t = document.startViewTransition(change)
    t.ready.catch(() => {}); t.finished.catch(() => {})
  }
  useLayoutEffect(() => {
    if (!picked.current) return
    const { card, top, settled } = picked.current
    picked.current = null
    // The last description may have closed above this card. Keep the card where it was tapped, then bring the
    // new description up clear of the buttons below, but never so far that the card goes.
    const moved = card.getBoundingClientRect().top - top
    const hidden = about.current!.getBoundingClientRect().bottom - moved - (innerHeight - BUTTONS)
    scrollBy({ top: moved + Math.min(Math.max(0, hidden), top - 8), behavior: 'instant' })
    settled()
  }, [value])

  return <fieldset>
    <legend class="sr">{legend}</legend>
    <div class={COLUMNS > 3 ? 'sky-grid many' : 'sky-grid'} style={`--columns: ${COLUMNS}`}>{rows.map((row, r) => {
      const open = at >= 0 && Math.floor(at / COLUMNS) === r
      // Every row keeps its slot, so the cards never move in the document and keyboard focus stays put.
      return <Fragment key={r}>
        {row.map((c) => {
          const sky = art[c.name]
          return <label key={c.name} style={`view-transition-name: sky-${slugId(c.name, [])}; view-transition-class: sky-card`}>
            <input type="radio" name={legend} class="sr" checked={c.name === value} onChange={(e) => pick(c.name, e.currentTarget.parentElement!)} />
            {sky && <Sky {...sky} />}
            <strong>{c.name}</strong>
            {sky && <span>{sky.hint}</span>}
          </label>
        })}
        <div class="sky-about" hidden={!open} ref={open ? about : undefined} style={`view-transition-name: sky-about-${r}; view-transition-class: sky-about; --column: ${at % COLUMNS}`}>{open && children}</div>
      </Fragment>
    })}</div>
  </fieldset>
}
