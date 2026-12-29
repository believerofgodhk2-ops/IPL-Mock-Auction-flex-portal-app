import type { ReactNode } from 'react'
import type { Franchise, TeamId } from '@auction/engine'

/** Original emblems: a landmark or craft from each franchise's home, never the franchise's own logo. Drawn in a 28 by 21 box. */
const line = (d: string, w = 1.5) => <path d={d} fill="none" stroke="currentColor" strokeWidth={w} strokeLinecap="round" />
const solid = (d: string) => <path d={d} fill="currentColor" fillRule="evenodd" />
const dots = (p: number[][], r = 1.1) => p.map(([x, y]) => `M${x! - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`).join('')
const ear = Array.from({ length: 5 }, (_, i) => `M14 ${6 + i * 2.6}q-4.200-.6-3.600-3.800 3.600.4 3.600 3.800zM14 ${6 + i * 2.6}q4.200-.6 3.600-3.800-3.600.4-3.600 3.800z`).join('') + 'M14 4.200q-1.800-2 0-4.200 1.800 2.200 0 4.200z'
export const EMBLEMS: Record<TeamId, { of: string; art: ReactNode }> = {
  CSK: { of: 'a temple tower', art: solid('M2 21V17H26V21H16.300V18.300H11.700V21zM4.500 16V12.700H23.500V16zM7 11.700V8.700H21V11.700zM9.300 7.700V5.200H18.700V7.700zM10.800 4.300a3.200 3.200 0 0 1 6.400 0z') },
  MI: { of: 'the Gateway of India', art: solid('M1.500 21V7.500H26.500V21H18.300V13.500a4.300 4.500 0 0 0-8.600 0V21H7.800V15.500a1.700 2 0 0 0-3.400 0V21zM23.600 21V15.500a1.700 2 0 0 0-3.400 0V21zM9 6.700V5.200a5 4 0 0 1 10 0V6.700zM2 6.700V2.500h2.500V6.700zM23.500 6.700V2.500H26V6.700z') },
  RCB: { of: 'Vidhana Soudha', art: solid('M9.500 8a4.500 5 0 0 1 9 0zM13.500 2.800V.3h1v2.500zM1 11V8.800H27V11zM0 21V18.800H28V21z' + [2, 5.6, 9.2, 12.8, 16.4, 20, 23.6].map(x => `M${x} 18V11.800h2.200V18z`).join('')) },
  KKR: { of: 'Howrah Bridge', art: line('M.8 15.500 7 3.500 14 11.500 21 3.500 27.200 15.500M7 2.500V20.500M21 2.500V20.500M.8 16.500H27.200M3.900 10V16M10.500 8V16M14 12V16M17.500 8V16M24.100 10V16') },
  SRH: { of: 'the Charminar', art: solid('M2.500 21V5.500h3.300V21zM22.200 21V5.500h3.300V21zM6.800 21V10.500H21.200V21H18.200V17a4.200 4.300 0 0 0-8.400 0V21zM8.500 9.700V7H19.500V9.700zM2.300 4.800a1.900 2.300 0 0 1 3.700 0zM22 4.800a1.900 2.300 0 0 1 3.700 0zM4 2.300V.6h.4V2.300zM23.700 2.300V.6h.4V2.300z') },
  RR: { of: 'Hawa Mahal', art: solid('M1.500 21V14.500H5V9.500H8.500V5H12V2.500a2 2.200 0 0 1 4 0V5H19.500V9.500H23V14.500H26.500V21z' + dots([[14, 7.3], [10.3, 12], [14, 12], [17.7, 12], [5.4, 17.5], [9.7, 17.5], [14, 17.5], [18.3, 17.5], [22.6, 17.5]], 1.15)) },
  DC: { of: 'India Gate', art: solid('M4.500 21V6.500H23.500V21H17.800V13a3.800 4.200 0 0 0-7.600 0V21zM3.300 5.700V3.700H24.700V5.700zM7.500 3V1.200H20.500V3z') },
  PBKS: { of: 'ears of wheat', art: <>{[0, -27, 27].map(a => <g key={a} transform={`rotate(${a} 14 24) translate(0 ${a ? 2 : 0})`}>{solid(ear)}{line('M14 15V23', 1.2)}</g>)}</> },
  GT: { of: 'a spinning wheel', art: <><circle cx="10" cy="10.500" r="8.200" fill="none" stroke="currentColor" strokeWidth="1.700" /><circle cx="23.500" cy="14.500" r="2.800" fill="none" stroke="currentColor" strokeWidth="1.500" />{line('M10 2.500V18.500M2 10.500H18M4.300 4.800 15.700 16.200M15.700 4.800 4.300 16.200', 1.1)}{line('M11 2.300 24 11.700M11 18.700 23 17.300M2 20.400H27')}</> },
  LSG: { of: 'the Rumi Darwaza', art: solid('M1.500 21V12a12.500 10.300 0 0 1 25 0V21H20.500V14.500a6.500 6.300 0 0 0-13 0V21zM13.200 1.300a.8.8 0 1 1 1.600 0z' + dots([[4.500, 14.5], [5.600, 10], [9, 6.700], [14, 5.300], [19, 6.700], [22.400, 10], [23.500, 14.5]], 1)) },
}
/** The anniversary laurel round the larger crests */
const LEAVES = [0, 1, 2, 3, 4, 5].map(i => { const a = ((118 + i * 23) * Math.PI) / 180; return { x: 42 + 33 * Math.cos(a), y: 29 + 28 * Math.sin(a), r: 118 + i * 23 + 62, s: 1 - i * 0.07 } })

