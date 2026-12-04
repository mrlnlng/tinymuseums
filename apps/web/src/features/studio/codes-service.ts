import { env, listQrTokens } from '@tiny/core'

/**
 * The QR-code read side of `/studio/paintings`: the live codes and the public link base. The web
 * page and `GET /api/studio/codes` call this, so the game's table cannot drift from the page's.
 * Create/revoke stay in the Studio service (the POST and DELETE routes call it); this file only
 * turns stored rows into what a view needs.
 */

export interface StudioCodeRow {
  token: string
  placement: string
  scans: number
  /** The public scan-through link, `{baseUrl}/q/{token}`. */
  link: string
}

export interface StudioCodes {
  baseUrl: string
  codes: StudioCodeRow[]
}

interface StoredCode {
  token: string
  placement: string
  scans: number
  revoked: boolean
}

export interface CodesDeps {
  /** Read lazily so importing the service does not require the deployment's PUBLIC_BASE_URL. */
  baseUrl: () => string
  list: (artistId: string) => Promise<StoredCode[]>
}

export function createCodesService(deps: CodesDeps) {
  return {
    async codes(artistId: string): Promise<StudioCodes> {
      const baseUrl = deps.baseUrl()
      const rows = await deps.list(artistId)
      return {
        baseUrl,
        // A revoked code keeps its scans but is no longer offered. The web page has always filtered
        // revoked rows out, and the token remains valid only for the historical count.
        codes: rows
          .filter((row) => !row.revoked)
          .map(({ token, placement, scans }) => ({
            token,
            placement,
            scans,
            link: `${baseUrl}/q/${token}`,
          })),
      }
    },
  }
}

export const codesService = createCodesService({
  baseUrl: () => env.publicBaseUrl,
  list: listQrTokens,
})

/** The Studio page and the codes route share this one read. */
export function codesView(artistId: string): Promise<StudioCodes> {
  return codesService.codes(artistId)
}
