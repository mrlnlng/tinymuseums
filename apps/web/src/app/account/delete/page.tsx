import Link from 'next/link'

export const metadata = {
  title: 'Delete your account — Tiny Museum',
  description: 'How to delete your Tiny Museum account, in the game or by email.',
}

export default function DeleteAccount() {
  return (
    <main className="page">
      <h1 className="script page-title">Delete your account</h1>
      <p>
        You can delete your Tiny Museum account at any time. Deletion removes your profile, save
        slots, coins, items, catches, photos and personal room. Your artist-follow emails are
        removed too. We send one last email to confirm it happened, then the address is gone.
      </p>

      <h2>In the game</h2>
      <p>
        Open the settings panel, choose <strong>Account</strong>, then <strong>Delete account</strong>.
        Enter your password to confirm. This works in the web game and the installed app.
      </p>

      <h2>On this website</h2>
      <p>
        <Link href="/">Sign in</Link>, open your account settings and choose <strong>Delete account</strong>.
        You will need your password.
      </p>

      <h2>By email</h2>
      <p>
        If you cannot sign in, write to{' '}
        <a href="mailto:hello@tinymuseums.com">hello@tinymuseums.com</a> from the address on the
        account. We will confirm you own it and delete the account within 30 days.
      </p>

      <p>
        Guestbook notes keep only the name that was typed, and bug reports keep only the contact text
        you chose to give. Resolved bug reports are removed after 12 months. Database backups age out
        with our hosting provider's retention window.
      </p>
    </main>
  )
}
