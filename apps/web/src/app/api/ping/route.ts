export const dynamic = 'force-dynamic'

/** The game's connection check (apps/visitor-defold/main/gui/connection.gui_script): an answer, and nothing else. */
export function GET(): Response {
  return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } })
}
