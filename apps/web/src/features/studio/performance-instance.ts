import { currentArtist, mayUseStudio } from '@/shared/lib/session'
import { createPerformanceHttp } from './performance-http'
import { performanceService } from './performance-service'

/** Production wiring for the performance report route. */
export const performanceHttp = createPerformanceHttp({
  service: performanceService,
  currentArtist,
  mayUseStudio,
})
