import AccountTokenAction from '../token-action'

export const dynamic = 'force-dynamic'

export default async function ResetPassword({
  searchParams,
}: {
  searchParams: Promise<{ token?: string }>
}) {
  const { token } = await searchParams

  return (
    <main className="page">
      <h1 className="script page-title">Choose a new password</h1>
      {token ? (
        <>
          <p>Pick something you have not used here before. At least 8 characters.</p>
          <AccountTokenAction
            token={token}
            action="reset"
            label="Save my new password"
            success="Your password is changed, and you are signed in on this device."
          />
        </>
      ) : (
        <p>This link is missing its token. Open the link from your email again, or ask for a new one.</p>
      )}
    </main>
  )
}
