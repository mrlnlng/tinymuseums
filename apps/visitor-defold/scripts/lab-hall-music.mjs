// Does a room's music sound on a first load (the hall, or any room's address)? Measures what the page really sends to the speakers.
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-hall-music.mjs [url]   (X= Y= the press)
//   MODE=click|key|touch|walk|none, or an input browsers refuse as a press, then a real one: esc|wheel|hold (a finger down 3 s)
//   LOAD=ms from the page's first byte to the press (small: a press while it still loads)
import { chromium } from 'playwright'
const url = process.argv[2] ?? 'http://localhost:3000/'
const mode = process.env.MODE ?? 'click'
const b = await chromium.launch({ channel: 'chromium', ignoreDefaultArgs: ['--mute-audio'], args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', `--autoplay-policy=${process.env.ALLOWED ? 'no-user-gesture-required' : 'document-user-activation-required'}`] })
const ctx = await b.newContext(mode === 'touch' || mode === 'hold' ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { viewport: { width: 1366, height: 768 } })
await ctx.addInitScript(() => {
  const list = (window.__ctxs = [])
  const connect = AudioNode.prototype.connect
  AudioNode.prototype.connect = function (to, ...r) {
    if (to === this.context.destination && !this.__tap) {
      const e = list.find((x) => x.c === this.context) ?? (list.push({ c: this.context, a: Object.assign(this.context.createAnalyser(), { fftSize: 8192, __tap: true }) }), list.at(-1))
      connect.call(this, e.a)
    }
    return connect.call(this, to, ...r)
  }
  window.__track = () => { const m = window.__tmMusic?.el; return m && !m.paused && m.volume > 0 ? m.currentTime : 0 }
  window.__level = () => list.map(({ c, a }) => { const d = new Float32Array(a.fftSize); a.getFloatTimeDomainData(d); return c.state + ':' + Math.sqrt(d.reduce((s, v) => s + v * v, 0) / d.length).toFixed(5) }).join(' ') || 'no context'
})
const p = await ctx.newPage(), t0 = Date.now(), at = () => ((Date.now() - t0) / 1000).toFixed(1)
p.on('console', (m) => { const t = m.text().trim(); if (/^TM_AUDIO|^TM_ROOM enter|AudioContext|SOUND/i.test(t)) console.log(at(), t.slice(0, 160)) })
const levels = async (n, why) => { const l = []; for (let i = 0; i < n; i++) { l.push(await p.evaluate(() => window.__level())); await p.waitForTimeout(500) } console.log(at(), why, l.join(' | ')) }
await p.goto(url, { waitUntil: 'commit' })
await p.waitForTimeout(Number(process.env.LOAD ?? 9000))
if (Number(process.env.LOAD ?? 9000) >= 9000) await levels(2, 'before')
const w = p.viewportSize()
const x = process.env.X ? +process.env.X : w.width / 2 - 23, y = process.env.Y ? +process.env.Y : 415
if (mode === 'walk') { await p.keyboard.down('ArrowRight'); await p.waitForTimeout(400); await p.keyboard.up('ArrowRight') } else if (mode === 'none') await p.waitForTimeout(10)
else if (mode === 'esc') { await p.keyboard.press('Escape'); await p.waitForTimeout(1500); await p.keyboard.press('h') }
else if (mode === 'wheel') { await p.mouse.move(x, y); await p.mouse.wheel(0, 60); await p.waitForTimeout(1500); await p.keyboard.press('h') }
else if (mode === 'hold') {
  const cdp = await ctx.newCDPSession(p)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] }); await p.waitForTimeout(3000)
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
}
else if (mode === 'key') { await p.keyboard.press('h') } else if (mode === 'touch') await p.touchscreen.tap(x, y); else await p.mouse.click(x, y, { delay: 80 })
await levels(16, 'after start')
await p.screenshot({ path: process.env.SHOT ?? 'out/hall-music.png' })
const heard = await p.evaluate(() => window.__level()), from = await p.evaluate(() => window.__track())
await p.waitForTimeout(500)
const page = await p.evaluate(() => window.__track())
console.log(/running:0\.0*[1-9]/.test(heard) || page > from ? 'HEARD' : 'SILENT', mode, heard, `page track ${page.toFixed(1)}s`)
await b.close()
