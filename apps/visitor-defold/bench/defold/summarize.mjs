import { readFileSync } from 'node:fs'
const d = JSON.parse(readFileSync(new URL('./results/raw.json', import.meta.url)))
const med = a => { const s = a.filter(x => x !== null && x !== undefined).sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : null }
const row = (name, a) => `| ${name} | ${a.join(' | ')} | **${med(a)}** |`
const hdr = n => `| metric | ${Array.from({ length: n }, (_, i) => 'r' + (i + 1)).join(' | ')} | median |\n|${'---|'.repeat(n + 2)}`
for (const k of ['cold', 'warm']) {
  const L = d.legacy[k], A = d.defold[k].A, B = d.defold[k].B, n = L.length
  console.log(`\n### ${k} (n=${n}, alternating Defold/legacy per run)\n${hdr(n)}`)
  console.log(row('Defold first non-blank canvas frame (ms)', B.map(r => r.firstNonBlankFrameMs)))
  console.log(row('Defold first settled-look frame (ms)', B.map(r => r.firstSettledLookMs)))
  console.log(row('Legacy stage-ready (ms)', L.map(r => r.navToReadyMs)))
  console.log(row('Legacy curtain gone = visible ready (ms)', L.map(r => r.navToCurtainGoneMs)))
  console.log(row('Defold bytes to settled, total', B.map(r => r.bytesAtSettled.total)))
  for (const t of ['wasm', 'js', 'archive', 'images', 'other']) console.log(row('  Defold ' + t, B.map(r => r.bytesAtSettled[t])))
  console.log(row('Defold bytes end of run (walk visit), total', A.map(r => r.bytesEndOfRun.total)))
  console.log(row('Legacy bytes at stage-ready, total', L.map(r => r.bytesAtReady.total)))
  for (const t of ['js', 'images', 'other']) console.log(row('  Legacy ' + t, L.map(r => r.bytesAtReady[t])))
  console.log(row('Legacy bytes at curtain gone, total', L.map(r => r.bytesAtCurtainGone.total)))
  console.log(row('Defold walk p50 (ms)', A.map(r => r.walkIntervalP50Ms)))
  console.log(row('Defold walk p95 (ms)', A.map(r => r.walkIntervalP95Ms)))
  console.log(row('Defold walk frames in 3 s', A.map(r => r.walkFrames)))
  console.log(row('Legacy walk p50 (ms)', L.map(r => r.walkIntervalP50Ms)))
  console.log(row('Legacy walk p95 (ms)', L.map(r => r.walkIntervalP95Ms)))
  console.log(row('Legacy walk frames in 3 s', L.map(r => r.walkFrames)))
  console.log(row('Defold swipe pixel latency (ms from first move)', B.map(r => r.pixelLatencyFromFirstMoveMs)))
}
const LL = d.legacy.latency
console.log(`\n### legacy swipe latency visits (patched, n=${LL.length})\n${hdr(LL.length)}`)
console.log(row('pixel latency (ms)', LL.map(r => r.pixelLatencyFromFirstMoveMs)))
console.log(row('pointerdown to first move (ms)', LL.map(r => r.firstPointerDownToFirstMoveMs)))
console.log('Defold B pointerdown->first move', d.defold.cold.B.map(r => r.firstPointerDownToFirstMoveMs), d.defold.warm.B.map(r => r.firstPointerDownToFirstMoveMs))
console.log('Defold console', JSON.stringify(d.defold.cold.B[0].engineConsole.map(l => [l[0], l[2].slice(0, 40)])))
console.log('canvas defold', d.defold.cold.B[0].canvas, 'legacy', d.legacy.cold[0].canvasAtReady, d.legacy.cold[0].canvasAtEnd, 'defold wasm', d.defold.cold.B[0].wasmFiles)
console.log('errors', [...d.defold.cold.A, ...d.defold.cold.B, ...d.defold.warm.A, ...d.defold.warm.B].flatMap(r => r.pageErrors).length, [...d.legacy.cold, ...d.legacy.warm].flatMap(r => r.pageErrors).length)
console.log('defold noise', d.defold.cold.B.map(r => r.idleNoiseMax), 'thr', d.defold.cold.B.map(r => r.threshold))
