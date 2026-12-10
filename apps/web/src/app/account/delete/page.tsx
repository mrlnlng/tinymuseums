import type { Metadata } from 'next'
import { AccountPage } from '../account-page'
import styles from '@/features/account/components/AccountSheet.module.css'

export const metadata: Metadata = {
  title: 'Delete your account — Tiny Museum',
  description: 'How to delete your Tiny Museum account, in the game or by email.',
}

export default function DeleteAccount() {
  return (
    <AccountPage peek="bunny">
      <h1 className={styles.title}>Delete your account</h1>
      <p className={`${styles.body} ${styles.center}`}>
        You can delete your Tiny Museum account at any time. We remove your profile, save slots,
        stamps, items, catches, photos and personal room. We send one last email to confirm it
        happened, then the address is gone.
      </p>

      <div className={styles.infoBox}>
        <span className={styles.rowTitle}>In the game</span>
        <span className={styles.rowDesc}>
          Open the settings panel, choose Account, then Delete account. Enter the 6-digit code we
          email you to confirm. This works in the web game and the installed app.
        </span>
      </div>

      <div className={styles.infoBox}>
        <span className={styles.rowTitle}>On this website</span>
        <span className={styles.rowDesc}>
          <a href="/">Sign in</a> with a 6-digit email code, open Your account, choose Your data, then
          Delete my account. We will email a delete code to confirm.
        </span>
      </div>

      <div className={styles.infoBox}>
        <span className={styles.rowTitle}>By email</span>
        <span className={styles.rowDesc}>
          If you cannot sign in, write to{' '}
          <a href="mailto:hello@tinymuseums.com">hello@tinymuseums.com</a> from the address on the
          account. We will confirm you own it and delete the account within 30 days.
        </span>
      </div>

      <p className={`${styles.small} ${styles.center}`}>
        Guestbook notes keep only the name that was typed, and bug reports keep only the contact
        text you chose to give. Resolved bug reports are removed after 12 months. Database backups
        age out with our hosting provider&apos;s retention window.
      </p>

      <a className={styles.button} href="/">
        Go to the museum
      </a>
    </AccountPage>
  )
}
