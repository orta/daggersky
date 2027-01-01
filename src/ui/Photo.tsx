import { useEffect, useRef, useState } from 'preact/hooks'
import type { Sheet } from '../core/model'
import { cropSquare, PHOTO_SIZE, PHOTO_TARGET, type Crop } from '../core/photo'
import { find, srd } from '../core/srd'
import { CONSTELLATIONS } from '../data/constellations'
import { Dialog, Problem } from './bits'
import { Sky } from './SkyGrid'

/** A character's photo, or their class's constellation until they have one. Their name is always beside it. */
export function Portrait({ photo, sheet, large }: { photo?: string; sheet: Sheet; large?: boolean }) {
  const art = CONSTELLATIONS[find(srd.classes, sheet.class)?.name ?? '']
  return <span class={large ? 'portrait large' : 'portrait'} aria-hidden="true">{photo ? <img src={photo} alt="" /> : art && <Sky {...art} />}</span>
}

const START: Crop = { x: 0.5, y: 0.5, zoom: 1 }

/** Choose a picture, then drag and zoom to the square worth keeping. It's shrunk here, so the original never leaves the device. */
export function PhotoDialog({ name, onSave, onClose }: { name: string; onSave: (image: string) => void; onClose: () => void }) {
  const [picture, setPicture] = useState<HTMLImageElement>()
  const [crop, setCrop] = useState(START)
  const [error, setError] = useState('')
  const canvas = useRef<HTMLCanvasElement>(null)
  const held = useRef<{ x: number; y: number } | null>(null)

  const draw = (to: HTMLCanvasElement) => {
    const { side, left, top } = cropSquare(picture!.naturalWidth, picture!.naturalHeight, crop), g = to.getContext('2d')!
    g.imageSmoothingQuality = 'high'
    g.fillStyle = '#fff'; g.fillRect(0, 0, to.width, to.height) // behind anything see-through
    g.drawImage(picture!, left, top, side, side, 0, 0, to.width, to.height)
  }
  useEffect(() => { if (picture && canvas.current) draw(canvas.current) }, [picture, crop])

  const open = async (file?: File) => {
    if (!file) return
    setError('')
    try {
      const img = new Image()
      // Read as a data: URL, since the published site's security policy doesn't let pictures load from blob: ones.
      img.src = await new Promise<string>((done, fail) => { const r = new FileReader(); r.onload = () => done(r.result as string); r.onerror = () => fail(r.error); r.readAsDataURL(file) })
      await img.decode(); setPicture(img); setCrop(START)
    } catch { setError('That picture couldn’t be opened. Try a JPEG or PNG.') }
  }
  /** Moves the picture by a share of the square, staying inside it. */
  const move = (dx: number, dy: number) => setCrop((c) => {
    const w = picture!.naturalWidth, h = picture!.naturalHeight, { side, left, top } = cropSquare(w, h, c)
    const next = cropSquare(w, h, { ...c, x: (left + side / 2 - dx * side) / w, y: (top + side / 2 - dy * side) / h })
    return { ...c, x: (next.left + side / 2) / w, y: (next.top + side / 2) / h }
  })
  const drag = (e: PointerEvent) => {
    if (!held.current) return
    const width = (e.currentTarget as Element).getBoundingClientRect().width
    move((e.clientX - held.current.x) / width, (e.clientY - held.current.y) / width)
    held.current = { x: e.clientX, y: e.clientY }
  }
  const keys: Record<string, [number, number]> = { ArrowLeft: [0.05, 0], ArrowRight: [-0.05, 0], ArrowUp: [0, 0.05], ArrowDown: [0, -0.05] }
  const save = () => {
    const out = Object.assign(document.createElement('canvas'), { width: PHOTO_SIZE, height: PHOTO_SIZE })
    draw(out)
    // Busy pictures take more room, so step the quality down until it's small enough.
    let image = ''
    for (const quality of [0.85, 0.75, 0.65, 0.55, 0.45, 0.3]) { image = out.toDataURL('image/jpeg', quality); if (image.length <= PHOTO_TARGET) break }
    onSave(image); onClose()
  }
  const choose = <label class="button">{picture ? 'Choose another' : 'Choose a picture'}<input type="file" class="sr" accept="image/*" onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ''; open(f) }} /></label>

  return <Dialog title={`A photo of ${name}`} onClose={onClose}>
    {picture ? <>
      <canvas ref={canvas} class="crop" width={576} height={576} tabIndex={0} role="img" aria-label="The part that will be kept. Drag it, or use the arrow keys, to move the picture."
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); held.current = { x: e.clientX, y: e.clientY } }} onPointerMove={drag} onPointerUp={() => { held.current = null }} onPointerCancel={() => { held.current = null }}
        onKeyDown={(e) => { const by = keys[e.key]; if (by) { e.preventDefault(); move(...by) } }} />
      <div class="field"><label for="zoom">Zoom</label><input id="zoom" type="range" min="1" max="6" step="0.05" value={crop.zoom} onInput={(e) => setCrop({ ...crop, zoom: Number(e.currentTarget.value) })} /></div>
      <p class="hint">Drag the picture to move it.</p>
      <div class="actions"><button type="button" class="primary" onClick={save}>Use this photo</button>{choose}</div>
    </> : <><p>Any picture will do. You’ll pick the square to keep, and a small copy of just that is saved. Everyone who can see {name} can see it.</p>{choose}</>}
    <Problem text={error} />
  </Dialog>
}

/** The buttons that go beside a portrait. */
export function PhotoButtons({ name, photo, onChange }: { name: string; photo?: string; onChange: (image?: string) => void }) {
  const [open, setOpen] = useState(false)
  return <div class="actions">
    <button type="button" class="plain" onClick={() => setOpen(true)}>{photo ? 'Change photo' : 'Add a photo'}<span class="sr"> of {name}</span></button>
    {photo && <button type="button" class="plain" onClick={() => { if (confirm(`Remove the photo of ${name}?`)) onChange() }}>Remove photo<span class="sr"> of {name}</span></button>}
    {open && <PhotoDialog name={name} onSave={onChange} onClose={() => setOpen(false)} />}
  </div>
}
