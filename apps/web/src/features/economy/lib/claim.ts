import type { SourceId } from '@tiny/core/economy'

export interface ClaimRequest {
  source: SourceId
  tzOffset: number
  feature?: string
  pieceId?: string
  game?: string
  runId?: string
  score?: number
}

export function tzOffsetNow(now: Date = new Date()): number {
  return -now.getTimezoneOffset()
}
