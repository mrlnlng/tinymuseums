import UnsubscribeAction from './action'

export const dynamic = 'force-dynamic'

export default async function Unsubscribe({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>
}) {
  const { token } = await searchParams

  return (
    <main className="page">
      <h1 className="script page-title">Museum news</h1>
      {token ? (
        <>
          <p>
            One click turns off museum news for this account. Account emails, like password resets,
            still reach you.
          </p>
          <UnsubscribeAction token={token} />
        </>
      ) : (
        <p>This link is missing its token. Open the link from your email again, or change news in account settings.</p>
      )}
    </main>
  )
}
