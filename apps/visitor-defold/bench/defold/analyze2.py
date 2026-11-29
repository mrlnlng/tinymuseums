# Offline analysis of a compare2.mjs run: decodes its saved distinct compositor frames (PIL) and prints tables.
# Usage: python3 analyze2.py <run dir>. Writes <run dir>/analysis.json; refuses the checked-in results-2/ archive.
import json, os, statistics, sys
from PIL import Image, ImageChops
H = os.path.dirname(os.path.abspath(__file__))
if len(sys.argv) != 2: sys.exit('usage: python3 analyze2.py <run dir>')
R = os.path.abspath(sys.argv[1])
if os.path.commonpath([R, H + '/results-2']) == H + '/results-2': sys.exit(f'{R} is the read-only results-2 archive; analyze a fresh run directory')
raw = json.load(open(R + '/raw.json'))
def load(label, i): return Image.open(f'{R}/frames/{label}/{i}.jpg').convert('L')
def mad(a, b, box=None):
    if box:
        w, h = a.size; bx = (int(box[0]*w), int(box[1]*h), int(box[2]*w), int(box[3]*h)); a, b = a.crop(bx), b.crop(bx)
    d = ImageChops.difference(a, b).histogram(); n = sum(d); return sum(i*v for i, v in enumerate(d)) / n
BOX = (0.28, 0.28, 0.72, 0.62)  # inner painting area, same fractions on both versions
def bytes_to(r, T):
    o = dict(js=0, wasm=0, archive=0, images=0, other=0)
    if r['nav']['endEpoch'] <= T: o['other'] += r['nav']['b']
    for x in r['res']:
        if x['endEpoch'] <= T: o[x['cat']] += x['b']
    o['total'] = sum(o.values()); return o
def analyze_B(r):
    ts = r['frameTs']; o = r['origin']; g = r['gestures']; g0 = g[0]; arrive = g[2]['u'] or r['walkEnd']
    fr = [load(r['label'], i) for i in range(len(ts))]
    pre = [i for i, t in enumerate(ts) if t < g0['d']]; ref = fr[pre[-1]]
    devs = {i: mad(fr[i], ref) for i in pre}
    first = lambda th: ts[next(i for i in pre if devs[i] < th)]  # first frame within th grey levels of the idle scene
    ready, settled = first(12), first(3)
    noise = max([mad(fr[i], fr[i-1]) for i in pre if ts[i] > g0['d'] - 2000 and i > 0] or [0])
    thr = max(2*noise, 0.5)
    bi = [i for i, t in enumerate(ts) if t <= g0['m']][-1]; base = fr[bi]
    hit = next((i for i, t in enumerate(ts) if t > g0['m'] and mad(fr[i], base) > thr), None)
    last = [i for i, t in enumerate(ts) if t <= r['walkEnd']][-1]; final = fr[last]; k = last
    for i in range(last, -1, -1):
        if mad(fr[i], final, BOX) < 3.0: k = i
        else: break
    ts2 = ts; k0 = k
    shown = ts[k]
    out = dict(label=r['label'], target=r['target'], cond=r['cond'], run=r['run'],
        readyMs=ready - o, settledMs=settled - o, bytesReady=bytes_to(r, ready), bytesIdle=bytes_to(r, g0['d']), swipeLatencyMs=(ts[hit] - g0['m']) if hit is not None else None, swipeThr=thr, swipeNoise=noise,
        pdToMoveMs=g0['m'] - g0['d'], paintingShownMs=shown - o, paintingAfterWalkStartMs=shown - g0['d'], paintingAfterArrivalMs=shown - arrive,
        bytesShown=bytes_to(r, shown), bytesEnd=bytes_to(r, 1e18), distinctFrames=len(ts), frameBox=list(fr[0].size),
        pieceResponseEndMs=(r['pieceResponseEndEpoch'] - o) if r['pieceResponseEndEpoch'] else None,
        tmArtMs=[round(t - o) for t, l in r['tm']] if r['tm'] else None, errors=r['errors'])
    return out
res = {}
for r in raw['runs']:
    if r['kind'] == 'B': res[r['label']] = analyze_B(r)
    else: res[r['label']] = dict(label=r['label'], target=r['target'], cond=r['cond'], run=r['run'], walkP50=r['walkP50'], walkP95=r['walkP95'], walkFrames=r['walkFrames'], walkMax=r['walkMax'], heap=r['heap'], cdpJSHeapUsed=r['cdpJSHeapUsed'], canvas=r['canvas'], errors=r['errors'])
json.dump(res, open(R + '/analysis.json', 'w'), indent=1)
med = lambda a: statistics.median([x for x in a if x is not None]) if any(x is not None for x in a) else None
def rows(t, c, kind): return sorted([v for v in res.values() if v['target'] == t and v['cond'] == c and v['label'].endswith('-' + kind)], key=lambda v: v['run'])
def line(name, vals): print(f"| {name} | " + ' | '.join('-' if v is None else f'{v:.0f}' if isinstance(v, float) else str(v) for v in vals) + f" | **{'-' if med(vals) is None else round(med(vals))}** |")
for c in ('cold', 'warm'):
    for t in ('defold', 'legacy'):
        B, A = rows(t, c, 'B'), rows(t, c, 'A'); n = len(B)
        print(f"\n### {t} {c} (n={n})\n| metric | " + ' | '.join(f'r{i+1}' for i in range(n)) + ' | median |\n|' + '---|' * (n + 2))
        line('visible ready ms (first frame within 12 grey levels of idle scene)', [b['readyMs'] for b in B])
        line('settled ms (within 3 grey levels)', [b['settledMs'] for b in B])
        line('bytes before first swipe total', [b['bytesIdle']['total'] for b in B])
        for k in ('total', 'wasm', 'js', 'archive', 'images', 'other'): line('bytes@ready ' + k, [b['bytesReady'][k] for b in B])
        for k in ('total', 'wasm', 'js', 'archive', 'images', 'other'): line('bytes@bay1 shown ' + k, [b['bytesShown'][k] for b in B])
        line('bytes end of run total', [b['bytesEnd']['total'] for b in B])
        line('swipe->first changed frame ms (from first pointermove)', [b['swipeLatencyMs'] for b in B])
        line('pointerdown->first move ms (queue delay, excluded)', [b['pdToMoveMs'] for b in B])
        line('first painting shown, ms from nav (pixel)', [b['paintingShownMs'] for b in B])
        line('  ... ms after walk start (first pointerdown)', [b['paintingAfterWalkStartMs'] for b in B])
        line('  ... ms after arrival (3rd swipe up)', [b['paintingAfterArrivalMs'] for b in B])
        line('piece response end ms from nav (proxy)', [b['pieceResponseEndMs'] for b in B])
        line('walk p50 ms', [a['walkP50'] for a in A]); line('walk p95 ms', [a['walkP95'] for a in A]); line('walk frames/3s', [a['walkFrames'] for a in A])
        line('JS heap used MB (performance.memory)', [(a['heap']['perfMemory']['used'] / 1e6 if a['heap']['perfMemory'] else None) for a in A])
        line('CDP JSHeapUsed MB', [a['cdpJSHeapUsed'] / 1e6 for a in A])
        print('canvas A', [a['canvas'] for a in A][:2], 'wasm heap', [a['heap']['wasmHeap'] for a in A][:2], 'tmArt', [b['tmArtMs'] for b in B][:2], 'frame box', B[0]['frameBox'], 'errors', sum(len(x['errors']) for x in A + B))
