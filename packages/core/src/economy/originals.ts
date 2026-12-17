export const ORIGINALS = [
  { id: 'meadow', title: 'Blossom Meadow', price: 260, landscape: true, size: 'Big', file: 'blossom_meadow.jpg' },
  { id: 'pond', title: 'Painting by the Pond', price: 220, landscape: false, size: 'Medium', file: 'painting_by_the_pond.jpg' },
  { id: 'house', title: 'Little House, Big Mountain', price: 180, landscape: false, size: 'Medium', file: 'little_house.jpg' },
  { id: 'sparkler', title: 'Sparkler Night', price: 240, landscape: false, size: 'Medium', file: 'sparkler_night.jpg' },
] as const

export const ORIGINAL_FRAMES = [
  { id: 'wood', label: 'Wooden frame', price: 0, file: 'frame_wooden.png', width: 508, height: 649, insets: [11.0, 8.0, 10.8, 7.6] },
  { id: 'swirl', label: 'Seaside Swirl', price: 40, file: 'frame_seaside_swirl.png', width: 606, height: 788, insets: [13.5, 10.2, 14.2, 10.2] },
  { id: 'gold', label: 'Ornate frame', price: 80, file: 'frame_ornate.png', width: 564, height: 761, insets: [20.2, 16.7, 21.6, 14.8] },
] as const

export const FRAMED_ORIGINALS = ORIGINALS.flatMap((art) => ORIGINAL_FRAMES.map((frame) => {
  const ratio = art.landscape ? frame.height / frame.width : frame.width / frame.height
  const height = art.landscape ? 1.08 : 1.22
  return {
    ref: `original-${art.id}-${frame.id}`,
    title: art.title,
    exclusiveGroup: `original:${art.id}`,
    price: art.price + frame.price,
    width: height * ratio,
    height,
  }
}))

export const ORIGINAL_TITLES = new Map(FRAMED_ORIGINALS.map(({ ref, title }) => [ref, title]))
