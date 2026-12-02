import { useState } from 'react'
import * as api from '../api'
import { errMsg, useApp } from '../context/App'
import { Button, Sheet, StarPicker, Textarea } from './ui'

export function RateSheet({ open, onClose, rentalId, targetName, role, onDone }: { open: boolean; onClose: () => void; rentalId: number; targetName: string; role: 'Owner' | 'Borrower'; onDone: () => void }) {
  const { toast } = useApp()
  const [score, setScore] = useState(0)
  const [comment, setComment] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit() {
    setBusy(true)
    try {
      await api.rateRental(rentalId, score, comment)
      toast('已送出評價', 'good')
      onDone()
      onClose()
    } catch (e) {
      toast(errMsg(e), 'bad')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open={open} onClose={onClose} title={role === 'Owner' ? `評價借車者 ${targetName}` : `評價車主 ${targetName}`}>
      <div className="space-y-3 pb-2">
        <StarPicker value={score} onChange={setScore} />
        <Textarea id="rate-comment" aria-label="評語" placeholder={role === 'Owner' ? '歸還是否準時、位置是否正確（選填）' : '車況、還車範圍說明是否清楚（選填）'} value={comment} onChange={(e) => setComment(e.target.value)} maxLength={200} />
        <Button block disabled={score === 0} loading={busy} onClick={submit}>
          送出評價
        </Button>
      </div>
    </Sheet>
  )
}
