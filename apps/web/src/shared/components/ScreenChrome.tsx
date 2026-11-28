'use client'

import { usePathname, useRouter } from 'next/navigation'
import { useEffect, useRef, useState, useTransition } from 'react'
import { createPortal } from 'react-dom'
import SettingsMenu from './SettingsMenu'
import AssetImage from '@/shared/components/AssetImage'
import ChatButton from '@/features/presence/components/ChatButton'
import { useInOwnRoom } from '@/shared/lib/own-room'
import { useBrowserOutOfTheWay } from '@/shared/lib/fullscreen'
import { PLAY_SIDEWAYS } from '@/shared/lib/screen-scale'

export default function ScreenChrome() {
  const pathname = usePathname()
  const inOwnRoom = useInOwnRoom()
  const router = useRouter()
  const [leaving, setLeaving] = useState(false)
  const [isPending, startTransition] = useTransition()
  const wasPending = useRef(false)
  const { swipe } = useBrowserOutOfTheWay(pathname)

  // One trip at a time: repeat taps while the next page loads are ignored, not queued.
  useEffect(() => {
    if (isPending) wasPending.current = true
    else if (wasPending.current) {
      wasPending.current = false
      setLeaving(false)
    }
  }, [isPending])
  useEffect(() => setLeaving(false), [pathname])

  function go(href: string): void {
    if (leaving || href === pathname) return
    setLeaving(true)
    startTransition(() => router.push(href))
  }

  if (pathname.startsWith('/studio')) return null

  // The house is the visitor's own room, from anywhere in the museum but that room itself; the
  // entrance (the landing page) is a row in the settings.
  const showMyRoom = pathname.startsWith('/museum') && pathname !== '/museum/home' && !inOwnRoom
  // ChatButton hides itself unless the page shares a room, so every museum room can offer it.
  const showChat = pathname === '/' || pathname.startsWith('/museum')

  return (
    <>
      {leaving && pathname === '/museum' ? (
        // Leaving the hall, its stage curtain closes; the next room's loading curtain then opens.
        <div className="screen-leaving is-curtain" aria-hidden="true">
          <div className="hall-skeleton-drape is-left" />
          <div className="hall-skeleton-drape is-right" />
        </div>
      ) : leaving ? (
        <div className="screen-leaving" aria-hidden="true" />
      ) : null}
      <div className="screen-chrome">
        {showMyRoom ? (
          <button
            type="button"
            className="chrome-button"
            onClick={() => go('/museum/home')}
            disabled={leaving}
            aria-label="My room"
            title="My room"
          >
            <AssetImage name="icon-home" />
          </button>
        ) : null}
        <SettingsMenu onEntrance={pathname === '/' ? null : () => go('/')} />
      </div>
      {showChat ? (
        <div className="chat-dock">
          <ChatButton />
        </div>
      ) : null}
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
