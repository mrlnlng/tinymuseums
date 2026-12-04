import * as core from '@tiny/core'
import { currentArtist, mayUseStudio } from '@/shared/lib/session'
import { isSameOriginMutation } from '@/shared/lib/mutation-guard'
import { createDoorsService } from './doors-service'
import { createDoorsHttp } from './doors-http'

/** Production wiring for the Doors editor: the web page and the REST routes share it. */
export const doorsService = createDoorsService({ core })

export const doorsHttp = createDoorsHttp({
  service: doorsService,
  currentArtist,
  mayUseStudio,
  isSameOriginMutation,
})
