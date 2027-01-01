import { chartRows } from '../core/history'
import type { Campaign } from '../core/model'
import { campaignPath } from './App'

const ROW = 76, LANE = 34, LEFT = 26, TOP = 44
const star = (x: number, y: number, r: number) => `M${x} ${y - r}l${r * 0.24} ${r * 0.74}L${x + r * 0.62} ${y}l${-r * 0.38} ${r * 0.26}L${x} ${y + r * 1.35}l${-r * 0.24} ${-r * 1.09}L${x - r * 0.62} ${y}l${r * 0.38} ${-r * 0.26}z`
const day = (d: string) => new Date(d + 'T12:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })

/** The campaign as a star chart: the latest session at the top, growing up from the first, with one-offs off to the side. */
export function Chart({ campaign, did, campaignKey, current, gm }: { campaign: Campaign; did: string; campaignKey: string; current?: string; gm: boolean }) {
  const rows = chartRows(campaign)
  const x = (lane: number) => LEFT + lane * LANE, y = (row: number) => TOP + (rows.length - 1 - row) * ROW
  const lanes = Math.max(0, ...rows.map((r) => r.lane))
  const textAt = LEFT + lanes * LANE + 26
  return (
    <nav class="chart" aria-label="Sessions">
      <svg width={textAt} height={rows.length * ROW + 12} aria-hidden="true">
        {rows.map((r, i) => {
          if (r.parentRow === undefined) return null
          const from = rows[r.parentRow], x0 = x(from.lane), x1 = x(r.lane), y0 = y(r.parentRow), y1 = y(i)
          const d = x0 === x1 ? `M${x0} ${y0}V${y1}` : `M${x0} ${y0}V${y1 + ROW * 0.7}C${x0} ${y1 + ROW * 0.25} ${x1} ${y1 + ROW * 0.6} ${x1} ${y1}`
          return <path d={d} class={r.branch.kind === 'main' ? 'line' : 'line fork'} />
        })}
        {rows.map((r, i) => <path d={star(x(r.lane), y(i), r.session.id === current ? 16 : 11)} class={`star ${r.session.status} ${r.branch.kind} ${r.session.id === current ? 'current' : ''}`} />)}
      </svg>
      <ol style={{ '--row': `${ROW}px`, '--indent': `${textAt}px` }}>
        {rows.map((r, i) => {
          const first = i === 0 || rows.findIndex((q) => q.branch.id === r.branch.id) === i
          const what = [first && r.branch.name !== r.session.title ? r.branch.name : r.branch.kind === 'oneshot' ? 'One-off' : '', r.branch.kind === 'main' && r.number > 0 ? `Session ${r.number}` : '', r.session.playedOn ? day(r.session.playedOn) : r.session.status === 'planned' ? 'Planned' : ''].filter(Boolean)
          return (
            <li>
              <a href={campaignPath(did, campaignKey, r.session.id)} aria-current={r.session.id === current ? 'page' : undefined}>
                <strong>{r.session.title}</strong>
                <span>{what.join(', ')}{gm && !r.session.shared && <em>{what.length > 0 && ', '}hidden</em>}</span>
              </a>
            </li>
          )
        }).reverse()}
      </ol>
    </nav>
  )
}
