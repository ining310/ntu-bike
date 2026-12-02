import { CREDIT_THRESHOLD } from './config'

export function creditLabel(score: number | null | undefined): { text: string; tone: 'good' | 'neutral' | 'warn' | 'bad' } {
  if (score == null) return { text: '新使用者', tone: 'neutral' }
  if (score >= 4.5) return { text: '優良', tone: 'good' }
  if (score >= CREDIT_THRESHOLD) return { text: '良好', tone: 'neutral' }
  return { text: '待改善', tone: 'bad' }
}
