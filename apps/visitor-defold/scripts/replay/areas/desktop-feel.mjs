// Desktop and feel replays (out/parity-audit-2/desktop-feel/REPORT.md, D2-1..D2-12).
import { SEL, AT, refocus, press, settings, settingsRow, escape, tapThing, openViewer, noteWebCursor, noteFocus, interceptWrites } from '../kit.mjs'

export const area = 'desktop-feel'

export const steps = {
  'D2-1': {
    title: 'Buttons are dead or misfire',
    sizes: ['d1080', 'se', 'ph'], // report: every window not 390x844, incl. 375x667; 390x844 as the control
    async run(P, ev) {
      await ev.snap('idle')
      await press(ev, 'chat', SEL.chat); await ev.sleep(900)
      await ev.snap('chat-pressed')
      await press(ev, 'chat', SEL.chat); await ev.sleep(700)
      await press(ev, 'map-head', SEL.mapHead); await ev.sleep(900)
      await ev.snap('minimap-fold-pressed')
      await press(ev, 'map-head-2', SEL.mapHead); await ev.sleep(700)
      await settings(ev)
      const vol = await ev.find('volume', SEL.volume)
      await ev.tap(vol.x + vol.w * 0.92, vol.cy); await ev.sleep(500)
      await ev.snap('volume-92pct')
      if (P.side === 'web') ev.note(`web volume value after the 92% press: ${await P.page.evaluate((s) => document.querySelector(s)?.value, SEL.volume)}`)
      await escape(ev)
      await settingsRow(ev, 'row-account', SEL.rowAccount)
      await ev.snap('signin-open')
      await press(ev, 'signin-close', SEL.sheetQuiet, { text: 'Close' }); await ev.sleep(900)
      await ev.snap('signin-close-pressed')
      await escape(ev)
      await tapThing(ev, AT.computer); await ev.sleep(2000)
      await ev.snap('computer-open')
      await press(ev, 'computer-x', SEL.computerClose); await ev.sleep(900)
      await ev.snap('computer-x-pressed')
      ev.note('Pressed the drawn controls in order: chat, minimap header, volume track at 92%, Account > Close, computer X. Closet and bait-shop X belong to the atelier/pond areas and are not replayed here.')
    },
  },

  'D2-2': {
    title: 'Quick clicks are dropped',
    sizes: ['d1080'], // report: mouse at 1920x1080 / 1280x800; touch taps worked
    async run(P, ev) {
      const g = await ev.find('gear', SEL.gear)
      for (const hold of [0, 1, 8, 16]) {
        await ev.tap(g.cx, g.cy, hold, 600)
        await ev.snap(`gear-click-${hold}ms`)
        await escape(ev) // leave it closed whatever happened
      }
      ev.note('Gear clicked with 0, 1, 8 and 16 ms mouse holds; each still is ~600 ms after the release (open panel = registered). Escape between.')
    },
  },

  'D2-3': {
    title: 'Typing fields are in the wrong place',
    sizes: ['d1080', 'se', 'ph'],
    async run(P, ev) {
      await interceptWrites(P, ev)
      await settingsRow(ev, 'row-bug', SEL.rowBug)
      await press(ev, 'bug-text', SEL.bugText); await ev.sleep(300)
      await P.page.keyboard.type('replay typed into the drawn box', { delay: 20 }); await ev.sleep(400)
      await ev.snap('bug-typed')
      ev.note('bug sheet inputs: ' + await ev.inputs())
      await escape(ev)
      await settingsRow(ev, 'row-account', SEL.rowAccount)
      await press(ev, 'email', SEL.email); await ev.sleep(300)
      await P.page.keyboard.type('replay@example.test', { delay: 20 }); await ev.sleep(400)
      await ev.snap('signin-email-typed')
      ev.note('sign-in inputs: ' + await ev.inputs())
      await escape(ev)
      await ev.snap('signin-closed')
      await refocus(P, ev)
      await tapThing(ev, AT.board); await ev.sleep(2000)
      await ev.snap('board-open')
      await press(ev, 'board-add', SEL.boardAdd); await ev.sleep(1500)
      await ev.snap('note-compose')
      const f = await ev.find('note-field', SEL.noteField, { optional: true })
      if (f) { await ev.tapRect(f); await P.page.keyboard.type('replay note', { delay: 20 }); await ev.sleep(400); await ev.snap('note-typed') }
      else ev.note('web compose field selector not found; note typing skipped')
      ev.note('guest note inputs: ' + await ev.inputs())
    },
  },

  'D2-4': {
    title: 'The "weird sub screen"',
    sizes: ['d1080'], // report: all wide shapes
    async run(P, ev) {
      await interceptWrites(P, ev)
      await ev.snap('idle')
      await openViewer(ev)
      await ev.snap('viewer')
      await escape(ev)
      await settingsRow(ev, 'row-bug', SEL.rowBug)
      await ev.snap('bug-sheet')
      await escape(ev)
      await tapThing(ev, AT.board); await ev.sleep(2000)
      await ev.snap('guestboard')
      await escape(ev)
      await ev.tapWorld(AT.computer.x, AT.computer.y); await ev.sleep(2000)
      await ev.snap('computer')
      await escape(ev)
      ev.note('Help guide and bait shop not replayed here (help cat location not given; bait shop is pond).')
    },
  },

  'D2-5': {
    title: 'Scrolling speed',
    sizes: ['d1080'], // trackpad/wheel is a desktop input
    async run(P, ev) {
      await ev.snap('before')
      await ev.wheel(0, 4, 25, 16); await ev.sleep(1200)
      await ev.cam(); await ev.snap('after-25x4px')
      await ev.wheel(0, 600, 1); await ev.sleep(1200)
      await ev.cam(); await ev.snap('after-1x600px')
      await ev.wheel(0, 100, 10, 60); await ev.sleep(1200)
      await ev.cam(); await ev.snap('after-10x100px')
      ev.note('Wheel at the stage centre: 25 events of 4 px, one of 600 px, ten of 100 px. The camera notes on the web are its real x; the "estimate" is meaningless after wheel input.')
    },
  },

  'D2-6': {
    title: 'No hover, pressed state or pointer cursor',
    sizes: ['d1080'],
    async run(P, ev) {
      for (const [name, sel] of [['gear', SEL.gear], ['home', SEL.home], ['chat', SEL.chat], ['map-head', SEL.mapHead]]) {
        const r = await ev.find(name, sel)
        await noteWebCursor(ev, P, r.cx, r.cy, name)
        await ev.snap(`hover-${name}`)
        await P.page.mouse.down(); await ev.sleep(120)
        await ev.snap(`pressed-${name}`)
        await P.page.mouse.move(r.cx + 200, r.cy + 200); await P.page.mouse.up(); await ev.sleep(400)
        await escape(ev)
      }
      ev.note('Cursor is read with getComputedStyle at the point (screenshots do not show the cursor). Each press is dragged away before release.')
    },
  },

  'D2-7': {
    title: 'Dragging from HUD art pans the hall',
    sizes: ['d1080', 'se', 'ph'],
    async run(P, ev) {
      const c = await ev.find('chat', SEL.chat)
      await ev.cam(); await ev.snap('before')
      await ev.drag({ x: c.cx, y: c.cy }, { x: c.cx - Math.min(300, c.cx - 10), y: c.cy }, 12, 500); await ev.sleep(1200)
      await ev.cam(); await ev.snap('after-drag-from-chat')
      await escape(ev)
      const m = await ev.find('map-body', SEL.mapBody)
      await ev.drag({ x: m.cx, y: m.cy }, { x: m.cx + Math.min(300, P.W - m.cx - 10), y: m.cy }, 12, 500); await ev.sleep(1200)
      await ev.cam(); await ev.snap('after-drag-from-minimap')
      ev.note('Drags start on the chat button art and on the minimap body; web camera notes show whether the hall moved.')
    },
  },

  'D2-8': {
    title: 'No desktop frame',
    sizes: ['d1080'],
    async run(P, ev) {
      await ev.snap('idle')
      ev.note('stage rect ' + JSON.stringify(await ev.stage()))
    },
  },

  'D2-9': {
    title: 'Loading',
    motion: true,
    sizes: ['d1080', 'se', 'ph'],
    async run(P, ev) {
      await ev.reload()
      await ev.burst('load', 20, 500)
      ev.note('Page reloaded (cached files, no throttling): 20 frames every 500 ms from navigation commit. The report used a 20 Mbps emulation; not throttled here.')
    },
  },

  'D2-10': {
    title: 'No keyboard focus',
    sizes: ['d1080'],
    async run(P, ev) {
      await noteFocus(ev, P, 'at start')
      for (let i = 1; i <= 3; i++) { await ev.key('Tab', 60); await ev.sleep(300); await noteFocus(ev, P, `after Tab ${i}`) }
      await ev.snap('after-3-tabs')
      await tapThing(ev, AT.computer); await ev.sleep(2000)
      await ev.key('Tab', 60); await ev.sleep(300); await noteFocus(ev, P, 'computer, after Tab')
      await ev.key('Enter', 60); await ev.sleep(1200)
      await ev.snap('computer-tab-enter')
    },
  },

  'D2-11': {
    title: 'Gear acts on press, cannot be cancelled by dragging away',
    sizes: ['d1080', 'se', 'ph'],
    async run(P, ev) {
      const g = await ev.find('gear', SEL.gear)
      await ev.drag({ x: g.cx, y: g.cy }, { x: g.cx - 60, y: g.cy + 40 }, 6, 300); await ev.sleep(600)
      await ev.snap('gear-press-dragged-off')
      await escape(ev)
      const h = await ev.find('home', SEL.home)
      await ev.drag({ x: h.cx, y: h.cy }, { x: h.cx - 60, y: h.cy + 40 }, 6, 300); await ev.sleep(900)
      await ev.snap('home-press-dragged-off')
      ev.note('Press on the gear (then Home), move 60 px left / 40 px down, release off the button.')
    },
  },

  'D2-12': {
    title: 'Swipe hint overlaps the minimap and Home on desktop',
    motion: true,
    sizes: ['d1080'],
    async run(P, ev) {
      await ev.reload()
      await ev.sleep(6000)
      await ev.burst('hint', 16, 400)
      ev.note('Reloaded; frames from 6 s to ~12.5 s after the reload commit, when the swipe hint shows.')
    },
  },
}
