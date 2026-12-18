import { env } from '@tiny/core'
import { verifyPass } from '@tiny/core/presence'

/** The room a visit pass (an owner's "Let them in") opens, or null; off when presence is. */
export async function passRoom(token: unknown): Promise<string | null> {
  const secret = env.presenceSecret
  return secret ? verifyPass(token, secret) : null
}
