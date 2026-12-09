import type { Metadata } from 'next'
import { AccountPage } from '../account-page'
import AccountTokenAction from '../token-action'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Make a new password — Tiny Museum',
  referrer: 'no-referrer',
}

export default async function ResetPassword({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>
}) {
  const { token } = await searchParams

  return (
    <AccountPage>
      <AccountTokenAction
        token={token ?? null}
        action="reset"
        title="Make a new password"
        titleSize="long"
        label="Save password"
        successTitle="Password saved"
        successBody="You're signed in on this device. We've sent a note to your email so you know it changed."
        successCta="Go to the museum"
      />
    </AccountPage>
  )
}
