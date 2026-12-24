import { memberContacts } from '@tiny/core'
import { createContactsDownload } from '@/features/studio/metrics-service'
import { currentArtist, mayUseStudio } from '@/shared/lib/session'

export const dynamic = 'force-dynamic'

/** Every member's email as a spreadsheet file, for the hall owner. */
export const GET = createContactsDownload({ currentArtist, mayUseStudio, memberContacts })
