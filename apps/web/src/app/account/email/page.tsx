import type { Metadata } from 'next'
import { AccountPage } from '../account-page'
import AccountTokenAction from '../token-action'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Confirm your new email — Tiny Museum',
  referrer: 'no-referrer',
}

export default async function ConfirmEmailChange({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>
}) {
  const { token } = await searchParams

  return (
    <AccountPage>
      <AccountTokenAction
        token={token ?? null}
        action="email"
        title="Confirm your new email"
        titleSize="long"
        body="One tap and this becomes the address for your account."
        picture="envelope"
        label="Confirm my email"
        successTitle="You're all set!"
        successBody="Your new email is confirmed. We sent a note to the old address too."
        successCta="Back to the museum"
      />
    </AccountPage>
  )
}
