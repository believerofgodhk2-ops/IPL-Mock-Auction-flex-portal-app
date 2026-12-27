import { useEffect, useState } from 'react'
import type { PlayerInfo } from '@auction/engine'
import { photoOf, type Photo } from '../lib/photo.ts'
import { roleClass } from './ui.tsx'

const initials = (n: string) => n.split(/\s+/).map(x => x[0]).filter(Boolean).slice(0, 3).join('').toUpperCase()

/** The photo for the player on stage, or null while looking and whenever there is none. */
export function usePhoto(p: PlayerInfo | undefined): [Photo | null, () => void] {
  const [got, set] = useState<{ id: string; photo: Photo } | null>(null)
  useEffect(() => {
    if (!p) return
    let live = true // the short wait skips lookups for players who flash past at 15x
    const wide = matchMedia('(min-width:1081px)'), go = () => { if (wide.matches) void photoOf(p).then(photo => { if (live && photo) set({ id: p.id, photo }) }) }, t = setTimeout(go, 200); wide.addEventListener('change', go)
    return () => { live = false; clearTimeout(t); wide.removeEventListener('change', go) }
  }, [p?.id])
  return [got && got.id === p?.id ? got.photo : null, () => set(null)]
}
/** The initials stay underneath, so the box is never empty and never changes size. */
export function Portrait({ p, photo, fail }: { p: PlayerInfo; photo: Photo | null; fail: () => void }) {
  const c = photo?.crop, pc = (n: number) => n * 100 + '%'
  return <div className={`photo ${roleClass(p)}${photo ? ' has' : ''}`} aria-hidden={photo ? undefined : true}><span aria-hidden="true">{initials(p.name)}</span>
    {photo && <img key={photo.src} src={photo.src} alt={`${p.name}, portrait`} crossOrigin={c ? 'anonymous' : undefined} referrerPolicy="no-referrer" onError={fail} className={c ? undefined : 'whole'}
      style={c ? { width: pc(photo.w / c.w), height: pc(photo.h / c.h), left: pc(-c.x / c.w), top: pc(-c.y / c.h) } : undefined} />}</div>
}
export const Credit = ({ photo }: { photo: Photo | null }) => photo?.credit ? <a className="credit" href={photo.credit.url} target="_blank" rel="noreferrer" title={photo.credit.text}>{photo.credit.text}</a> : null
