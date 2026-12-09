export const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const

/** Newest first so a recent year is a short scroll away. */
export function birthYears(now = new Date()): number[] {
  const year = now.getFullYear()
  return Array.from({ length: 101 }, (_, index) => year - index)
}

/**
 * Birth month and year only, so someone whose 13th birthday is this month might not have had it yet.
 * They wait until next month; anything else would guess.
 */
export function isAtLeast13(month: number, year: number, now = new Date()): boolean {
  const years = now.getFullYear() - year
  if (years > 13) return true
  if (years < 13) return false
  return now.getMonth() + 1 > month
}
