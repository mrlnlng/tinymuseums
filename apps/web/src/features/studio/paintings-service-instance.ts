import * as core from '@tiny/core'
import { currentArtist, mayUseStudio } from '@/shared/lib/session'
import { createPaintingsService } from './paintings-service'
import { createPaintingsHttp } from './paintings-http'

/** Production wiring for the painting library: the web page and the REST routes share it. */
export const paintingsService = createPaintingsService({ core })

export const paintingsHttp = createPaintingsHttp({
  service: paintingsService,
  currentArtist,
  mayUseStudio,
})
