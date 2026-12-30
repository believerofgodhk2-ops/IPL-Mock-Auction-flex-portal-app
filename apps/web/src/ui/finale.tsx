import { useEffect, useLayoutEffect, useRef } from 'react'

/** When the hammer lands on a sale, and when UNSOLD falls, in seconds after the result appears. For UNSOLD the same hammer lands at 0.5, once the lights are down, the cross springs up from the blow, and the word follows it. The sound and every CSS animation in finale.css use the same moment. */
export const HIT = 0.44, FALL = 1.26
/** What is flying: 0 a spark with a tail, 1 a slip of paper or foil, 2 dust, 3 a paper streamer, 4 a camera flash. */
interface Bit { x: number; y: number; vx: number; vy: number; born: number; life: number; size: number; hue: string; back: string; drag: number; fall: number; kind: 0 | 1 | 2 | 3 | 4; spin: number; rate: number; lean: number; foil: boolean }
const rnd = (a: number, b: number) => a + Math.random() * (b - a), pick = <T,>(a: T[]) => a[Math.floor(Math.random() * a.length)]!
/** The unlit side of a colour, so paper looks like paper as it turns over. */
const shade = (hex: string, k: number) => `rgb(${[1, 3, 5].map(i => Math.round(parseInt(hex.slice(i, i + 2), 16) * k)).join()})`

/**
 * A sale: sparks off the hammer, two bursts of paper, foil and streamers from the sides, fireworks above, then a light fall of confetti and cameras flashing in the crowd.
 * No sale: dust, ash and dying embers. Drawn behind the words, kept to the sides once the names are up, and not at all for people who ask for less motion.
 */
