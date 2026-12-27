/** Finds front-facing faces. A port of pico (https://github.com/nenadmarkus/picojs), MIT licence, (c) Nenad Markus. It locates faces; it does not recognise anyone. */
export interface Face { x: number; y: number; size: number; score: number }
type Classify = (r: number, c: number, s: number) => number

export function detector(file: ArrayBuffer) {
  const v = new DataView(file), depth = v.getInt32(8, true), trees = v.getInt32(12, true), leaves = 2 ** depth
  const codes = new Int8Array(4 * leaves * trees), preds = new Float32Array(leaves * trees), stop = new Float32Array(trees)
  for (let t = 0, p = 16; t < trees; t++) {
    codes.set(new Int8Array(file, p, 4 * leaves - 4), 4 * leaves * t + 4); p += 4 * leaves - 4
    for (let i = 0; i < leaves; i++, p += 4) preds[leaves * t + i] = v.getFloat32(p, true)
    stop[t] = v.getFloat32(p, true); p += 4
  }
  return (px: Uint8Array, w: number, h: number): Face[] => {
    const at = (r: number, c: number, s: number, i: number) => px[((r + codes[i]! * s) >> 8) * w + ((c + codes[i + 1]! * s) >> 8)]!
    const classify: Classify = (r, c, s) => {
      r *= 256; c *= 256; let o = 0
      for (let t = 0; t < trees; t++) {
        const root = 4 * leaves * t; let n = 1
        for (let j = 0; j < depth; j++) n = 2 * n + Number(at(r, c, s, root + 4 * n) <= at(r, c, s, root + 4 * n + 2))
        o += preds[leaves * t + n - leaves]!
        if (o <= stop[t]!) return -1
      }
      return o - stop[trees - 1]!
    }
    const hits: Face[] = []
    for (let s = 36; s <= Math.min(w, h); s *= 1.1) {
      const step = Math.max(1, Math.floor(s * 0.1)), off = Math.floor(s / 2 + 1)
      for (let y = off; y <= h - off; y += step) for (let x = off; x <= w - off; x += step) { const score = classify(y, x, s); if (score > 0) hits.push({ x, y, size: s, score }) }
    }
    hits.sort((a, b) => b.score - a.score)
    const used = new Set<number>(), out: Face[] = []
    hits.forEach((a, i) => {
      if (used.has(i)) return
      const g = hits.filter((b, j) => {
        if (j < i) return false
        const ov = (p: 'x' | 'y') => Math.max(0, Math.min(a[p] + a.size / 2, b[p] + b.size / 2) - Math.max(a[p] - a.size / 2, b[p] - b.size / 2)), o = ov('x') * ov('y')
        const same = o / (a.size ** 2 + b.size ** 2 - o) > 0.2; if (same) used.add(j); return same
      }), sum = (k: keyof Face) => g.reduce((n, b) => n + b[k], 0)
      out.push({ x: sum('x') / g.length, y: sum('y') / g.length, size: sum('size') / g.length, score: sum('score') })
    })
    return out
  }
}

export interface Crop { x: number; y: number; w: number; h: number }
/** A head-and-shoulders crop of the given shape, or null when there is no clear single front-facing person. Units are image pixels. */
export function portrait(faces: Face[], w: number, h: number, ratio: number): Crop | null {
  const [a, b] = faces.filter(f => f.score > 10).sort((p, q) => q.size - p.size)
  if (!a || (b && b.size > a.size * 0.6)) return null // nobody facing the camera, or no way to tell who is who
  const ch = Math.min(a.size * 2.1, h, w / ratio), cw = ch * ratio
  if (cw < 90) return null // too small to look sharp in the box
  const fit = (v: number, max: number) => Math.max(0, Math.min(v, max))
  return { x: fit(a.x - cw / 2, w - cw), y: fit(a.y - ch * 0.48, h - ch), w: cw, h: ch }
}
