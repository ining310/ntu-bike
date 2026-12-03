const COLORS: Record<string, string> = { gray: '#8a8d92', black: '#2b2b2e', blue: '#3b6fd6', white: '#d5d8dc', red: '#c0392b' }

/** 依車輛特徵推測車身顏色（黑、白、灰、藍、紅），預設灰色 */
export function bikeColor(features: string[]): keyof typeof COLORS {
  if (features.some((f) => f.includes('黑'))) return 'black'
  if (features.some((f) => f.includes('白'))) return 'white'
  if (features.some((f) => f.includes('藍'))) return 'blue'
  if (features.some((f) => f.includes('紅'))) return 'red'
  return 'gray'
}

/** 單車示意圖：沒有單車本身的照片時使用，車身顏色依特徵變化。 */
export function BikeArt({ features, className = '' }: { features: string[]; className?: string }) {
  const color = COLORS[bikeColor(features)]
  const frame = 'M30 54L52 54L45 32L80 32L90 54M52 54L66 32M45 32L41 27H50M80 32L77 23H88'
  return (
    <svg className={`block size-full ${className}`} viewBox="0 0 120 80" preserveAspectRatio="xMidYMid meet" role="img" aria-label="單車示意圖">
      <rect width="120" height="80" className="fill-soft" />
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="30" cy="54" r="15" className="stroke-muted" strokeWidth="2.5" />
        <circle cx="90" cy="54" r="15" className="stroke-muted" strokeWidth="2.5" />
        <path d={frame} className="stroke-muted" strokeOpacity=".35" strokeWidth="7" />
        <path d={frame} stroke={color} strokeWidth="4" />
      </g>
    </svg>
  )
}
