export type ArtistStatus = 'draft' | 'live' | 'suspended'
export type AssetStatus = 'pending' | 'ready' | 'failed'
export type Availability = 'not_for_sale' | 'available' | 'sold'

export interface Derivative {
  variant: string
  key: string
  width: number
  height: number
  format: string
  bytes: number
}

export interface HallPieceDto {
  pieceId: string
  artistId: string
  slug: string
  artistName: string
  title: string
  statement: string
  description: string
  canvas: { w: number; h: number }
  image: {
    url: string
    avifUrl?: string
    /** Lossless PNGs by long edge ("640", "1024"), for clients without WebP or AVIF (the Defold player). */
    pngUrls?: Record<string, string>
    thumbhash?: string
    width: number
    height: number
    /** The piece's small artwork JPEG (the image worker's 320 px derivative), drawn inside the slot's own
     * frame while the framed PNG downloads. Absent for a record without one. */
    preview?: { url: string; width: number; height: number }
    /** Every unframed artwork JPEG the image worker stored for the piece, smallest first, read from its
     * derivative records (only those that exist; some pieces have none above 640). The Defold wall draws
     * the smallest that covers the slot at the screen's pixel ratio inside the slot's own frame, instead
     * of the framed PNG tier. Absent for a record without any. */
    variants?: { url: string; width: number; height: number; bytes: number }[]
  }
}

export interface HallSlotDto {
  index: number
  display: HallPieceDto
}

export interface HallSliceDto {
  epochId: number
  /** Equal while nothing shown for the epoch changes (hallRevision). */
  revision: string
  slots: HallSlotDto[]
  nextIndex: number | null
  totalSlots: number
}

/** A slot whose work is no longer on view (taken down, artist not live): its place and size, no art. */
export interface HallWithdrawnSlotDto {
  index: number
  display: null
  withdrawn: true
  /** World units, so the wall keeps its spacing; null when the work was never framed. */
  canvas: { w: number; h: number } | null
}

/** GET /api/hall?stable=1: slot indices are the epoch's own, so a takedown never renumbers a page. */
export interface StableHallSliceDto {
  epochId: number
  revision: string
  slots: (HallSlotDto | HallWithdrawnSlotDto)[]
  nextIndex: number | null
  totalSlots: number
}

/** One unframed JPEG tier the viewer may fetch instead of the wide `imageUrl`. */
export interface PieceImageVariant {
  width: number
  height: number
  bytes: number
  url: string
}

export interface PieceDto {
  id: string
  title: string
  description: string
  medium: string
  year: number | null
  dimensions: string | null
  orderIndex: number
  /** The wide default, unchanged for older clients. */
  imageUrl: string | null
  /** Every unframed JPEG tier, smallest first, beside imageUrl (additive). */
  imageVariants: PieceImageVariant[]
  shopUrl: string | null
  wallpaperUrl: string | null
  frameUrl: string | null
  /** The framed piece as lossless PNGs by long edge ("640", "1024"), when its frame has them. */
  framePngUrls: Record<string, string> | null
  frameWidth: number | null
  frameHeight: number | null
  availability: Availability
  priceCents: number | null
  currency: string | null
}

export interface ArtistPageDto {
  artistId: string
  slug: string
  artistName: string
  statement: string
  pieces: PieceDto[]
}

export type GuestNoteColor = 'pink' | 'green'

export interface GuestNoteDto {
  id: string
  name: string
  message: string
  color: GuestNoteColor
  createdAt: string
}

export interface GuestNotePageDto {
  notes: GuestNoteDto[]
  nextCursor: string | null
}

export interface SketchRoundDto {
  epochId: number
  round: number
  poolSize: number
  answer: {
    pieceId: string
    title: string
    artistName: string
    slug: string
    sketch: { url: string; width: number; height: number }
    image: { url: string; jpgUrl?: string }
    detail: { url: string; jpgUrl?: string }
  }
  choices: { pieceId: string; title: string }[]
}
