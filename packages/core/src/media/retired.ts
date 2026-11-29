import { query } from '../infra/db.ts'
import { FRAME_PNG_TIERS } from './collage.ts'
import { frameAvifKey, framePngKey, getStorage } from './storage.ts'

/**
 * How long a replaced frame or sketch stays in storage. It covers a client holding an older hall page:
 * the hall route caches 5 minutes, and an installed app revalidates its cached pages on launch and resume.
 */
export const MEDIA_RETENTION_DAYS = 30
const BATCH = 200

/** Keeps replaced files for the retention period instead of deleting them at once. */
export async function retireMedia(keys: readonly string[], now = new Date()): Promise<void> {
  const after = new Date(now.getTime() + MEDIA_RETENTION_DAYS * 24 * 60 * 60 * 1000)
  for (const key of keys) {
    await query(`insert into media_retired (key, retire_after) values ($1, $2) on conflict (key) do nothing`, [key, after])
  }
}

/**
 * Deletes retired files whose time is up, at most BATCH per call. A key a piece names again (a later
 * rendering wrote the same key) is kept and forgotten instead. Returns the number of files deleted.
 */
export async function purgeRetiredMedia(now = new Date()): Promise<number> {
  const due = await query<{ key: string }>(
    `select key from media_retired where retire_after <= $1 order by retire_after limit $2`,
    [now, BATCH],
  )
  if (due.length === 0) return 0
  const live = new Set<string>()
  const rows = await query<{ flattened_key: string | null; sketch_key: string | null }>(
    `select flattened_key, sketch_key from pieces where flattened_key = any($1) or sketch_key = any($1)
        or flattened_key = any($2)`,
    [due.map((d) => d.key), due.map((d) => d.key.replace(/(\.avif|@\d+\.png)$/, '.webp'))],
  )
  for (const row of rows) {
    if (row.flattened_key) {
      live.add(row.flattened_key).add(frameAvifKey(row.flattened_key))
      for (const tier of FRAME_PNG_TIERS) live.add(framePngKey(row.flattened_key, tier))
    }
    if (row.sketch_key) live.add(row.sketch_key)
  }
  const storage = getStorage()
  let deleted = 0
  for (const { key } of due) {
    if (!live.has(key)) {
      await storage.remove(key).catch(() => {})
      deleted++
    }
    await query(`delete from media_retired where key = $1`, [key])
  }
  return deleted
}
