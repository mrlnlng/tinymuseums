'use server'

import { revalidatePath } from 'next/cache'
import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { giveStamps, MAX_GIFT, setMemberVerified, type MuseumDoor } from '@tiny/core'
import { clientIp } from '@/shared/lib/client-ip'
import {
  clearSessionCookie,
  requireArtist,
  requireHallOwner,
  setSessionCookie,
  SESSION_COOKIE,
} from '@/shared/lib/session'
import { studioService } from './studio-service-instance'

function back(path: string, message: string, kind: 'ok' | 'bad' = 'ok'): never {
  redirect(`${path}${path.includes('?') ? '&' : '?'}m=${encodeURIComponent(message)}&k=${kind}`)
}

export async function signInAction(formData: FormData): Promise<void> {
  const result = await studioService.signIn({
    email: String(formData.get('email') ?? ''),
    password: String(formData.get('password') ?? ''),
    ip: clientIp(await headers()),
  })
  if (!result.ok) back('/studio/sign-in', result.error, 'bad')

  await setSessionCookie(result.token, result.expiresAt)
  redirect('/studio')
}

export async function signOutAction(): Promise<void> {
  const store = await cookies()
  const token = store.get(SESSION_COOKIE)?.value
  if (token) await studioService.signOut(token)
  await clearSessionCookie()
  redirect('/studio/sign-in')
}

export async function updatePieceAction(formData: FormData): Promise<void> {
  const artist = await requireArtist()
  const id = String(formData.get('id') ?? '')
  const here = `/studio/paintings?id=${encodeURIComponent(id)}`

  const result = await studioService.updatePiece(artist, {
    id,
    title: String(formData.get('title') ?? ''),
    description: String(formData.get('description') ?? ''),
    shopUrl: String(formData.get('shopUrl') ?? '') || null,
    wallpaperUrl: String(formData.get('wallpaperUrl') ?? '') || null,
  })
  if (!result.ok) back(here, result.error, 'bad')

  revalidatePath('/studio', 'layout')
  back(here, 'Saved')
}

export async function deletePieceAction(formData: FormData): Promise<void> {
  const artist = await requireArtist()
  await studioService.deletePiece(artist, String(formData.get('id') ?? ''))
  revalidatePath('/studio', 'layout')
  back('/studio/paintings', 'Removed')
}

export async function publishAction(): Promise<void> {
  const artist = await requireArtist()
  const result = await studioService.publish(artist)
  if (!result.ok) back('/studio', result.error, 'bad')

  revalidatePath('/studio')
  back('/studio', 'Published. You will appear in the hall in a few minutes.')
}

export async function unpublishAction(): Promise<void> {
  const artist = await requireArtist()
  await studioService.unpublish(artist)
  revalidatePath('/studio')
  back('/studio', 'Taken down. Your wall is hidden immediately.')
}

export async function createCodeAction(formData: FormData): Promise<{ error?: string }> {
  const artist = await requireArtist()
  const result = await studioService.createCode(artist, String(formData.get('placement') ?? ''))
  if (!result.ok) return { error: result.error }

  revalidatePath('/studio', 'layout')
  return {}
}

export async function deleteCodeAction(formData: FormData): Promise<void> {
  const artist = await requireArtist()
  await studioService.deleteCode(artist, String(formData.get('token') ?? ''))
  revalidatePath('/studio', 'layout')
}

export async function deleteGuestNoteAction(formData: FormData): Promise<void> {
  await requireHallOwner()
  await studioService.hideGuestNote(String(formData.get('id') ?? ''))
  revalidatePath('/studio/guestboard')
  back('/studio/guestboard', 'Note deleted')
}

export async function setBugReportResolvedAction(formData: FormData): Promise<void> {
  await requireHallOwner()
  const resolved = formData.get('resolved') === 'true'
  await studioService.setBugReportResolved(String(formData.get('id') ?? ''), resolved)
  revalidatePath('/studio/bugs')
  back('/studio/bugs', resolved ? 'Marked fixed' : 'Reopened')
}

export async function setMemberVerifiedAction(formData: FormData): Promise<void> {
  await requireHallOwner()
  const id = String(formData.get('id') ?? '')
  const on = formData.get('verified') === 'true'
  if (!(await setMemberVerified(id, on))) back('/studio/metrics/people', 'That member no longer exists', 'bad')
  revalidatePath('/studio/metrics/people')
  back(`/studio/metrics/people/${id}`, on ? 'Verified. The badge shows the next time they enter a room.' : 'Badge removed. It goes the next time they enter a room.')
}

