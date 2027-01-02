type PieceFields = {
  title: string
  shopUrl?: string | null
  wallpaperUrl?: string | null
}

export function pieceFields(input: PieceFields, validator: { isHttpUrl: (value: string) => boolean }) {
  const title = input.title.trim()
  if (!title) return { ok: false, status: 400, error: 'Give the work a title' } as const

  const shopUrl = input.shopUrl?.trim() || null
  if (shopUrl && !validator.isHttpUrl(shopUrl)) {
    return { ok: false, status: 400, error: 'The shop link must start with http:// or https://' } as const
  }

  const wallpaperUrl = input.wallpaperUrl?.trim() || null
  if (wallpaperUrl && !validator.isHttpUrl(wallpaperUrl)) {
    return { ok: false, status: 400, error: 'The wallpaper link must start with http:// or https://' } as const
  }

  return { ok: true, title, shopUrl, wallpaperUrl } as const
}
