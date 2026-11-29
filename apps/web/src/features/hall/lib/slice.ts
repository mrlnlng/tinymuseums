import { ensureEpoch, getStableHallSlice, type StableHallSliceDto } from '@tiny/core'

const EMPTY: StableHallSliceDto = { epochId: 0, revision: '0-empty', slots: [], nextIndex: null, totalSlots: 0 }
const TTL_MS = 30_000

// In-process rather than unstable_cache: Amplify never regenerates entries in the
// Next.js incremental cache, so anything stored there stays stale until the next deploy.
const memo = new Map<number, { at: number; slice: Promise<StableHallSliceDto> }>()

export function firstSlice(size: number): Promise<StableHallSliceDto> {
  const hit = memo.get(size)
  if (hit && Date.now() - hit.at < TTL_MS) return hit.slice

  const slice = ensureEpoch().then((epoch) => (epoch ? getStableHallSlice(epoch, 0, size) : EMPTY))
  memo.set(size, { at: Date.now(), slice })
  slice.catch(() => memo.delete(size))
  return slice
}
