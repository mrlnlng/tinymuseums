# Replay harness contract (fixed by the orchestrator; do not change without asking)

Goal: for every finding ID in out/parity-audit-2/HANDOFF.md, replay the report's
steps with Playwright mouse/keyboard/touch input (no `__tmHook` shortcuts for the
steps themselves) on BOTH the web (`http://localhost:3000`) and the Defold build,
at three sizes, and save evidence a human compares side by side.

Sizes: `d1080` (1920x1080), `se` (375x667), `ph` (390x844) from `scripts/verify-lib.mjs` VP.

## Area files: `scripts/replay/areas/<area>.mjs`

```js
export const area = 'room'
export const steps = {
  'R2-1': {
    title: 'short title from HANDOFF',
    sizes: ['d1080', 'se', 'ph'],      // default all three; drop one only if the report says it is size-specific
    motion: false,                     // true => the runner records a frame burst instead of one still
    async run(P, ev) {                 // called once per side ('web' | 'defold') per size
      // P comes from verify-lib open(): P.page, P.tap, P.tapWorld, P.goto, P.esc, P.side, P.vp, P.W, P.H
      // drive the steps with real input; on the Defold side use only release-build-safe means
      await ev.snap('after-open')      // one still, name is a short label
      await ev.burst('walk', 12, 80)   // n frames every ms milliseconds
      ev.note('free text that helps the human, e.g. which button was pressed')
    },
  },
}
```

Rules for steps:
- Reproduce the report's own steps (absolute report path: out/parity-audit-2/<area>/REPORT.md).
- The same `run` must work on both sides; branch on `P.side` only for locating things
  (web DOM vs Defold canvas coordinates), never to skip the action.
- `P.goto(x)` on the Defold side uses a hook; avoid it in the release build. Walk with arrow keys instead.
- Never fail the whole run on one ID: throw, and the runner records the error for that ID.
- No changes to apps/web, game code, or other labs.

## Runner: `scripts/replay/run.mjs`

`node scripts/replay/run.mjs [--build <abs TinyMuseums dir>] [--areas room,pond] [--ids R2-1,R2-4] [--sizes se,ph] [--out <abs dir>] [--jobs 3]`

Writes `<out>/<ID>/<size>/{web,defold}-<label>.png`, a combined side-by-side
`<out>/<ID>/<size>/sheet-<label>.png` (web left, Defold right, labelled), and
`<out>/manifest.json` with per ID/size: status ran|error, error text, notes, files.
Also `<out>/index.html` that shows every sheet grouped by ID, for fast review.
Default build: /home/shan/tiny-museum/.claude/worktrees/p2-fix2/apps/visitor-defold/dist/html5/TinyMuseums
Default out: /home/shan/tiny-museum/apps/visitor-defold/out/parity-fix-2/replay/<timestamp>
