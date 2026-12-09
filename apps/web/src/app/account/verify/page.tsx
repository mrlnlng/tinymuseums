import AccountTokenAction from '../token-action'

export const dynamic = 'force-dynamic'

export default async function VerifyEmail({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>
}) {
  const { token } = await searchParams

  return (
    <main className="page">
      <h1 className="script page-title">Confirm your email</h1>
      {token ? (
        <>
          <p>One click and your email is confirmed, so password resets can reach you.</p>
          <AccountTokenAction
            token={token}
            action="verify"
            label="Confirm my email"
            success="Your email is confirmed. Welcome in."
          />
        </>
      ) : (
        <p>This link is missing its token. Open the link from your email again, or ask for a new one.</p>
      )}
    </main>
  )
}