/** Franchises whose shield carries a blend of their jersey colours in place of a flat colour. Each is defined once, in index.html. */
const ART: Partial<Record<TeamId, string>> = { LSG: 'url(#lsg-art)', RCB: 'url(#rcb-art)', PBKS: 'url(#pbks-art)' }
/** Below 44px a crest shows only its letters, because the drawing would not read. */
export function Crest({ id, team, size = 40, grand }: { id: TeamId; team: Franchise; size?: number; grand?: boolean }) {
  const full = size >= 44, body = 'M25 3.500 46.500 10v20.500C46.500 42 37 49.500 25 52.700 13 49.500 3.500 42 3.500 30.500V10z', fs = id.length > 3 ? 10.5 : id.length > 2 ? 12.5 : 14
  const shield = <><path d="M25 0 49.5 7.5v23C49.5 44 39 52.500 25 56 11 52.500.5 44 .5 30.500v-23z" fill="url(#g1)" /><path d={body} fill={ART[id] ?? team.color} />
    {full ? <><path d="M25 3.500 25 52.700C13 49.500 3.500 42 3.500 30.500V10z" fill="#fff" opacity=".13" /><path d={body} fill="url(#depth)" /><g transform="translate(11 8.500)" color={team.ink}>{EMBLEMS[id].art}</g>
      <path d="M-1 32.500H51L48 39 51 45.500H-1L2 39z" fill="url(#g1)" stroke="#7a4c0c" strokeWidth=".7" /><text x="25" y={39 + fs * 0.35} textAnchor="middle" fill="#0d1550" fontFamily="Saira Condensed, sans-serif" fontWeight="700" fontSize={fs} letterSpacing=".4">{id}</text></>
      : <><path d="M25 3.500 46.500 10v14C33 20 17 20 3.500 24V10z" fill="#fff" opacity=".22" /><path d="M25 6.500 43.700 12v18.500C43.700 40.500 35.500 47 25 49.800 14.500 47 6.300 40.500 6.300 30.500V12z" fill="none" stroke={team.ink} strokeOpacity=".4" /><text x="25" y="34" textAnchor="middle" fill={team.ink} fontFamily="Saira Condensed, sans-serif" fontWeight="700" fontSize={id.length > 3 ? 16 : id.length > 2 ? 20 : 23}>{id}</text></>}</>
  if (!grand) return <svg className="crest" width={size} height={size * 1.12} viewBox={full ? '-1 0 52 58' : '0 0 50 56'} aria-hidden="true">{shield}</svg>
  return <svg className="crest" width={size} height={size * 0.8} viewBox="0 0 84 67" aria-hidden="true">{[1, -1].map(m => <g key={m} transform={m < 0 ? 'translate(84 0) scale(-1 1)' : undefined} fill="url(#g1)">{LEAVES.map((l, i) => <path key={i} d="M0-7C4-3 4 3 0 7-4 3-4-3 0-7z" transform={`translate(${l.x} ${l.y}) rotate(${l.r}) scale(${l.s})`} />)}</g>)}<g transform="translate(17 1) scale(1)">{shield}</g></svg>
}
