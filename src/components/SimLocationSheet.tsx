import { useEffect, useState } from 'react'
import { CAMPUS_CENTER } from '../lib/config'
import { inCampus } from '../lib/geo'
import { getSimPosition, setSimPosition, type SimPosition } from '../lib/simPosition'
import { MapView } from './MapView'
import { Button, Sheet } from './ui'

/** 展示模式：在地圖上點選「目前位置」（不限地標），僅限校園範圍內 */
export function SimLocationSheet({ open, onClose, onChange }: { open: boolean; onClose: () => void; onChange: () => void }) {
  const [sel, setSel] = useState<SimPosition | null>(null)
  const [outside, setOutside] = useState(false)

  useEffect(() => {
    if (open) {
      setSel(getSimPosition())
      setOutside(false)
    }
  }, [open])

  return (
    <Sheet open={open} onClose={onClose} title="模擬目前位置">
      <MapView
        className="h-[300px] w-full overflow-hidden rounded-2xl"
        center={sel ?? CAMPUS_CENTER}
        zoom={17}
        me={sel}
        onMapClick={(lat, lng) => {
          const ok = inCampus(lat, lng)
          setOutside(!ok)
          if (ok) setSel({ lat, lng })
        }}
      />
      <p className={`mt-2 min-h-5 text-[13px] ${outside ? 'text-bad' : 'text-muted'}`}>
        {outside ? '請選擇校園範圍內的位置。' : sel ? `${sel.lat.toFixed(5)}，${sel.lng.toFixed(5)}` : '點選地圖上的任一處，即設為目前位置。'}
      </p>
      <div className="mt-3 grid grid-cols-2 gap-2.5">
        <Button
          variant="secondary"
          onClick={() => {
            setSimPosition(null)
            onChange()
            onClose()
          }}
        >
          改用裝置定位
        </Button>
        <Button
          disabled={!sel}
          onClick={() => {
            setSimPosition(sel)
            onChange()
            onClose()
          }}
        >
          使用此位置
        </Button>
      </div>
    </Sheet>
  )
}
