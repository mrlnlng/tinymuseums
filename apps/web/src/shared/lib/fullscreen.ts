'use client'

import { useEffect, useRef, useState } from 'react'
import { PLAY_SIDEWAYS } from './screen-scale'

/** How far the page is scrolled to fold Safari's bar; enough to count as scrolled, too little to see. */
const FOLD_SCROLL = 4

/**
 * Getting the browser out of the way on a phone, without installing anything.
 *
 * - Where a page may go full screen (Android, iPad), the first tap anywhere does, and holds the
 *   screen upright (see PLAY_SIDEWAYS). When phones play sideways, it is held sideways only inside
 *   the museum, and the entrance stays free to turn. A visitor who leaves full screen is not pulled
 *   back into it.
 * - An iPhone never lets a page go full screen (it may still claim it can, then refuse), but
 *   Safari folds its top bar away when the page is scrolled by a finger. The game never
 *   scrolls, so the page is made a touch taller than the screen (`fold-bar` on <html>) and a
 *   swipe strip lets the visitor fold the bar. Returns whether that strip should show.
 *
 * `pathname` keeps the bar folded across page changes, which scroll the page back to the top.
 */
export function useBrowserOutOfTheWay(pathname: string): { swipe: boolean } {
  const [swipe, setSwipe] = useState(false)
  const foldOn = useRef(false)
  const folded = useRef(false)
  const inMuseum = useRef(false)
  inMuseum.current = pathname.startsWith('/museum')

  useEffect(() => {
    const root = document.documentElement
    if (!window.matchMedia('(pointer: coarse)').matches) return
    const iphone = /iPhone|iPod/.test(navigator.userAgent)
    const canFullscreen = !iphone && typeof root.requestFullscreen === 'function' && document.fullscreenEnabled

    let disposed = false
    const onScroll = () => {
      if (window.scrollY <= 0) return
      folded.current = true
      setSwipe(false)
    }
    const fold = () => {
      if (foldOn.current || disposed) return
      foldOn.current = true
      root.classList.add('fold-bar')
      setSwipe(window.scrollY <= 0)
      window.addEventListener('scroll', onScroll, { passive: true })
    }

    let asked = false
    // A pointerup is a user activation, which full screen needs.
    const ask = () => {
      if (asked || document.fullscreenElement) return
      asked = true
      root.requestFullscreen({ navigationUI: 'hide' }).then(() => {
        if (!PLAY_SIDEWAYS) lockOrientation('portrait')
        else if (inMuseum.current) lockOrientation('landscape')
      }).catch(fold)
    }
    if (canFullscreen) window.addEventListener('pointerup', ask, true)
    else fold()

    return () => {
      disposed = true
      window.removeEventListener('pointerup', ask, true)
      window.removeEventListener('scroll', onScroll)
      root.classList.remove('fold-bar')
      foldOn.current = false
    }
  }, [])

  // Walking into the museum holds the screen sideways; going back out to the entrance lets it go.
  useEffect(() => {
    if (!PLAY_SIDEWAYS || !document.fullscreenElement) return
    if (pathname.startsWith('/museum')) lockOrientation('landscape')
    else unlockOrientation()
  }, [pathname])

  // A page change scrolls back to the top, which would unfold the bar; keep it folded.
  useEffect(() => {
    if (!foldOn.current || !folded.current) return
    const frame = requestAnimationFrame(() => {
      if (window.scrollY < FOLD_SCROLL) window.scrollTo(0, FOLD_SCROLL)
    })
    return () => cancelAnimationFrame(frame)
  }, [pathname])

  return { swipe }
}

type LockableOrientation = ScreenOrientation & { lock?: (to: string) => Promise<void>; unlock?: () => void }

function lockOrientation(to: string): void {
  ;(screen.orientation as LockableOrientation | undefined)?.lock?.(to).catch(() => {})
}

function unlockOrientation(): void {
  try {
    ;(screen.orientation as LockableOrientation | undefined)?.unlock?.()
  } catch {
    // Nothing was locked.
  }
}
