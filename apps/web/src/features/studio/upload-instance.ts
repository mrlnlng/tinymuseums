import * as core from '@tiny/core'
import { isSameOriginMutation } from '@/shared/lib/mutation-guard'
import { currentArtist, mayUseStudio } from '@/shared/lib/session'
import { isHttpUrl } from '@/shared/lib/validate'
import { createUploadHttp } from './upload-http'
import { createUploadService, type UploadCore } from './upload-service'

// The core's queryOne is typed against pg's QueryResultRow; the service only ever asks for the
// shapes below, so the adapter narrows it once here instead of loosening the service interface.
const uploadCore: UploadCore = {
  presignUpload: core.presignUpload,
  registerUpload: core.registerUpload,
  UploadRejected: core.UploadRejected,
  hit: core.hit,
  queryOne: async <T,>(sql: string, params: unknown[]) => (await core.queryOne(sql, params)) as T | null,
}

/** Production wiring for the two upload routes: the web editor and the game Studio share it. */
export const uploadService = createUploadService({ core: uploadCore, isHttpUrl })

export const uploadHttp = createUploadHttp({
  service: uploadService,
  currentArtist,
  mayUseStudio,
  isSameOriginMutation,
})
