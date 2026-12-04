import * as core from '@tiny/core'
import { currentArtist, mayUseStudio } from '@/shared/lib/session'
import { createHangService } from './hang-service'
import { createHangHttp } from './hang-http'

/** Production wiring for the Hang board: the web page and the REST route share it. */
export const hangService = createHangService({ core })

export const hangHttp = createHangHttp({
  service: hangService,
  currentArtist,
  mayUseStudio,
})
