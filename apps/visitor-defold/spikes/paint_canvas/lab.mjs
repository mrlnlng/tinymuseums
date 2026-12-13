// Usage (through the gate): node lab.mjs <bundle-dir> <out-dir>
import { createServer } from 'node:http'
import { readFile, mkdir } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { execSync } from 'node:child_process'
import { chromium } from 'playwright'
const root = process.argv[2], out = process.argv[3] ?? '/tmp/paint-s0a-out'
await mkdir(out, { recursive: true })
const T = { '.wasm': 'application/wasm', '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' }
const s = createServer(async (q, r) => { let p = normalize(new URL(q.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html'; try { r.writeHead(200, { 'content-type': T[extname(p)] || 'application/octet-stream' }); r.end(await readFile(join(root, p))) } catch { r.writeHead(404); r.end() } })
await new Promise((ok) => s.listen(0, '127.0.0.1', ok))
const gpu = !!process.env.TM_GPU
const b = await chromium.launch({ args: gpu ? ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--enable-gpu', '--disable-gpu-watchdog', '--disable-gpu-process-crash-limit'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
for (const [w, h] of [[390, 844], [1280, 800]]) {
  const p = await b.newPage({ viewport: { width: w, height: h } })
  const logs = []
  p.on('console', (m) => logs.push(m.text())); p.on('pageerror', (e) => logs.push('PAGEERROR ' + e.message))
  await p.goto(`http://127.0.0.1:${s.address().port}/`)
  for (let i = 0; i < 60 && !logs.some((l) => /SPIKE done/.test(l)); i++) await p.waitForTimeout(500)
  if (w === 390) await p.screenshot({ path: join(out, 'paint-390x844.png') })
  // gpu-process command line, from this lab's own process tree only
  const rows = execSync('ps -eo pid=,ppid=,args=').toString().split('\n').map((l) => l.trim().match(/^(\d+)\s+(\d+)\s+(.*)$/)).filter(Boolean).map((m) => ({ pid: +m[1], ppid: +m[2], args: m[3] }))
  const mine = new Set([process.pid]); for (let n = -1; n !== mine.size;) { n = mine.size; for (const r of rows) if (mine.has(r.ppid)) mine.add(r.pid) }
  const gp = rows.filter((r) => mine.has(r.pid) && /--type=gpu-process/.test(r.args)).map((r) => r.args).join('\n')
  const renderer = await p.evaluate(() => { const c = document.createElement('canvas').getContext('webgl'); const e = c.getExtension('WEBGL_debug_renderer_info'); return c.getParameter(e.UNMASKED_RENDERER_WEBGL) })
  console.log(`== ${w}x${h} gpu-process angle: ${(gp.match(/use-angle=[\w-]+/) ?? ['none'])[0]} ${/swiftshader/i.test(gp) ? '(SWIFTSHADER)' : ''} | webgl renderer: ${renderer}`)
  console.log(logs.filter((l) => /SPIKE|ERROR/i.test(l)).join('\n'))
  await p.close()
}
await b.close(); s.close()
