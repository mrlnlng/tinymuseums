import type { ReactNode } from 'react'
import { assetUrl } from '@/shared/lib/assets'
import ui from '@/features/account/components/AccountSheet.module.css'
import styles from './account-page.module.css'

export type PagePeek = 'bunny' | 'percy'

/** The full-page frame for links opened from an email: hall wallpaper, cream brand bar, card. */
export function AccountPage({ peek, children }: { peek?: PagePeek; children: ReactNode }) {
  const peekCard = peek === 'bunny' ? ui.cardPeekBunny : peek === 'percy' ? ui.cardPeekPercy : ''
  return (
    <div
      className={styles.frame}
      style={{ backgroundImage: `url("${assetUrl('hall/wallpaper')}")` }}
    >
      <header className={styles.header}>
        <span className={styles.brand}>Inspiratiq&apos;s Tiny Museum</span>
      </header>
      <main className={styles.main}>
        <div
          className={`${ui.card} ${styles.card} ${peek ? styles.cardWithPeek : ''} ${peekCard} ${peek ? ui.padPeek : ''}`}
        >
          {peek ? (
            <img
              className={`${ui.peek} ${styles.peek}`}
              src={assetUrl(peek === 'bunny' ? 'account/peek-bunny' : 'account/peek-percy')}
              alt=""
              aria-hidden="true"
            />
          ) : null}
          <div className={styles.scroll}>{children}</div>
        </div>
      </main>
    </div>
  )
}
