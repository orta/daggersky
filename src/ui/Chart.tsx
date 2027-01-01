import { useLayoutEffect, useRef } from 'preact/hooks'
import { chartRows } from '../core/history'
import type { Campaign } from '../core/model'
import { campaignPath } from './App'

const ROW = 66, LANE = 24, LEFT = 10, TOP = 31, GAP = 24
const star = (x: number, y: number, r: number) => `M${x} ${y - r}l${r * 0.24} ${r * 0.74}L${x + r * 0.62} ${y}l${-r * 0.38} ${r * 0.26}L${x} ${y + r * 1.35}l${-r * 0.24} ${-r * 1.09}L${x - r * 0.62} ${y}l${r * 0.38} ${-r * 0.26}z`
const day = (d: string) => new Date(d + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
const sentence = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

/** The campaign as a star chart: the latest session at the top, growing up from the first, with one-offs off to the side. */
export function Chart({ campaign, did, campaignKey, current, gm }: { campaign: Campaign; did: string; campaignKey: string; current?: string; gm: boolean }) {
  const rows = chartRows(campaign)
  const x = (lane: number) => LEFT + lane * LANE, y = (row: number) => TOP + (rows.length - 1 - row) * ROW
  const lanes = Math.max(0, ...rows.map((r) => r.lane))
  // A long campaign scrolls inside the sidebar, so start at the session that's open.
  const box = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const el = box.current!, at = rows.findIndex((r) => r.session.id === current)
    if (at < 0) return
    const top = (rows.length - 1 - at) * ROW
    // Only this box: scrolling it into view would move the page as well.
    if (top < el.scrollTop || top + ROW * 1.5 > el.scrollTop + el.clientHeight) el.scrollTop = top + ROW / 2 - el.clientHeight / 2
  }, [current, rows.length])
  return (
    <nav class="chart" aria-label="Sessions" ref={box}>
     <div>
      <svg width={LEFT + lanes * LANE + 14} height={rows.length * ROW + 12} aria-hidden="true">
        {rows.map((r, i) => {
          if (r.parentRow === undefined) return null
          const from = rows[r.parentRow], x0 = x(from.lane), x1 = x(r.lane), y0 = y(r.parentRow), y1 = y(i)
          const d = x0 === x1 ? `M${x0} ${y0}V${y1}` : `M${x0} ${y0}V${y1 + ROW * 0.7}C${x0} ${y1 + ROW * 0.25} ${x1} ${y1 + ROW * 0.6} ${x1} ${y1}`
          return <path d={d} class={r.branch.kind === 'main' ? 'line' : 'line fork'} />
        })}
        {rows.map((r, i) => <path d={star(x(r.lane), y(i), r.session.id === current ? 15 : 10)} class={`star ${r.session.status} ${r.branch.kind} ${r.session.id === current ? 'current' : ''}`} />)}
      </svg>
      <ol style={{ '--row': `${ROW}px` }}>
        {rows.map((r, i) => {
          const first = i === 0 || rows.findIndex((q) => q.branch.id === r.branch.id) === i
          const what = [first && r.branch.name !== r.session.title ? r.branch.name : r.branch.kind === 'oneshot' ? 'One-off' : '', r.branch.kind === 'main' && r.number > 0 ? `Session ${r.number}` : '', r.session.playedOn ? day(r.session.playedOn) : r.session.status === 'planned' ? 'planned' : ''].filter(Boolean)
          return (
            <li>
              <a href={campaignPath(did, campaignKey, r.session.id)} style={{ '--indent': `${x(r.lane) + GAP}px` }} aria-current={r.session.id === current ? 'page' : undefined}>
                <strong>{r.session.title}</strong>
                <span><span>{sentence(what.join(', '))}</span>{gm && !r.session.shared && <em>{what.length > 0 ? ', hidden' : 'Hidden'}</em>}</span>
              </a>
            </li>
          )
        }).reverse()}
      </ol>
     </div>
    </nav>
  )
}
