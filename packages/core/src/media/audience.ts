import { queryOne } from '../infra/db.ts'

/** Who may fetch a stored file: anyone (and any cache), or only its owner, never kept in a shared cache. */
export type MediaAudience = 'public' | { member: string } | { artist: string }

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}'
const MEMBER_FILE = new RegExp(`^members/(${UUID})/`, 'i')
const ARTIST_FILE = new RegExp(`^artists/(${UUID})/(originals|derivatives)/`, 'i')
const PIECE_FILE = new RegExp(`^pieces/(${UUID})/`, 'i')

/**
 * Members' photos and artists' full-size uploads are their owner's alone; an artist's renditions, frames
 * and sketches are public once the artist is live and the owner's until then (plan 4.5).
 */
export async function mediaAudience(key: string): Promise<MediaAudience> {
  const member = MEMBER_FILE.exec(key)
  if (member) return { member: member[1].toLowerCase() }

  const artistFile = ARTIST_FILE.exec(key)
  const piece = artistFile ? null : PIECE_FILE.exec(key)
  if (!artistFile && !piece) return 'public'
  if (artistFile?.[2] === 'originals') return { artist: artistFile[1].toLowerCase() }

  const row = artistFile
    ? await queryOne<{ id: string; status: string }>(`select id, status from artists where id = $1`, [artistFile[1]])
    : await queryOne<{ id: string; status: string }>(
        `select a.id, a.status from pieces p join artists a on a.id = p.artist_id where p.id = $1`,
        [piece![1]],
      )
  // An unknown owner keeps the old public answer: the file is gone or retired, and the route 404s a gone one.
  if (!row || row.status === 'live') return 'public'
  return { artist: row.id }
}
