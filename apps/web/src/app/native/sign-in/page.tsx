import { nativeReturn, nativeSignInMode } from '@tiny/core'
import { currentMember } from '@/shared/lib/member-session'
import { NativeSignIn } from './NativeSignIn'

export const dynamic = 'force-dynamic'

const CHALLENGE = /^[A-Za-z0-9_-]{43}$/
const STATE = /^[A-Za-z0-9_-]{16,128}$/

/**
 * Opened by the installed app in the system browser (plan 4.2): sign in (or up, with `mode=create`) here, then hand the app a
 * one-use code at its own scheme, or at a loopback port for the desktop app (`return`, checked by
 * nativeReturn; anything else is refused).
 */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { challenge, state, return: returnTo, mode } = await searchParams
  const appReturn = nativeReturn(returnTo)
  if (!challenge || !state || !appReturn || !CHALLENGE.test(challenge) || !STATE.test(state)) {
    return <main style={{ padding: 24 }}><p>This sign-in link is not complete. Open it again from the Tiny Museums app.</p></main>
  }
  const session = await currentMember()
  return <NativeSignIn challenge={challenge} state={state} appReturn={appReturn} memberId={session?.member.id ?? null} initialMode={nativeSignInMode(mode)} />
}
