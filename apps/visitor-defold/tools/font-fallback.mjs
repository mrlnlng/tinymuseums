// Which font Chromium draws each character of the game's GUI fonts with on the web player (read-only:
// the dev server at :3000). For each Defold .font, the CSS stack the web uses for that role is applied to
// one character at a time and CDP's CSS.getPlatformFontsForNode names the face used. tools/merge-fonts.py
// follows the answer (ui: Inspiratiq, then Sniglet for what Inspiratiq lacks).
// Usage: node apps/visitor-defold/tools/font-fallback.mjs [base-url]
import { readFileSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'

const app = join(dirname(fileURLToPath(import.meta.url)), '..')
const ROLES = {
  'main/gui/ui.font': 'var(--font-ui)', 'main/signs/sign.font': 'var(--font-ui)', 'main/gui/body.font': 'var(--font-body)',
  'main/gui/title.font': 'var(--font-title)', 'main/gui/note.font': 'var(--font-noto-sans)',
}
const browser = await chromium.launch()
const page = await browser.newPage()
await page.goto(`${process.argv[2] ?? 'http://localhost:3000'}/museum`, { waitUntil: 'networkidle' })
const cdp = await page.context().newCDPSession(page)
await cdp.send('DOM.enable')
await cdp.send('CSS.enable')
for (const [font, family] of Object.entries(ROLES)) {
  const list = JSON.parse(readFileSync(join(app, font), 'utf8').match(/\ncharacters: (".*")\n/)[1])
  const byFace = {}
  for (const ch of [...list].filter((c) => c !== ' ')) {
    await page.evaluate(async ({ family, ch }) => {
      let el = document.getElementById('tm-font-probe')
      if (!el) { el = document.createElement('span'); el.id = 'tm-font-probe'; document.body.appendChild(el) }
      el.style.fontFamily = family
      el.textContent = ch
      await document.fonts.ready
    }, { family, ch })
    const { root } = await cdp.send('DOM.getDocument')
    const { nodeId } = await cdp.send('DOM.querySelector', { nodeId: root.nodeId, selector: '#tm-font-probe' })
    const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId })
    const face = fonts.map((f) => f.familyName).join('+')
    byFace[face] = (byFace[face] ?? '') + ch
  }
  console.log(`${font} (${family})`)
  for (const [face, chars] of Object.entries(byFace)) console.log(`  ${face}: ${chars}`)
}
await browser.close()
