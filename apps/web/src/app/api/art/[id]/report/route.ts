import { createHmac, randomUUID } from 'node:crypto'
import { env, hit, reportArt } from '@tiny/core'
import { cookies } from 'next/headers'
import { clientIp } from '@/shared/lib/client-ip'
import { currentMember } from '@/shared/lib/member-session'
import { checkMemberMutation, json, limited } from '@/shared/lib/member-route'
import { isNativeGuest } from '@/shared/lib/mutation-guard'
import { currentArtist, mayUseStudio } from '@/shared/lib/session'

const DEVICE_COOKIE = 'tm_art_report_device'
const PER_DAY = { limit: 10, windowSeconds: 24 * 60 * 60 }
const idPattern = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const fingerprint = (value: string) => createHmac('sha256', env.sessionSecret).update(value).digest('base64url')

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const member = await currentMember()
  const denied = checkMemberMutation(request, true, member?.native ?? isNativeGuest(request))
  if (denied) return denied
  const { id } = await context.params
  if (!idPattern.test(id)) return json({ error: 'not_found' }, 404)

  const artist = await currentArtist()
  const byOwner = mayUseStudio(artist)
  const jar = await cookies()
  const saved = jar.get(DEVICE_COOKIE)?.value
  const device = saved && idPattern.test(saved) ? saved : randomUUID()
  if (saved !== device) jar.set(DEVICE_COOKIE, device, {
    httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/', maxAge: 365 * 24 * 60 * 60,
  })

  const ipKey = fingerprint(`art-ip:${clientIp(request.headers) ?? 'unknown'}`)
  const deviceKey = fingerprint(`art-device:${device}`)
  if (!byOwner) {
    const ipRate = await hit(`art-report:ip:${ipKey}`, PER_DAY)
    if (!ipRate.allowed) return limited(ipRate)
    if (member) {
      const memberRate = await hit(`art-report:member:${member.member.id}`, PER_DAY)
      if (!memberRate.allowed) return limited(memberRate)
    }
  }

  const reporterKey = byOwner ? `owner:${artist.id}`
    : member ? `member:${member.member.id}` : `guest:${deviceKey}`
  const result = await reportArt({
    paintingId: id.toLowerCase(), reporterKey, deviceKey, ipKey, byOwner,
    fromVisitor: true, memberId: member?.member.id,
  })
  if (result.status === 'not_found') return json({ error: 'not_found' }, 404)
  if (result.status === 'rate_limited') return limited({ retryAfterSeconds: PER_DAY.windowSeconds })
  return json({ ok: true })
}
