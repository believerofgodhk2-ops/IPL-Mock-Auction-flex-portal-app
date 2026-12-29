import { useEffect, useRef } from 'react'

/** When the hammer lands on a sale, and when UNSOLD falls, in seconds after the result appears. For UNSOLD the same hammer lands at 0.5, once the lights are down, and the word follows it. The sound and every CSS animation in finale.css use the same moment. */
export const HIT = 0.3, FALL = 0.86
interface Bit { x: number; y: number; vx: number; vy: number; born: number; life: number; size: number; hue: string; drag: number; fall: number; kind: 0 | 1 | 2; spin: number }
const rnd = (a: number, b: number) => a + Math.random() * (b - a), pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]!

/** Fireworks, sparks and streamers for a sale. Dust, ash and dying embers when nobody bids. Drawn behind the words, and not at all for people who ask for less motion. */
function Particles({ sold, color }: { sold: boolean; color: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const cv = ref.current!, g = cv.getContext('2d')!, box = cv.getBoundingClientRect(), k = Math.min(devicePixelRatio, 1.25), w = box.width, h = box.height, u = Math.min(w, h * 1.3)
    cv.width = w * k; cv.height = h * k; g.scale(k, k)
    const gold = ['#fff6d0', '#ffd977', '#ecbd52', '#ffffff'], party = [...gold, color, color, '#7dffb9'], bits: Bit[] = []; let raf = 0, last = 0, next = 0
    const add = (n: number, f: () => Partial<Bit>) => { for (let i = 0; i < n && bits.length < 620; i++) bits.push({ x: 0, y: 0, vx: 0, vy: 0, born: last, life: 1, size: 2, hue: '#fff', drag: 1.6, fall: 0.25, kind: 0, spin: rnd(0, 6), ...f() }) }
    const shell = (x: number, y: number, n: number, r: number, hues: string[]) => { const two = [pick(hues), pick(hues)]; add(n, () => { const a = rnd(0, 6.283), v = r * rnd(0.55, 1.05); return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rnd(0.9, 1.7), size: rnd(1.8, 3.6), hue: pick(two), drag: 2.4, fall: 0.22 } }) }
    const cannon = (side: 0 | 1) => add(64, () => ({ x: side ? w : 0, y: h * 0.92, vx: (side ? -1 : 1) * u * rnd(0.35, 1.5), vy: -h * rnd(0.9, 2), life: rnd(2.4, 3.8), size: rnd(4, 8), hue: pick(party), drag: 1.1, fall: 0.75, kind: 1 }))
    const plan: [number, () => void][] = sold
      ? [[HIT, () => { shell(w / 2, h * 0.34, 130, u * 1.5, gold); cannon(0); cannon(1) }], [0.75, () => shell(w * 0.16, h * 0.24, 70, u * 0.62, party)], [0.95, () => shell(w * 0.84, h * 0.2, 70, u * 0.62, party)], [1.7, () => { cannon(0); cannon(1) }], [3.4, () => { cannon(0); cannon(1) }], [5.2, () => { cannon(0); cannon(1) }]]
      : [[FALL, () => { add(110, () => { const s = Math.random() < 0.5 ? -1 : 1; return { x: w / 2 + s * rnd(0, u * 0.24), y: h * rnd(0.5, 0.6), vx: s * u * rnd(0.1, 1.1), vy: -h * rnd(0, 0.22), life: rnd(1.1, 2.4), size: rnd(8, 26), hue: '#8d97b8', drag: 2.2, fall: 0.03, kind: 2 } }); add(34, () => ({ x: w / 2 + rnd(-0.25, 0.25) * u, y: h * 0.55, vx: rnd(-0.7, 0.7) * u, vy: -h * rnd(0.1, 0.8), life: rnd(0.7, 1.5), size: rnd(1.5, 3), hue: pick(['#ff7a5c', '#d8412f', '#ffb199']), drag: 1.4, fall: 0.8 })) }]]
    const t0 = performance.now(); let was = 0
    const draw = (ms: number) => {
      const t = Math.max(0, (ms - t0) / 1000), dt = Math.min(0.05, t - was); was = last = t; g.clearRect(0, 0, w, h)
      while (plan.length && t >= plan[0]![0]) plan.shift()![1]()
      if (sold && t > 1.5 && t > next) { next = t + rnd(0.24, 0.5); shell(w * (Math.random() < 0.5 ? rnd(0.04, 0.27) : rnd(0.73, 0.96)), h * rnd(0.08, 0.42), 72, u * rnd(0.5, 0.85), party) }
      if (!sold && t > 0.9 && t > next) { next = t + 0.09; add(1, () => ({ x: rnd(0, w), y: -8, vx: rnd(-14, 14), vy: h * rnd(0.09, 0.2), life: rnd(4, 7), size: rnd(1.5, 4), hue: Math.random() < 0.16 ? '#c4452f' : pick(['#9aa4c4', '#6d7798', '#c9cfe2']), drag: 0, fall: 0, kind: 1 })) }
      for (let i = bits.length - 1; i >= 0; i--) {
        const b = bits[i]!, a = (t - b.born) / b.life; if (a >= 1) { bits[i] = bits.at(-1)!; bits.pop(); continue }
        const d = Math.exp(-b.drag * dt); b.vx *= d; b.vy = b.vy * d + b.fall * h * dt * 2; b.x += b.vx * dt; b.y += b.vy * dt
        g.fillStyle = g.strokeStyle = b.hue
        if (b.kind === 0) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = (1 - a) ** 1.4; g.lineWidth = b.size; g.beginPath(); g.moveTo(b.x, b.y); g.lineTo(b.x - b.vx * 0.045, b.y - b.vy * 0.045); g.stroke() }
        else if (b.kind === 1) { g.globalCompositeOperation = 'source-over'; const f = Math.cos(b.spin + t * (sold ? 7 : 1.5)); g.globalAlpha = Math.min(1, (1 - a) * 3) * (sold ? 1 : 0.7); g.fillRect(b.x + (sold ? 0 : Math.sin(b.spin + t) * 9), b.y, b.size * Math.max(0.2, Math.abs(f)), b.size * (sold ? 1.7 : 1)) }
        else { g.globalCompositeOperation = 'source-over'; g.globalAlpha = 0.13 * (1 - a) ** 1.5; g.beginPath(); g.arc(b.x, b.y, b.size * (1 + a * 2.4), 0, 6.283); g.fill() }
      }
      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw); return () => cancelAnimationFrame(raf)
  }, [sold, color])
  return <canvas ref={ref} className="bits" />
}
/** The stage around a result. It never touches the words, the logo or the banner. */
export function Finale({ sold, color }: { sold: boolean; color: string }) {
  return <div className={`finale ${sold ? 'confetti' : 'dark'}`} aria-hidden="true">
    {sold ? <><i className="rays" /><i className="glow" /><i className="wave" /><i className="wave b" /><i className="wave c" /></> : <><i className="beam a" /><i className="beam b" /><i className="beam c" /><i className="spot" /><i className="fissure" /><i className="wave" /></>}
    <Particles sold={sold} color={color} />
    {sold ? <i className="burst" /> : <><i className="shutter l" /><i className="shutter r" /></>}
    <svg className="strike" viewBox="0 0 100 100"><use href="#gavel" /></svg>
  </div>
}
