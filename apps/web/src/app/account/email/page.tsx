import AccountTokenAction from '../token-action'

export const dynamic = 'force-dynamic'

export default async function ConfirmEmailChange({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>
}) {
  const { token } = await searchParams

  return (
    <main className="page">
      <h1 className="script page-title">Confirm your new email</h1>
      {token ? (
        <>
          <p>This makes the new address the one we use for your account.</p>
          <AccountTokenAction
            token={token}
            action="email"
            label="Use this email"
            success="Your email is changed. We sent a note to the old address too."
          />
        </>
      ) : (
        <p>This link is missing its token. Open the link from your email again, or ask for a new one.</p>
      )}
    </main>
  )
}
