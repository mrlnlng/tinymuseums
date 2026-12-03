// The web's MirrorView mounted by esbuild on the dev server's /museum page (as tools/room-web.mjs does),
// screenshotted at 390x844 DPR 3 as the reference for the game's mirror. Read-only against the dev server.
// Usage (from apps/visitor-defold, web dev server up): node tools/atelier-web-ref.mjs [out-dir]
import { mkdirSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'
import { chromium } from 'playwright'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const repo = join(app, '../..')
const web = join(repo, 'apps/web/src')
const ORIGIN = process.env.WEB ?? 'http://localhost:3000'
const out = process.argv[2] ?? join(app, 'out/atelier-web')
mkdirSync(out, { recursive: true })

const entry = `
import { createElement as h } from 'react'
import { createRoot } from 'react-dom/client'
import MirrorView from '@/features/hall/components/MirrorView'
window.__mount = (props) => {
  const root = document.getElementById('tm-ref')
  createRoot(root).render(h(MirrorView, { ...props, kept: () => false, onBecome() {}, onClose() {} }))
}`
const bundle = await build({
  stdin: { contents: entry, resolveDir: web, loader: 'ts' },
  bundle: true, write: false, format: 'iife', platform: 'browser', jsx: 'automatic',
  alias: { '@': web }, nodePaths: [join(repo, 'node_modules')],
  define: { 'process.env.NODE_ENV': '"production"', 'process.env': '{}' },
})

const browser = await chromium.launch({ args: (process.env.TM_GPU ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']) })
const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3 })
await page.goto(`${ORIGIN}/museum`)
await page.waitForTimeout(4000)
await page.evaluate(() => {
  const style = document.createElement('style')
  style.textContent = 'body > *:not(#tm-ref) { visibility: hidden !important } #tm-ref { position: fixed; inset: 0; z-index: 9999 }'
  document.head.append(style)
  const root = document.createElement('div')
  root.id = 'tm-ref'
  document.body.append(root)
  sessionStorage.setItem('tm:atelier:mirror-hint', '1')
})
await page.addScriptTag({ content: bundle.outputFiles[0].text })
// The game's lab: the guest dressed in kiki, one along from the bunny (the cat in the glass).
await page.evaluate(() => window.__mount({ kind: 'bunny', costume: 'kiki', top: null, bow: null }))
await page.waitForTimeout(3000)
await page.click('.mirror-view-turn:not(.is-back)')
await page.waitForTimeout(1500)
await page.screenshot({ path: join(out, 'web-mirror.png') })
await browser.close()
console.log(`ok: ${join(out, 'web-mirror.png')}`)
