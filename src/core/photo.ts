/** Photos are kept as small square JPEGs, as text, beside the campaign's other records. */
export const PHOTO_SIZE = 192
/** What a saved photo should come in under, in characters. They're read again with the rest of the campaign, so small matters. */
export const PHOTO_TARGET = 24_000
const MAX = 60_000

/** Anything that isn't a small JPEG is dropped: these come from files and other people's servers, and end up in the page. */
export const cleanPhoto = (v: unknown): string | undefined =>
  typeof v === 'string' && v.length <= MAX && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(v) ? v : undefined

export interface Crop { x: number; y: number; zoom: number }
/** The square of a picture to keep. `x` and `y` are its middle, from 0 to 1, and it never runs off the edge. */
export function cropSquare(width: number, height: number, { x, y, zoom }: Crop) {
  const side = Math.min(width, height) / Math.max(1, zoom)
  const along = (at: number, size: number) => Math.min(size - side, Math.max(0, at * size - side / 2))
  return { side, left: along(x, width), top: along(y, height) }
}
