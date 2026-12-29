import { WELCOME } from '@auction/engine'
import { pref } from './platform.ts'

/**
 * Chooses the passages for the next opening welcome. Each part has its own shuffled pile, remembered on this device, and every version
 * is used once before any comes round again. A new pile never starts with the version just heard.
 */
export function nextWelcome(): number[] {
  let old: number[][] = []; try { old = JSON.parse(pref.get('welcome') ?? '[]') as number[][] } catch { /* start afresh */ }
  const picks: number[] = [], piles = WELCOME.map((v, i) => {
    // The first entry of a pile is the one just used, the rest are still to come.
    const [last, ...rest] = Array.isArray(old[i]) ? old[i]!.filter(n => Number.isInteger(n) && n >= 0 && n < v.length) : []
    const all = v.map((_, n) => n), left = rest.length ? rest : all.filter(n => n !== last), pick = left[Math.floor(Math.random() * left.length)]!
    picks.push(pick); return [pick, ...(rest.length ? rest : all).filter(n => n !== pick)]
  })
  pref.set('welcome', JSON.stringify(piles)); return picks
}
