import { useCallback, useEffect, useState } from 'react'
import { CAMPUS_CENTER } from './config'
import { isDevMode } from './dev'
import { inCampus } from './geo'
import { getSimPosition } from './simPosition'

export interface Position {
  lat: number
  lng: number
  source: 'gps' | 'demo'
}

const FALLBACK: Position = { lat: CAMPUS_CENTER.lat + 0.0003, lng: CAMPUS_CENTER.lng + 0.0008, source: 'demo' }

// 展示模式且已指定位置時，以指定位置為準
const simulated = (): Position | null => {
  const p = isDevMode() ? getSimPosition() : null
  return p ? { ...p, source: 'demo' } : null
}

/** 取得目前位置；在校園外或無法定位時，使用校園內的示範位置，以便展示。 */
export function usePosition() {
  const [pos, setPos] = useState<Position>(() => simulated() ?? FALLBACK)
  const [loading, setLoading] = useState(true)

  const refresh = useCallback(() => {
    const sim = simulated()
    if (sim) {
      setPos(sim)
      setLoading(false)
      return
    }
    if (!('geolocation' in navigator)) {
      setPos(FALLBACK)
      setLoading(false)
      return
    }
    setLoading(true)
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const { latitude: lat, longitude: lng } = p.coords
        setPos(inCampus(lat, lng) ? { lat, lng, source: 'gps' } : FALLBACK)
        setLoading(false)
      },
      () => {
        setPos(FALLBACK)
        setLoading(false)
      },
      { enableHighAccuracy: true, timeout: 6000, maximumAge: 15000 },
    )
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  return { pos, loading, refresh }
}
