import { hangHttp } from '@/features/studio/hang-service-instance'

export const dynamic = 'force-dynamic'

/**
 * The Hang board's read model: every room's state (row or fixed spots), the works on the
 * selected wall and the storage tray. `?room=` selects the room, as the page's tab link does.
 */
export async function GET(request: Request) {
  return hangHttp.board(request)
}
