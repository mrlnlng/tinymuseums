// Does the hall's music sound on a first load? Measures what the page really sends to the speakers.
//   bash /home/shan/tiny-museum/.omc/gate/gate.sh node scripts/lab-hall-music.mjs [url]   (MODE=click|key|touch|walk|none; X= Y= the press)
import { chromium } from 'playwright'
const url = process.argv[2] ?? 'http://localhost:3000/'
const mode = process.env.MODE ?? 'click'
const b = await chromium.launch({ channel: 'chromium', ignoreDefaultArgs: ['--mute-audio'], args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', `--autoplay-policy=${process.env.ALLOWED ? 'no-user-gesture-required' : 'document-user-activation-required'}`] })
const ctx = await b.newContext(mode === 'touch' ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { viewport: { width: 1366, height: 768 } })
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
  window.__level = () => list.map(({ c, a }) => { const d = new Float32Array(a.fftSize); a.getFloatTimeDomainData(d); return c.state + ':' + Math.sqrt(d.reduce((s, v) => s + v * v, 0) / d.length).toFixed(5) }).join(' ') || 'no context'
})
const p = await ctx.newPage(), t0 = Date.now(), at = () => ((Date.now() - t0) / 1000).toFixed(1)
p.on('console', (m) => { const t = m.text().trim(); if (/^TM_AUDIO|^TM_ROOM enter|AudioContext|SOUND/i.test(t)) console.log(at(), t.slice(0, 160)) })
const levels = async (n, why) => { const l = []; for (let i = 0; i < n; i++) { l.push(await p.evaluate(() => window.__level())); await p.waitForTimeout(500) } console.log(at(), why, l.join(' | ')) }
await p.goto(url)
await p.waitForTimeout(Number(process.env.LOAD ?? 9000))
await levels(2, 'before')
const w = p.viewportSize()
const x = process.env.X ? +process.env.X : w.width / 2 - 23, y = process.env.Y ? +process.env.Y : 415
if (mode === 'walk') { await p.keyboard.down('ArrowRight'); await p.waitForTimeout(400); await p.keyboard.up('ArrowRight') } else if (mode === 'none') await p.waitForTimeout(10)
else if (mode === 'key') { await p.keyboard.press('Tab'); await p.keyboard.press('Enter') } else if (mode === 'touch') await p.touchscreen.tap(x, y); else await p.mouse.click(x, y, { delay: 80 })
await levels(16, 'after start')
await p.screenshot({ path: process.env.SHOT ?? 'out/hall-music.png' })
const heard = await p.evaluate(() => window.__level())
console.log(/running:0\.0*[1-9]/.test(heard) ? 'HEARD' : 'SILENT', mode, heard)
await b.close()
