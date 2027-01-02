import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { afterEach, test } from 'node:test'
import { runInNewContext } from 'node:vm'

// The live rule is the script the game puts in its page.
const lua = readFileSync(new URL('../../../../../visitor-defold/main/presence/page.lua', import.meta.url), 'utf8')
const script = lua.match(/local JS = \[\[([\s\S]*?)\]\]/)![1]

const flush = () => new Promise((resolve) => setTimeout(resolve, 10))

// A failed assertion skips a tab's close(), and an open channel would keep the run alive.
const channelsOpen: BroadcastChannel[] = []
afterEach(() => channelsOpen.splice(0).forEach((channel) => channel.close()))

/** A tab: its own BroadcastChannel (Node delivers between instances) and its own events. */
function tab(visible: boolean, channels = true) {
  const listeners: [string, () => void][] = []
  const addEventListener = (event: string, run: () => void) => listeners.push([event, run])
  const fire = (event: string) => listeners.forEach(([name, run]) => name === event && run())
  const open: BroadcastChannel[] = []
  const document = {
    hidden: !visible,
    visibilityState: visible ? 'visible' : 'hidden',
    addEventListener,
    createElement: () => ({ setAttribute() {}, style: {} }),
    body: { appendChild() {} },
  }
  const window = {
    addEventListener,
    requestAnimationFrame: () => 0,
    cancelAnimationFrame() {},
    __tmPage: undefined as { state(): string } | undefined,
  }
  runInNewContext(script, {
    window,
    document,
    setTimeout,
    BroadcastChannel: channels
      ? class extends BroadcastChannel {
          constructor(name: string) {
            super(name)
            open.push(this)
            channelsOpen.push(this)
          }
        }
      : undefined,
  })
  const look = (shown: boolean) => {
    document.hidden = !shown
    document.visibilityState = shown ? 'visible' : 'hidden'
    fire('visibilitychange')
  }
  return {
    active: () => window.__tmPage!.state()[1] === '1',
    show: () => look(true),
    hide: () => look(false),
    focus: () => fire('focus'),
    close() {
      fire('pagehide')
      open.forEach((channel) => channel.close())
    },
  }
}

test('of two tabs, only the one opened last in view is in the room', async () => {
  const first = tab(true)
  await flush()
  const second = tab(true)
  await flush()
  assert.equal(first.active(), false)
  assert.equal(second.active(), true)
  first.close()
  second.close()
})

test('switching back to a tab gives it the turn', async () => {
  const first = tab(true)
  await flush()
  const second = tab(true)
  await flush()
  second.hide()
  first.show()
  await flush()
  assert.equal(first.active(), true)
  assert.equal(second.active(), false)
  first.close()
  second.close()
})

test('focusing a window side by side with another takes the turn', async () => {
  const left = tab(true)
  await flush()
  const right = tab(true)
  await flush()
  left.focus()
  await flush()
  assert.equal(left.active(), true)
  assert.equal(right.active(), false)
  left.close()
  right.close()
})

test('when the tab in the room closes, a tab still in view takes over; a hidden one does not', async () => {
  const shown = tab(true)
  await flush()
  const hidden = tab(true)
  hidden.hide()
  await flush()
  const active = tab(true)
  await flush()
  active.close()
  await flush()
  assert.equal(shown.active(), true)
  assert.equal(hidden.active(), false)
  shown.close()
  hidden.close()
})

test('without BroadcastChannel every tab joins, as before', () => {
  assert.equal(tab(false, false).active(), true)
})
