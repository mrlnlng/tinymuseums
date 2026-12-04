'use client'

import { usePathname } from 'next/navigation'
import { createPortal } from 'react-dom'
import SettingsMenu from './SettingsMenu'
import { useBrowserOutOfTheWay } from '@/shared/lib/fullscreen'
import { PLAY_SIDEWAYS } from '@/shared/lib/screen-scale'

export default function ScreenChrome() {
  const pathname = usePathname()
  const { swipe } = useBrowserOutOfTheWay(pathname)

  if (pathname.startsWith('/studio')) return null

  return (
    <>
      <div className="screen-chrome">
        {/* The entrance is the Defold game's page, not a Next page, so it is a full navigation. */}
        <SettingsMenu onEntrance={pathname === '/' ? null : () => window.location.assign('/')} />
      </div>
      {/* With PLAY_SIDEWAYS the museum plays sideways on phones, and an upright phone is asked to
          turn there; otherwise every page plays upright, and a sideways phone is asked to turn back. */}
      {PLAY_SIDEWAYS ? (pathname.startsWith('/museum') ? <div className="screen-turn" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => event.stopPropagation()}>
        <svg className="screen-turn-phone" viewBox="0 0 64 64" aria-hidden="true">
          <rect x="20" y="8" width="24" height="48" rx="5" />
          <circle cx="32" cy="50" r="2.2" />
        </svg>
        <p>Turn sideways to play</p>
      </div> : null) : (
        <div className="screen-turn is-upright" onPointerDown={(event) => event.stopPropagation()} onClick={(event) => event.stopPropagation()}>
          <svg className="screen-turn-phone" viewBox="0 0 64 64" aria-hidden="true">
            <rect x="20" y="8" width="24" height="48" rx="5" />
            <circle cx="32" cy="50" r="2.2" />
          </svg>
          <p>Turn your phone upright to play</p>
        </div>
      )}
      {swipe ? createPortal(
        // On an iPhone a swipe here scrolls the page, which folds Safari's top bar away.
        <div className="screen-fold-swipe" aria-hidden="true">
          <svg viewBox="0 0 48 72">
            <path d="M24 60V14M10 28l14-14 14 14" />
          </svg>
        </div>,
        document.body,
      ) : null}
    </>
  )
}
