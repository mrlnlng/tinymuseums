import type { Metadata, Viewport } from 'next'
import { Beth_Ellen, Noto_Sans, Sniglet } from 'next/font/google'
import localFont from 'next/font/local'
import { BRAND } from '@tiny/core'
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

const sniglet = Sniglet({
  weight: ['400', '800'],
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-sniglet',
})

const bethEllen = Beth_Ellen({
  weight: '400',
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-beth-ellen',
})

const notoSans = Noto_Sans({
  weight: ['400', '600'],
  subsets: ['latin'],
  display: 'swap',
  preload: false,
  variable: '--font-noto-sans',
})

export const metadata: Metadata = {
  title: BRAND,
  description:
    'A tiny museum you can walk through. Every artist gets a wall; every wall is worth stopping at.',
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