function Particles({ sold, color }: { sold: boolean; color: string }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const cv = ref.current!, g = cv.getContext('2d')!, box = cv.getBoundingClientRect(), k = Math.min(devicePixelRatio, 1.5), w = box.width, h = box.height, u = Math.min(w, h * 1.3), stage = cv.parentElement!.style
    const hx = parseFloat(stage.getPropertyValue('--hx')) || w / 2, hy = parseFloat(stage.getPropertyValue('--hy')) || h / 2, most = w < 520 ? 460 : 720
    cv.width = w * k; cv.height = h * k; g.scale(k, k)
    const gold = ['#fff6d0', '#ffd977', '#ecbd52', '#ffffff'], paper = ['#ffd24a', '#ffffff', '#ff4d6d', '#3f7bff', '#2fe08a', color, color], party = [...gold, color, '#7dffb9'], bits: Bit[] = []; let raf = 0, last = 0, next = 0, drift = 0, flash = 0
    const add = (n: number, f: () => Partial<Bit>) => { for (let i = 0; i < n && bits.length < most; i++) { const b = { x: 0, y: 0, vx: 0, vy: 0, born: last, life: 1, size: 2, hue: '#ffffff', back: '', drag: 1.6, fall: 0.25, kind: 0, spin: rnd(0, 6.283), rate: 0, lean: 0, foil: false, ...f() } as Bit; if (!b.back) b.back = shade(b.hue, 0.55); bits.push(b) } }
    const shell = (x: number, y: number, n: number, r: number, hues: string[], willow = false) => { const two = [pick(hues), pick(hues)]; add(n, () => { const a = rnd(0, 6.283), v = r * Math.sqrt(rnd(0.25, 1.05)); return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: willow ? rnd(1.5, 2.5) : rnd(0.9, 1.7), size: willow ? rnd(1.4, 2.4) : rnd(1.8, 3.4), hue: pick(two), drag: willow ? 1.9 : 2.4, fall: willow ? 0.3 : 0.2 } }) }
    const slip = (b: Partial<Bit>): Partial<Bit> => { const foil = Math.random() < 0.38; return { kind: 1, size: rnd(5, 10) * Math.min(1.15, Math.max(0.75, u / 620)), hue: foil ? pick(['#ffcf4a', '#ffe08a', '#e9eef8']) : pick(paper), foil, rate: rnd(4, 10) * (Math.random() < 0.5 ? -1 : 1), lean: rnd(-1.2, 1.2), ...b } }
    const cannon = (side: 0 | 1, n: number) => { const go = (): Partial<Bit> => ({ x: side ? w + 6 : -6, y: h * rnd(0.86, 0.98), vx: (side ? -1 : 1) * u * rnd(0.35, 2.1), vy: -h * rnd(1.2, 3.1), life: rnd(3.2, 5.4), drag: rnd(1.5, 2.1), fall: rnd(0.34, 0.5) }); add(n, () => slip(go())); add(Math.round(n / 11), () => ({ ...go(), kind: 3, size: rnd(26, 44), hue: pick(paper), rate: rnd(5, 8), life: rnd(3, 4.6) })) }
    const side = () => (Math.random() < 0.5 ? rnd(0.03, 0.25) : rnd(0.75, 0.97))
    const plan: [number, () => void][] = sold
      ? [[HIT, () => { add(46, () => { const a = rnd(3.4, 6.02), v = u * rnd(0.25, 1.25); return { x: hx, y: hy, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.8, life: rnd(0.35, 0.9), size: rnd(1.4, 3), hue: pick(gold), drag: 2, fall: 0.9 } }); shell(hx, hy, 90, u * 1.5, gold) }], [HIT + 0.1, () => { cannon(0, 92); cannon(1, 92) }], [0.95, () => shell(w * 0.15, h * 0.24, 70, u * 0.66, party)], [1.2, () => shell(w * 0.85, h * 0.2, 70, u * 0.66, party)], [2.1, () => { cannon(0, 44); cannon(1, 44) }], [2.5, () => { shell(w * 0.1, h * 0.16, 80, u * 0.72, gold, true); shell(w * 0.9, h * 0.18, 80, u * 0.72, gold, true) }], [4.6, () => { cannon(0, 36); cannon(1, 36) }]]
      : [[0.5, () => add(26, () => { const a = rnd(3.5, 5.93), v = u * rnd(0.2, 0.7); return { x: hx, y: hy, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.7, life: rnd(0.3, 0.7), size: rnd(1.2, 2.4), hue: pick(['#ff9b84', '#ffd0c4', '#c9cfe2']), drag: 2.2, fall: 0.9 } })], [FALL, () => { add(110, () => { const s = Math.random() < 0.5 ? -1 : 1; return { x: w / 2 + s * rnd(0, u * 0.24), y: h * rnd(0.5, 0.6), vx: s * u * rnd(0.1, 1.1), vy: -h * rnd(0, 0.22), life: rnd(1.1, 2.4), size: rnd(8, 26), hue: '#8d97b8', drag: 2.2, fall: 0.03, kind: 2 } }); add(34, () => ({ x: w / 2 + rnd(-0.25, 0.25) * u, y: h * 0.55, vx: rnd(-0.7, 0.7) * u, vy: -h * rnd(0.1, 0.8), life: rnd(0.7, 1.5), size: rnd(1.5, 3), hue: pick(['#ff7a5c', '#d8412f', '#ffb199']), drag: 1.4, fall: 0.8 })) }]]
    const t0 = performance.now(); let was = 0
    const draw = (ms: number) => {
      const t = Math.max(0, (ms - t0) / 1000), dt = Math.min(0.05, t - was); was = last = t; g.clearRect(0, 0, w, h)
      while (plan.length && t >= plan[0]![0]) plan.shift()![1]()
      if (sold && t > 1.7 && t > next) { next = t + rnd(0.5, 0.95); shell(w * side(), h * rnd(0.08, 0.4), 58, u * rnd(0.5, 0.85), party, Math.random() < 0.3) }
      if (sold && t > 1.2 && t > drift) { drift = t + 0.075; add(1, () => slip({ x: w * (Math.random() < 0.7 ? side() : rnd(0, 1)), y: -12, vx: rnd(-20, 20), vy: h * rnd(0.12, 0.2), life: rnd(5, 8), drag: 0.4, fall: 0.035 })) }
      if (sold && t > 0.7 && t > flash) { flash = t + rnd(0.09, 0.3); add(1, () => ({ kind: 4, x: rnd(0, w), y: h * rnd(0.46, 0.7), life: rnd(0.12, 0.26), size: rnd(7, 19), drag: 0, fall: 0 })) }
      if (!sold && t > 0.9 && t > next) { next = t + 0.09; add(1, () => ({ x: rnd(0, w), y: -8, vx: rnd(-14, 14), vy: h * rnd(0.09, 0.2), life: rnd(4, 7), size: rnd(1.5, 4), hue: Math.random() < 0.16 ? '#c4452f' : pick(['#9aa4c4', '#6d7798', '#c9cfe2']), drag: 0, fall: 0, kind: 1, rate: 1.5 })) }
      for (let i = bits.length - 1; i >= 0; i--) {
        const b = bits[i]!, age = t - b.born, a = age / b.life; if (a >= 1 || b.y > h + 60) { bits[i] = bits.at(-1)!; bits.pop(); continue }
        const d = Math.exp(-b.drag * dt); b.vx *= d; b.vy = b.vy * d + b.fall * h * dt * 2; b.x += b.vx * dt; b.y += b.vy * dt
        if (b.kind === 0) { g.globalCompositeOperation = 'lighter'; g.strokeStyle = b.hue; g.globalAlpha = (1 - a) ** 1.4 * (a > 0.6 ? rnd(0.4, 1) : 1); g.lineWidth = b.size * (1 - a * 0.5); g.beginPath(); g.moveTo(b.x, b.y); g.lineTo(b.x - b.vx * 0.05, b.y - b.vy * 0.05); g.stroke(); continue }
        if (b.kind === 4) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = Math.sin(a * 3.14) * 0.85; g.fillStyle = '#ffffff'; const r = b.size, q = r * 0.09; g.beginPath(); g.moveTo(b.x - r, b.y); g.lineTo(b.x - q, b.y - q); g.lineTo(b.x, b.y - r); g.lineTo(b.x + q, b.y - q); g.lineTo(b.x + r, b.y); g.lineTo(b.x + q, b.y + q); g.lineTo(b.x, b.y + r); g.lineTo(b.x - q, b.y + q); g.fill(); continue }
        g.globalCompositeOperation = 'source-over'
        if (b.kind === 2) { g.fillStyle = b.hue; g.globalAlpha = 0.13 * (1 - a) ** 1.5; g.beginPath(); g.arc(b.x, b.y, b.size * (1 + a * 2.4), 0, 6.283); g.fill(); continue }
        if (b.kind === 3) { // a streamer: a ribbon that ripples along its own path
          const v = Math.hypot(b.vx, b.vy) + 60, dx = -b.vx / v, dy = -b.vy / v - 0.35; g.globalAlpha = Math.min(1, (1 - a) * 3); g.lineWidth = 4.5; g.lineCap = 'round'
          for (let j = 0; j < 9; j++) { const p = (n: number): [number, number] => { const r = Math.sin(n * 0.95 + b.spin + age * b.rate) * 7; return [b.x + (dx * n * b.size) / 5 - dy * r, b.y + (dy * n * b.size) / 5 + dx * r] }; g.strokeStyle = Math.cos((j + 0.5) * 0.95 + b.spin + age * b.rate) > 0 ? b.hue : b.back; g.beginPath(); g.moveTo(...p(j)); g.lineTo(...p(j + 1.1)); g.stroke() } continue
        }
        const turn = b.spin + age * b.rate, f = Math.cos(turn), sway = Math.sin(b.spin + age * 2.1) * (sold ? 13 : 9), z = b.lean + Math.sin(turn * 0.4) * 0.7, c = Math.cos(z), s = Math.sin(z), W = b.size, H = Math.max(0.6, b.size * (sold ? 1.55 : 1) * Math.abs(f))
        g.globalAlpha = Math.min(1, (1 - a) * 3) * (sold ? 1 : 0.7); g.fillStyle = f > 0 ? b.hue : b.back; g.setTransform(k * c, k * s, -k * s, k * c, k * (b.x + sway), k * b.y); g.fillRect(-W / 2, -H / 2, W, H)
        if (b.foil && Math.abs(f) > 0.93) { g.globalAlpha *= (Math.abs(f) - 0.93) * 13; g.fillStyle = '#ffffff'; g.fillRect(-W / 2, -H / 2, W, H) } // foil catches the light as it turns flat on
        g.setTransform(k, 0, 0, k, 0, 0)
      }
      raf = requestAnimationFrame(draw)
    }
    raf = requestAnimationFrame(draw); return () => cancelAnimationFrame(raf)
  }, [sold, color])
  return <canvas ref={ref} className="bits" />
}
/** The stage around a result. It never touches the words, the logo or the banner. */
export function Finale({ sold, color }: { sold: boolean; color: string }) {
  // The strike is sized to the card and placed at its middle, so no part of the hammer is ever cut off. The rings, sparks and flash start from the same spot.
  const box = useRef<HTMLDivElement>(null); useLayoutEffect(() => {
    const b = box.current!, el = b.parentElement!.querySelector<HTMLElement>('.struck'), a = b.getBoundingClientRect(), r = el?.getBoundingClientRect(); if (!el || !r || !a.height) return
    const w = Math.min(a.height * 0.86, a.width * 0.66, 620), at = Math.max(a.height * 0.56, w * 0.56 + 6), y = Math.min(at, a.height - w * 0.17)
    el.style.setProperty('--w', w + 'px'); el.style.setProperty('--pop', String((w * 0.34) / r.width)); el.style.setProperty('--drop', a.top + y - (r.top + r.height / 2) + 'px'); b.style.setProperty('--hx', r.left + r.width / 2 - a.left + 'px'); b.style.setProperty('--hy', y + 'px')
  }, [])
  return <div ref={box} className={`finale ${sold ? 'confetti' : 'dark'}`} aria-hidden="true">
    {sold ? <><i className="rays" /><i className="sweep a" /><i className="sweep b" /><i className="glow" /><i className="wave" /><i className="wave b" /><i className="wave c" /></> : <><i className="beam a" /><i className="beam b" /><i className="beam c" /><i className="spot" /><i className="fissure" /><i className="wave" /></>}
    <Particles sold={sold} color={color} />
    {sold ? <i className="burst" /> : <><i className="shutter l" /><i className="shutter r" /></>}
  </div>
}
