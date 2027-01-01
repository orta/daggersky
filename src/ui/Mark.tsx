import { createContext } from 'preact'
import { useContext } from 'preact/hooks'
import { quoteOf, type Remark } from '../core/rehearsal'

export type Target = Pick<Remark, 'scene' | 'about' | 'quote'>
/** Set while rehearsing, when anything on the screen can have a note left on it. */
export const Marking = createContext<{ remarks: Remark[]; scene: string; write: (on: Target, existing?: Remark) => void } | undefined>(undefined)

/** The button for leaving a note on the thing beside it, and the notes already there. Put it last inside what it's about. */
export function Mark({ about, quote, shared, only }: { about: string; quote: string; /** It belongs to the whole session, and not just this scene. */ shared?: boolean; /** Just the notes. There's another button for leaving one. */ only?: boolean }) {
  const m = useContext(Marking)
  if (!m || !quote.trim()) return null
  const on: Target = { scene: shared ? undefined : m.scene, about, quote: quoteOf(quote) }
  const here = m.remarks.filter((r) => r.about === about && r.quote === on.quote && (shared || r.scene === m.scene))
  return <span class="mark">
    {!only && <button type="button" class="mark-add" aria-label={`Leave a note on “${quoteOf(quote).slice(0, 80)}”`} title="Leave a note" onClick={(e) => { e.preventDefault(); m.write(on) }}><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 3.500h14v10h-7.500l-4 3.800v-3.800H3z" /><path d="M10 6v5M7.500 8.500h5" /></svg></button>}
    {here.map((r) => <button type="button" class="mark-note" onClick={(e) => { e.preventDefault(); m.write(on, r) }}>{r.text}{r.reply && <span>{r.reply}</span>}</button>)}
  </span>
}
