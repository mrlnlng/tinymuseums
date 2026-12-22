import type { Metadata, Viewport } from 'next'
import localFont from 'next/font/local'
import { BRAND } from '@tiny/core'
import { SITE_DESCRIPTION } from '@/shared/lib/site-meta'
import BugReportHost from '@/features/feedback/components/BugReportHost'
import AccountHost from '@/features/account/components/AccountHost'
import ScreenChrome from '@/shared/components/ScreenChrome'
import SoundProvider from '@/features/sound/components/SoundProvider'
import ServiceWorker from '@/shared/components/ServiceWorker'
import VitalsReporter from '@/shared/components/VitalsReporter'
import VisitTracker from '@/shared/components/VisitTracker'
import { assetCssVariables } from '@/shared/lib/assets'
import { SCREEN_SCALE_SCRIPT } from '@/shared/lib/screen-scale'
import '../styles/globals.css'
import '../styles/pond-room.css'

const inspiratiq = localFont({
  src: '../../public/fonts/Inspiratiq_tiny_museum-Regular.otf',
  weight: '400',
  display: 'swap',
  variable: '--font-inspiratiq',
})

// Google Fonts' latin subsets, kept here so a build never depends on fonts.googleapis.com (licences beside them).
const sniglet = localFont({
  src: [
    { path: '../../public/fonts/Sniglet-Regular-latin.woff2', weight: '400' },
    { path: '../../public/fonts/Sniglet-ExtraBold-latin.woff2', weight: '800' },
  ],
  display: 'swap',
  variable: '--font-sniglet',
})

const bethEllen = localFont({
  src: '../../public/fonts/BethEllen-Regular-latin.woff2',
  weight: '400',
  display: 'swap',
  variable: '--font-beth-ellen',
})

const notoSans = localFont({
  src: '../../public/fonts/NotoSans-latin.woff2', // one variable file covers both weights
  weight: '400 600',
  display: 'swap',
  preload: false,
  variable: '--font-noto-sans',
})

export const metadata: Metadata = {
  title: BRAND,
  description: SITE_DESCRIPTION,
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#fff1d2',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // The scale script sets a class and a variable on <html> before React hydrates.
    <html lang="en" suppressHydrationWarning className={`${inspiratiq.variable} ${sniglet.variable} ${bethEllen.variable} ${notoSans.variable}`}>
      <head>
        <style dangerouslySetInnerHTML={{ __html: assetCssVariables() }} />
        <script dangerouslySetInnerHTML={{ __html: SCREEN_SCALE_SCRIPT }} />
      </head>
      <body>
        <SoundProvider>
          <div className="screen">
            {children}
            <ScreenChrome />
            <BugReportHost />
            <AccountHost />
          </div>
          <VitalsReporter />
          <VisitTracker />
          <ServiceWorker />
        </SoundProvider>
      </body>
    </html>
  )
}
