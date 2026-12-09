import type { Metadata } from 'next'
import { AccountPage } from '../account-page'
import AccountTokenAction from '../token-action'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Confirm your email — Tiny Museum',
  referrer: 'no-referrer',
}

export default async function VerifyEmail({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>
}) {
  const { token } = await searchParams

  return (
    <AccountPage>
      <AccountTokenAction
        token={token ?? null}
        action="verify"
        title="Confirm your email"
        body="One tap and you're confirmed."
        picture="envelope"
        label="Confirm my email"
        successTitle="You're all set!"
        successBody="Your email is confirmed. Your museum is saved to your account, and you can reset your password if you ever forget it."
        successCta="Back to the museum"
      />
    </AccountPage>
  )
}
