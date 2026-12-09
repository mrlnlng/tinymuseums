/** "December 2026" for a valid ISO date, or null when the web has no date to show. */
export function memberSinceLabel(iso: string): string | null {
  if (iso === '') return null
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return null
  return new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(date)
}
