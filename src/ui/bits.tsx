import type { ComponentChildren, JSX } from 'preact'
import { useId, useLayoutEffect, useRef, useState } from 'preact/hooks'

/** Enough markdown for summaries and rules text. Builds elements, never HTML, so pasted text can't run anything. */
export function Prose({ text }: { text: string }) {
  const blocks: JSX.Element[] = []
  let list: { ordered: boolean; items: string[] } | undefined
  let para: string[] = [], rows: string[][] = []
  const flush = () => {
    if (rows.length) { const [head, ...rest] = rows; blocks.push(<div class="table"><table><thead><tr>{head.map((x) => <th>{inline(x)}</th>)}</tr></thead><tbody>{rest.map((r) => <tr>{r.map((x) => <td>{inline(x)}</td>)}</tr>)}</tbody></table></div>) }
    rows = []
    if (para.length) blocks.push(<p>{inline(para.join('\n'))}</p>)
    if (list) { const items = list.items.map((i) => <li>{inline(i)}</li>); blocks.push(list.ordered ? <ol>{items}</ol> : <ul>{items}</ul>) }
    para = []; list = undefined
  }
  for (const line of text.split('\n')) {
    const h = line.match(/^(#{1,4})\s+(.*)/), li = line.match(/^\s*(?:([-*])|(\d+)[.)])\s+(.*)/)
    const cells = /^\s*\|.*\|\s*$/.test(line) ? line.trim().slice(1, -1).split('|').map((x) => x.trim()) : undefined
    if (!cells && rows.length) flush()
    if (cells) { if (!rows.length) flush(); if (!cells.every((x) => /^:?-+:?$/.test(x))) rows.push(cells) }
    else if (h) { flush(); blocks.push(<h4>{inline(h[2])}</h4>) }
    else if (li) { const ordered = !!li[2]; if (!list || list.ordered !== ordered) { flush(); list = { ordered, items: [] } } list!.items.push(li[3]) }
    else if (!line.trim()) flush()
    else { if (list) flush(); para.push(line) }
  }
  flush()
  return <div class="prose">{blocks}</div>
}
function inline(s: string): ComponentChildren[] {
  return s.split(/(\*\*.+?\*\*|(?<![\w*])\*[^*\n]+\*(?!\w)|(?<!\w)_[^_\n]+_(?!\w)|https?:\/\/[^\s)]+|\n)/g).map((p) => {
    if (p === '\n') return <br />
    if (/^\*\*.+\*\*$/.test(p)) return <strong>{inline(p.slice(2, -2))}</strong>
    if (/^[*_].+[*_]$/.test(p) && p.length > 2) return <em>{p.slice(1, -1)}</em>
    if (/^https?:\/\//.test(p)) return <a href={p} target="_blank" rel="noopener noreferrer">{p.replace(/^https?:\/\//, '')}</a>
    return p
  })
}

export function Field(p: { label: string; hint?: string; value: string; onInput: (v: string) => void; rows?: number; type?: string; placeholder?: string; max?: number; auto?: string; code?: boolean }) {
  const id = useId()
  const common = { id, value: p.value, placeholder: p.placeholder, maxLength: p.max, 'aria-describedby': p.hint ? `${id}-h` : undefined, onInput: (e: any) => p.onInput(e.currentTarget.value) }
  return (
    <div class="field">
      <label for={id}>{p.label}</label>
      {p.hint && <p class="hint" id={`${id}-h`}>{p.hint}</p>}
      {p.rows ? <textarea rows={p.rows} class={p.code ? 'code' : undefined} spellcheck={p.code ? false : undefined} {...common} /> : <input type={(p.type ?? 'text') as 'text'} autocomplete={p.auto ?? 'off'} {...common} />}
    </div>
  )
}

export function Select(p: { label: string; value?: string; options: (string | { value: string; label: string })[]; blank?: string; onChange: (v: string) => void }) {
  const id = useId()
  const options = p.options.map((o) => (typeof o === 'string' ? { value: o, label: o } : o))
  const known = !p.value || options.some((o) => o.value === p.value)
  return (
    <div class="field">
      <label for={id}>{p.label}</label>
      <select id={id} value={p.value ?? ''} onChange={(e) => p.onChange(e.currentTarget.value)}>
        {p.blank !== undefined && <option value="">{p.blank}</option>}
        {!known && <option value={p.value}>{p.value}</option>}
        {options.map((o) => <option value={o.value}>{o.label}</option>)}
      </select>
    </div>
  )
}

/** A row of slots to mark, like the ones on a paper sheet. Tap the last marked slot to clear it. */
export function Slots(p: { label: string; value: number; max: number; kind?: 'hope' | 'fear'; onChange?: (n: number) => void; hideLabel?: boolean }) {
  const text = `${p.label}: ${p.value} of ${p.max}`
  const dots = Array.from({ length: Math.max(p.max, p.value) }, (_, i) => i < p.value)
  return (
    <div class={`slots ${p.kind ?? ''}`} role="group" aria-label={text}>
      {!p.hideLabel && <span class="slots-label">{p.label}</span>}
      <span class="slots-row">
        {dots.map((on, i) => p.onChange
          ? <button type="button" class={on ? 'slot on' : 'slot'} aria-pressed={on} aria-label={`${p.label} ${i + 1}`} onClick={() => p.onChange!(i + 1 === p.value ? i : i + 1)} />
          : <span class={on ? 'slot on' : 'slot'} />)}
      </span>
      <span class="slots-count">{p.value}/{p.max}</span>
    </div>
  )
}

export function Dialog(p: { title: string; onClose: () => void; children: ComponentChildren; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => { ref.current?.showModal() }, []) // before anything else is typed
  return (
    <dialog ref={ref} class={p.wide ? 'wide' : ''} aria-label={p.title} onClose={p.onClose} onClick={(e) => e.target === ref.current && ref.current?.close()}>
      <div class="dialog-body">
        <header><h2>{p.title}</h2><button type="button" class="plain" onClick={() => ref.current?.close()}>Close</button></header>
        {p.children}
      </div>
    </dialog>
  )
}

export function CopyButton({ text, label, primary }: { text: string | (() => string); label: string; primary?: boolean }) {
  const [done, setDone] = useState('')
  return (
    <button type="button" class={primary ? 'primary' : ''} onClick={async () => {
      try { await navigator.clipboard.writeText(typeof text === 'string' ? text : text()); setDone('Copied') } catch { setDone('Couldn’t copy. Select the text instead') }
      setTimeout(() => setDone(''), 2500)
    }}><span aria-live="polite">{done || label}</span></button>
  )
}

export const saveFile = (name: string, text: string, type = 'application/json') => {
  const url = URL.createObjectURL(new Blob([text], { type }))
  Object.assign(document.createElement('a'), { href: url, download: name }).click()
  setTimeout(() => URL.revokeObjectURL(url), 5000)
}

/** Runs something that can fail, showing progress and the reason if it does. */
export function useTask() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const run = async (fn: () => Promise<unknown> | unknown) => {
    setBusy(true); setError('')
    try { await fn() } catch (e) { const { describeError } = await import('../core/store'); setError(describeError(e)) } finally { setBusy(false) }
  }
  return { busy, error, run, setError }
}
export const Problem = ({ text }: { text?: string }) => (text ? <p class="problem" role="alert">{text}</p> : null)
