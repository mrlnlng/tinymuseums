import { cookies } from 'next/headers'
import { createStudioHttp } from '@/features/studio/http'
import { studioService } from '@/features/studio/studio-service-instance'
import { clientIp } from '@/shared/lib/client-ip'
import { isSameOriginMutation } from '@/shared/lib/mutation-guard'
import {
  clearSessionCookie,
  currentArtist,
  mayUseStudio,
  setSessionCookie,
  SESSION_COOKIE,
} from '@/shared/lib/session'

/**
 * One wired HTTP shell for every /api/studio route: the same session + owner check the Studio
 * server actions use, the same-origin JSON guard, and the shared Studio service.
 */
export const studioHttp = createStudioHttp({
  service: studioService,
  currentArtist,
  mayUseStudio,
  isSameOriginMutation,
  clientIp,
  setSessionCookie,
  clearSessionCookie,
  sessionToken: async () => (await cookies()).get(SESSION_COOKIE)?.value,
})
