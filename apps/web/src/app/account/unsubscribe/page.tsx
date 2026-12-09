import type { Metadata } from 'next'
import { AccountPage } from '../account-page'
import UnsubscribeAction from './action'

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Museum news — Tiny Museum',
  referrer: 'no-referrer',
}

export default async function Unsubscribe({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>
}) {
  const { token } = await searchParams

  return (
    <AccountPage peek="percy">
      <UnsubscribeAction token={token ?? null} />
    </AccountPage>
  )
}
