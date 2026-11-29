// The web's own room controls (DecorDrawer, LetterMailbox and the Decorate button's markup) mounted by
// esbuild on the dev server's /museum page, so its stylesheets and fonts apply. Read-only against the dev
// server: the wallet hook is a stub (window.__wallet) and the letters live in the browser's localStorage.
// window.__mount('idle', { ownerName }) or ('decorate', { placements, width }) shows them in #tm-ref.
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const repo = join(app, '../..')
const web = join(repo, 'apps/web/src')
export const ORIGIN = process.env.WEB ?? 'http://localhost:3000'

const entry = `
import { createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import DecorDrawer from '@/features/rooms/decorate/DecorDrawer'
import LetterMailbox from '@/features/letters/components/LetterMailbox'
import { ROOM_SIZES, nextRoomSize } from '@tiny/core/rooms'
import { cozyFinishImageUrl, cozyPropImageUrl } from '@/features/rooms/themes/cozy'
window.__finishImage = cozyFinishImageUrl
window.__propImage = cozyPropImageUrl
window.__mount = (what, props) => {
  const root = document.getElementById('tm-ref')
  root.innerHTML = ''
  const host = document.createElement('div')
  root.append(host)
  if (what === 'idle') {
    root.insertAdjacentHTML('beforeend', '<div class="room-actions"><button type="button" class="button decor-enter"><span aria-hidden="true">✦</span> Decorate</button></div>')
    createRoot(host).render(h(LetterMailbox, { ownerName: props.ownerName }))
  } else {
    const size = ROOM_SIZES.find((s) => s.width === props.width) ?? ROOM_SIZES[ROOM_SIZES.length - 1]
    createRoot(host).render(h(DecorDrawer, {
      slug: 'r-closet', placements: props.placements, saveState: 'saved', saveLabel: 'Saved', maxPlacements: 40,
      notice: null, saving: false, canUndo: false, dropActive: false, dropHover: false, newRefs: new Set(),
      onCardPointerDown() {}, onCardKey() {}, onFocusPlaced() {}, onUndo() {}, onDone() {}, onBought() {},
      onFinish() {}, onPreviewFinish() {}, roomSize: size, nextSize: nextRoomSize(size),
      dirt: props.placements.filter((p) => p.kind === 'mess').length,
    }))
  }
}`

const economyStub = `
export const useWallet = () => window.__wallet
export const buy = async () => 'ok'
export const STAMP_URL = ''
export const stampLabel = (n) => n + ' stamps'
`

const bundle = await build({
  stdin: { contents: entry, resolveDir: web, loader: 'ts' },
  bundle: true, write: false, format: 'iife', platform: 'browser', jsx: 'automatic',
  alias: { '@': web },
  nodePaths: [join(repo, 'node_modules')],
  define: { 'process.env.NODE_ENV': '"production"', 'process.env': '{}' },
  plugins: [{
    name: 'stub-wallet',
    setup(b) {
      b.onResolve({ filter: /^@\/features\/economy$/ }, () => ({ path: 'economy-stub', namespace: 'stub' }))
      b.onLoad({ filter: /.*/, namespace: 'stub' }, () => ({ contents: economyStub, loader: 'js' }))
    },
  }],
})

export async function openRoomPage(browser, wallet, background = '#3a2418') {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 })
  await page.goto(`${ORIGIN}/museum`)
  await page.waitForTimeout(4000)
  await page.evaluate((background) => {
    const style = document.createElement('style')
    style.textContent = 'body > *:not(#tm-ref) { display: none !important } #tm-ref { position: fixed; inset: 0; z-index: 9999 }'
    document.head.append(style)
    const root = document.createElement('div')
    root.id = 'tm-ref'
    document.body.append(root)
    root.style.background = background
    localStorage.clear()
  }, background)
  await page.evaluate((w) => { window.__wallet = w }, wallet)
  await page.addScriptTag({ content: bundle.outputFiles[0].text })
  return page
}
