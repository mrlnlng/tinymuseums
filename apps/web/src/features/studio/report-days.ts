export const REPORT_DAYS = [1, 7, 30] as const

export function reportDays(value: unknown) {
  const raw = typeof value === 'number' ? value : typeof value === 'string' ? Number(value.trim()) : NaN
  return REPORT_DAYS.find((days) => days === raw) ?? 7
}
