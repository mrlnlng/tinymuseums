// The slow-paint bench's link (bench/defold/slow-paint.mjs): one bottleneck that every response shares.
// One shaped link: every response body is cut into chunks that share one byte budget per tick.
export function link() {
  const L = { profile: null, flows: new Set(), offline: false, log: [] }
  const TICK = 20
  setInterval(() => {
    if (!L.profile || L.offline) return
    const active = [...L.flows].filter((f) => f.ready && !f.done)
    if (!active.length) return
    let budget = L.profile.bps * TICK / 1000
    // Max-min fair share, as TCP flows on one bottleneck roughly get.
    let left = active
    while (budget > 1 && left.length) {
      const share = budget / left.length
      const next = []
      for (const f of left) {
        const n = Math.min(share, f.body.length - f.sent)
        f.send(Math.floor(n) || (n > 0 ? 1 : 0))
        budget -= n
        if (f.sent < f.body.length) next.push(f)
      }
      left = next.length === left.length ? [] : next
    }
  }, TICK).unref()
  // Send body through the link: unshaped when no profile is on, else after `latency` and at the shared rate.
  L.send = (res, status, headers, body, entry) => {
    entry.bytes = body.length
    if (!L.profile) { res.writeHead(status, headers).end(body); entry.end = Date.now(); return }
    const f = { body, sent: 0, ready: false, done: false }
    f.send = (n) => {
      if (n <= 0 || f.done) return
      if (f.sent === 0) res.writeHead(status, headers)
      res.write(body.subarray(f.sent, f.sent + n))
      f.sent += n
      entry.sent = f.sent
      if (f.sent >= body.length) { f.done = true; L.flows.delete(f); res.end(); entry.end = Date.now() }
    }
    f.kill = () => { f.done = true; L.flows.delete(f); res.destroy(); entry.end = Date.now(); entry.killed = true }
    res.on('close', () => { if (!f.done) { f.done = true; L.flows.delete(f); entry.aborted = true } })
    L.flows.add(f)
    setTimeout(() => { f.ready = true; if (body.length === 0) { res.writeHead(status, headers).end(); f.done = true; L.flows.delete(f) } }, L.profile.latency)
  }
  // Signal lost: every transfer in flight is cut and new ones are refused until restore().
  L.drop = () => { L.offline = true; for (const f of [...L.flows]) f.kill() }
  L.restore = () => { L.offline = false }
  return L
}

