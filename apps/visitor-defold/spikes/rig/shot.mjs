import { chromium } from 'playwright'
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { join, extname } from 'node:path'
const root = process.argv[2], out = process.argv[3]
const T = { '.wasm': 'application/wasm', '.html': 'text/html', '.js': 'text/javascript' }
const s = createServer(async (q, r) => { let p = new URL(q.url, 'http://x').pathname; if (p.endsWith('/')) p += 'index.html'; try { const b = await readFile(join(root, p)); r.writeHead(200, { 'content-type': T[extname(p)] || 'application/octet-stream' }); r.end(b) } catch { r.writeHead(404); r.end() } })
await new Promise((ok) => s.listen(0, '127.0.0.1', ok))
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const p = await b.newPage({ viewport: { width: 400, height: 600 } })
const logs = []; p.on('console', (m) => logs.push(m.text())); p.on('pageerror', (e) => logs.push('PAGEERROR ' + e.message))
await p.goto(`http://127.0.0.1:${s.address().port}/`); await p.waitForTimeout(3000)
for (let i = 0; i < 4; i++) { await p.screenshot({ path: `${out}-${i}.png`, clip: { x: 0, y: 0, width: 400, height: 560 } }); await p.waitForTimeout(250) }
console.log(logs.filter((l) => /SPIKE|ERROR/i.test(l)).slice(0, 10).join('\n')); await b.close(); s.close()