export async function giveStampsAction(formData: FormData): Promise<void> {
  await requireHallOwner()
  const page = '/studio/metrics/people'
  const amount = Number(formData.get('amount'))
  if (!Number.isInteger(amount) || amount < 1 || amount > MAX_GIFT) back(page, `Choose a whole number of stamps from 1 to ${MAX_GIFT.toLocaleString('en-US')}`, 'bad')
  const given = await giveStamps(formData.getAll('id').map(String), amount, String(formData.get('key') ?? ''))
  if (given === 0) back(page, 'No stamps were given: nobody was chosen, or this gift was already sent', 'bad')
  revalidatePath(page)
  back(page, `Gave ${amount.toLocaleString('en-US')} ${amount === 1 ? 'stamp' : 'stamps'} to ${given.toLocaleString('en-US')} ${given === 1 ? 'member' : 'members'}. They see them the next time they open the museum.`)
}

function returnTo(formData: FormData, fallback: string): string {
  const path = String(formData.get('back') ?? '')
  return path.startsWith('/studio/') ? path : fallback
}

/** `target` is `none`, `<location>|end` for a row, or `<location>|<spot>` for a frame. */
export async function placePaintingAction(formData: FormData): Promise<void> {
  await requireHallOwner()
  const target = String(formData.get('target') ?? '')
  const path = returnTo(formData, '/studio/paintings')
  const result = await studioService.placePainting(String(formData.get('id') ?? ''), target)
  if (!result.ok) back(path, result.error, 'bad')

  revalidatePath('/studio', 'layout')
  back(
    path,
    target === 'none'
      ? 'Taken down in the draft. Publish its location to make it live.'
      : `Placed in ${result.label ?? 'the draft'} as a draft. Publish it to make it live.`,
  )
}

export async function nudgeInRowAction(formData: FormData): Promise<void> {
  await requireHallOwner()
  const location = String(formData.get('location') ?? '')
  const result = await studioService.nudgeInRow(
    location,
    String(formData.get('id') ?? ''),
    formData.get('by') === 'up' ? 'up' : 'down',
  )
  if (!result.ok) back('/studio/hang', result.error, 'bad')

  revalidatePath('/studio', 'layout')
  redirect(`/studio/hang?room=${location}`)
}

export async function publishLocationAction(formData: FormData): Promise<void> {
  await requireHallOwner()
  const location = String(formData.get('location') ?? '')
  const result = await studioService.publishLocation(location)
  if (!result.ok) back('/studio/hang', result.error, 'bad')

  revalidatePath('/studio', 'layout')
  revalidatePath('/museum', 'layout')
  back(`/studio/hang?room=${location}`, `${result.label} is live`)
}

export async function discardLocationAction(formData: FormData): Promise<void> {
  await requireHallOwner()
  const location = String(formData.get('location') ?? '')
  const result = await studioService.discardLocation(location)
  if (!result.ok) back('/studio/hang', result.error, 'bad')

  revalidatePath('/studio', 'layout')
  back(`/studio/hang?room=${location}`, 'Back to what is live')
}

// Doors: the editor changes its own copy with the rules in rooms/doors.ts and saves the whole set
// as a draft; the server checks it again before keeping it.
export async function saveDoorsAction(
  doors: MuseumDoor[],
  draftRevision: string,
): Promise<{ ok: true; draftRevision: string } | { ok: false; error: string; stale: boolean }> {
  await requireHallOwner()
  const result = await studioService.saveDoors(doors, { doorFormat: 2, draftRevision })
  // A refused save must not hand the page a newer draft: its next save would overwrite that one unseen.
  if (!result.ok) return { ok: false, error: result.error, stale: result.status === 409 }
  revalidatePath('/studio/doors')
  revalidatePath('/studio')
  return { ok: true, draftRevision: result.draftRevision }
}

export async function publishDoorsAction(): Promise<void> {
  await requireHallOwner()
  await studioService.publishDoors()
  revalidatePath('/museum', 'layout')
  back('/studio/doors', 'The doors are live')
}

export async function discardDoorsAction(): Promise<void> {
  await requireHallOwner()
  await studioService.discardDoors()
  revalidatePath('/studio/doors')
  back('/studio/doors', 'Back to the doors that are live')
}

/** Puts every waiting change live: each location's paintings and the doors. */
export async function publishAllAction(): Promise<void> {
  await requireHallOwner()
  const result = await studioService.publishAll()
  if (!result.ok) back('/studio', result.error, 'bad')

  revalidatePath('/museum', 'layout')
  revalidatePath('/studio', 'layout')
  back('/studio', 'Everything is live')
}
