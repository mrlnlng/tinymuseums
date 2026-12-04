import * as core from '@tiny/core'
import { checkPasswordRateLimit } from '@/shared/lib/member-route'
import { isHttpUrl } from '@/shared/lib/validate'
import { createStudioService } from './service'

/** The production service used by the Studio server actions and the REST routes. */
export const studioService = createStudioService({
  core,
  isHttpUrl,
  checkPasswordRateLimit: async (email) => (await checkPasswordRateLimit(email)) !== null,
  hallOwnerEmail: core.env.hallOwnerEmail,
})
