import { currentArtist, mayUseStudio } from '@/shared/lib/session'
import { createVisitsHttp } from './visits-http'
import { visitsService } from './visits-service'

/** Production wiring for the two report routes. */
export const visitsHttp = createVisitsHttp({ service: visitsService, currentArtist, mayUseStudio })
