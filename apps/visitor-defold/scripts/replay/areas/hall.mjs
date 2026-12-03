// Hall replays (out/parity-audit-2/hall/REPORT.md, H2-1..H2-41).
import { SEL, AT, openChat, refocus, press, settings, settingsRow, escape, tapThing, openViewer, noteWebCursor, noteFocus, interceptWrites, apiList } from '../kit.mjs'
import { signIn, member, waitLine } from '../lib-a3.mjs'

export const area = 'hall'
const ALL = ['d1080', 'se', 'ph']
const DESK = ['d1080']
const HELP_CAT = { x: 4.39, y: 1.165 } // the Help Center cat's centre (main/fixture.lua help-cat-1; config.ts lobby booth.x + cat.dx)

// Member steps: each side is signed in as its own local dev member (the "web" / "defold" accounts; both run at
// once, so one account would race on its stamps), then the hall loads again. In dev builds any member sees the
// admin section (apps/web admin-mode.ts, main/gui/hud.gui_script).
async function asMember(P, ev) {
  const m = member(P.side); await signIn(P, m, { pad: false })
  const from = P.lines.length
  await P.page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 })
  if (P.side === 'web') await P.page.waitForFunction(() => Number.isFinite(window.__tmPerf?.snapshot?.().cameraX) && ![...document.querySelectorAll('body *')].some((e) => e.childElementCount === 0 && /Opening the doors/i.test(e.textContent || '') && e.getBoundingClientRect().width > 0), null, { timeout: 90000, polling: 250 })
  else await waitLine(P, /^TM_MEMBER /, 40000, from)
  await ev.sleep(3000)
  ev.note(`signed in as the "${P.side}" dev member ${JSON.parse(m.body).email}`)
}

// Snap the hall at a few camera stops (titles, plaques, garland, minimap).
async function walkStops(ev, stops, prefix) {
  for (const x of stops) { await ev.walkTo(x); await ev.snap(`${prefix}-x${Math.round(x)}`) }
}

export const steps = {
  'H2-1': {
    title: 'Desktop: presses hit-test in the wrong place',
    sizes: DESK, // report: 1920x1080 and 1280x800
    async run(P, ev) {
      await press(ev, 'chat', SEL.chat); await ev.sleep(900)
      await ev.snap('chat-pressed')
      await press(ev, 'chat', SEL.chat); await ev.sleep(600)
      await press(ev, 'map-head', SEL.mapHead); await ev.sleep(900)
      await ev.snap('minimap-fold-pressed')
      await press(ev, 'map-head', SEL.mapHead); await ev.sleep(600)
      await settingsRow(ev, 'row-account', SEL.rowAccount)
      await press(ev, 'signin-close', SEL.sheetQuiet, { text: 'Close' }); await ev.sleep(900)
      await ev.snap('account-close-pressed')
      await escape(ev)
      await tapThing(ev, AT.computer); await ev.sleep(2000)
      await press(ev, 'app-color', SEL.computerApp, { text: 'Color Recall' }); await ev.sleep(1500)
      await ev.snap('color-recall-card-pressed')
      ev.note('Chat button, minimap header, Account > Close, computer > Color Recall card, each pressed on its drawn art.')
    },
  },

  'H2-2': {
    title: "Desktop: text fields are in the window's top-left, not on the card",
    sizes: DESK,
    async run(P, ev) {
      await settingsRow(ev, 'row-account', SEL.rowAccount)
      await press(ev, 'email', SEL.email); await P.page.keyboard.type('replay@example.test', { delay: 20 })
      await press(ev, 'password', SEL.password); await P.page.keyboard.type('notapassword', { delay: 20 })
      await ev.sleep(400)
      await ev.snap('signin-typed')
      ev.note('inputs after typing: ' + await ev.inputs())
    },
  },

  'H2-3': {
    title: 'Desktop volume slider mutes the game',
    sizes: DESK,
    async run(P, ev) {
      await settings(ev)
      const v = await ev.find('volume', SEL.volume)
      await ev.tap(v.x + v.w - 3, v.cy); await ev.sleep(500)
      if (P.side === 'web') ev.note(`web volume after right end: ${await P.page.evaluate((s) => document.querySelector(s)?.value, SEL.volume)}`)
      await ev.snap('volume-right-end')
      await ev.tap(v.x + v.w * 0.6, v.cy); await ev.sleep(500)
      if (P.side === 'web') ev.note(`web volume after 60%: ${await P.page.evaluate((s) => document.querySelector(s)?.value, SEL.volume)}`)
      await ev.snap('volume-60pct')
    },
  },

  'H2-4': {
    title: 'Phone: chat Send is covered by Home and Settings',
    sizes: ['ph'], // report: 390x844
    async run(P, ev) {
      if (!(await openChat(ev))) { await ev.snap('chat-not-open'); throw new Error('web chat panel did not open; Send could not be replayed') }
      await press(ev, 'chat-input', SEL.chatInput); await ev.sleep(400)
      await P.page.keyboard.type('replay hello', { delay: 30 }); await ev.sleep(400)
      await ev.snap('typed')
      await press(ev, 'chat-send', SEL.chatSend); await ev.sleep(1500)
      await ev.snap('send-tapped')
      ev.note('Typed into the chat field and tapped Send (a real local presence message).')
    },
  },

  'H2-5': {
    title: 'Wide screens are a phone-width column over the live hall',
    sizes: DESK,
    async run(P, ev) {
      await interceptWrites(P, ev)
      await ev.snap('idle')
      await openViewer(ev)
      await ev.snap('viewer')
      await escape(ev)
      await tapThing(ev, AT.board); await ev.sleep(2000)
      await ev.snap('guestboard')
      await escape(ev)
      await ev.tapWorld(AT.computer.x, AT.computer.y); await ev.sleep(2000)
      await ev.snap('computer')
    },
  },

  'H2-6': {
    title: 'Bug report cannot be sent',
    sizes: ALL,
    async run(P, ev) {
      const posts = await interceptWrites(P, ev)
      await settingsRow(ev, 'row-bug', SEL.rowBug)
      await press(ev, 'bug-text', SEL.bugText); await P.page.keyboard.type('replay bug report', { delay: 20 })
      await ev.sleep(500)
      await ev.snap('typed')
      await press(ev, 'bug-send', SEL.sheetMain, { text: 'Send' }); await ev.sleep(1500)
      await ev.snap('send-pressed')
      ev.note(`intercepted POSTs: ${posts.length ? posts.join(' | ') : 'none'} (nothing reaches the database)`)
    },
  },

  'H2-7': {
    title: 'Hall doors teleport',
    motion: true,
    sizes: ALL,
    async run(P, ev) {
      await ev.walkTo(-2.9)
      await ev.tapWorld(AT.atelierDoor.x, AT.atelierDoor.y, 80, 0)
      await ev.burst('atelier-door', 20, 150)
      ev.note('Walked left to the lobby and tapped the Costume Atelier door; 20 frames, 150 ms apart, from the release.')
    },
  },

  'H2-8': {
    title: 'Door guides missing',
    motion: true,
    sizes: ALL,
    async run(P, ev) {
      await ev.walkTo(AT.pondDoor.x - 0.5)
      await ev.snap('by-pond-door')
      // Moss stands beside the door as a DOM button over the canvas (door-guide.ts); the door art itself
      // sits under the Mononoke painting, so tapping its world x opens the painting instead.
      const guide = await ev.find('pond-guide', '.door-guide', { optional: true, wait: 4000 })
      if (guide) { await ev.tapRect(guide, 80, 0); ev.note("Tapped Moss's door-guide button, the frog standing beside the pond door.") }
      else { await ev.tapWorld(AT.pondDoor.x, AT.pondDoor.y, 80, 0); ev.note('No .door-guide was drawn by the web; tapped the pond door art instead.') }
      await ev.burst('pond-door', 12, 200)
    },
  },

  'H2-9': {
    title: '"Costume Atelier" sign missing',
    sizes: ALL,
    async run(P, ev) { await ev.walkTo(-2.94); await ev.snap('lobby-left') },
  },

  'H2-10': {
    title: 'Lobby pillar and red cushion missing',
    sizes: ALL,
    async run(P, ev) { await ev.walkTo(-2.94); await ev.snap('lobby-left') },
  },

  'H2-11': {
    title: 'Camera stops short on the left',
    sizes: ALL,
    async run(P, ev) {
      await ev.walk('left', 4000); await ev.cam()
      await ev.snap('held-left-4s')
      ev.note('Held ArrowLeft 4 s from the start. Web camera note gives the real bound (web -2.94 on phone).')
    },
  },

  'H2-12': {
    title: 'Christmas garland missing along the whole hall',
    sizes: ALL,
    async run(P, ev) { await walkStops(ev, [0.95, 14, 30, 45], 'walk') },
  },

  'H2-13': {
    title: 'Two-line painting titles are wrong',
    sizes: ALL,
    async run(P, ev) {
      await walkStops(ev, [20, 26, 32, 38, 44], 'titles')
      ev.note('The report does not give the camera x of the two-line titles ("Jiji Under the Almond Blossoms", "Howl and the Falling Star"); stills every ~6 units from x 20 to 44 instead.')
    },
  },

  'H2-14': {
    title: 'Wall plaque text overflows the card',
    sizes: ALL,
    async run(P, ev) { await walkStops(ev, [11.9, 20, 28, 36], 'plaques') },
  },

  'H2-15': {
    title: 'Painting viewer opens with a white block and no transition',
    motion: true,
    sizes: ALL,
    async run(P, ev) {
      await ev.walkTo(AT.painting.x)
      await ev.tapWorld(AT.painting.x, AT.painting.y, 80, 0)
      await ev.burst('open', 12, 60)
      await ev.sleep(1500)
      await ev.key('Escape', 120)
      await ev.burst('close', 8, 60)
    },
  },

  'H2-16': {
    title: 'Viewer: no velvet rope under wide paintings',
    sizes: ALL,
    async run(P, ev) { await openViewer(ev, AT.wide); await ev.snap('wide-viewer') },
  },

  'H2-17': {
    title: 'Shop print and Get wallpaper are wrong',
    sizes: ALL,
    async run(P, ev) { await openViewer(ev); await ev.snap('viewer-buttons') },
  },

  'H2-18': {
    title: 'Café cat flickers behind the menu board',
    motion: true,
    sizes: ALL,
    async run(P, ev) { await ev.walkTo(AT.cat.x); await ev.burst('cat', 16, 150) },
  },

  'H2-19': {
    title: 'Guest Home is a card over the hall',
    sizes: ALL,
    async run(P, ev) { await press(ev, 'home', SEL.home); await ev.sleep(2000); await ev.snap('guest-home') },
  },

  'H2-20': {
    title: 'No URL routes; browser Back leaves the app',
    sizes: ALL,
    async run(P, ev) {
      ev.note('url at start: ' + P.page.url())
      await ev.walkTo(-2.9)
      await ev.tapWorld(AT.atelierDoor.x, AT.atelierDoor.y); await ev.sleep(4000)
      ev.note('url after the atelier door: ' + P.page.url())
      await ev.snap('in-atelier')
      await P.page.goBack({ waitUntil: 'commit', timeout: 15000 }).catch((e) => ev.note('goBack: ' + e.message.split('\n')[0]))
      await ev.sleep(4000)
      ev.note('url after browser Back: ' + P.page.url())
      await ev.snap('after-back')
    },
  },

  'H2-21': {
    title: 'Every Defold visit has the same visit id',
    sizes: ALL,
    async run(P, ev) {
      for (let i = 1; i <= 2; i++) {
        await ev.reload(); await ev.sleep(12000)
        await ev.walk('right', 1500)
      }
      await ev.sleep(2000)
      const ids = ev.requests.filter((r) => r.method === 'POST').map((r) => (/"id"\s*:\s*"([^"]+)"/.exec(r.body) ?? /visit[_-]?id"?\s*[:=]\s*"?([\w-]+)/i.exec(r.body) ?? [])[1]).filter(Boolean)
      ev.note('POSTs: ' + (ev.requests.filter((r) => r.method === 'POST').map((r) => `${r.url} ${r.body.slice(0, 140)}`).join(' | ') || 'none'))
      ev.note('visit ids seen across the reloads: ' + ([...new Set(ids)].join(', ') || 'none'))
      await ev.snap('after-two-reloads')
      ev.note('Two reloads in one context (same storage); the report compared fresh contexts, which the runner does per side and size, so compare ids across sizes in the manifest too.')
    },
  },

  'H2-22': {
    title: 'First 12 paintings come from the bundled epoch while live is newer',
    sizes: ALL,
    async run(P, ev) {
      await ev.reload(); await ev.sleep(12000)
      ev.note('hall/epoch requests after reload: ' + apiList(ev, /hall|epoch|bootstrap/))
      await ev.snap('first-view')
    },
  },

  'H2-23': {
    title: 'Short key presses are dropped',
    sizes: ALL,
    async run(P, ev) {
      await openViewer(ev)
      await ev.snap('viewer-open')
      await ev.key('ArrowRight', 0); await ev.sleep(1200)
      await ev.snap('after-0ms-arrowright')
      await ev.key('Escape', 0); await ev.sleep(1200)
      await ev.snap('after-0ms-escape')
      await ev.key('Escape', 80); await ev.sleep(1200)
      await ev.snap('after-80ms-escape')
      ev.note('Keyboard down/up in the same task (0 ms) for ArrowRight and Escape, then an 80 ms Escape.')
    },
  },

  'H2-24': {
    title: 'No keyboard focus',
    sizes: DESK,
    async run(P, ev) {
      for (let i = 1; i <= 3; i++) { await ev.key('Tab', 60); await ev.sleep(300); await noteFocus(ev, P, `after Tab ${i}`) }
      await ev.snap('after-3-tabs')
      await settingsRow(ev, 'row-account', SEL.rowAccount)
      await press(ev, 'signin-close', SEL.sheetQuiet, { text: 'Close' }); await ev.sleep(900)
      await noteFocus(ev, P, 'after closing sign-in')
      await ev.snap('after-signin-close')
    },
  },

  'H2-25': {
    title: 'Trackpad scrolling moves much too far',
    sizes: DESK,
    async run(P, ev) {
      await ev.cam(); await ev.snap('before')
      await ev.wheel(0, 8, 20, 16); await ev.sleep(1500)
      await ev.cam(); await ev.snap('after-20x8px')
      ev.note('Twenty 8 px vertical wheel events at the stage centre (report: web 0.8 units, Defold 9.5).')
    },
  },

  'H2-26': {
    title: 'Boot flashes a white Defold logo splash before the red curtain',
    motion: true,
    sizes: ALL,
    async run(P, ev) { await ev.reload(); await ev.burst('boot', 20, 150) },
  },

  'H2-27': {
    title: 'Emoji and kaomoji in painting descriptions render as dashes',
    sizes: ALL,
    async run(P, ev) {
      await openViewer(ev, AT.glyph)
      await ev.snap('glyph-viewer')
      ev.note(`Opened ${AT.glyph.title} (x 64.68), the painting lab-views uses for symbol glyphs; the "petoonias" piece is not located by the report.`)
    },
  },

  'H2-28': {
    title: 'Desktop Home, Settings, Chat and minimap show no pointer cursor',
    sizes: DESK,
    async run(P, ev) {
      for (const [name, sel] of [['home', SEL.home], ['gear', SEL.gear], ['chat', SEL.chat], ['map-head', SEL.mapHead]]) {
        const r = await ev.find(name, sel)
        await noteWebCursor(ev, P, r.cx, r.cy, name)
        await ev.snap(`hover-${name}`)
      }
    },
  },

  'H2-29': {
    title: 'Help card has no dim backdrop on desktop; text wrapped differently',
    sizes: DESK,
    async run(P, ev) {
      await ev.tapWorld(HELP_CAT.x, HELP_CAT.y); await ev.sleep(2000)
      await ev.snap('help-card')
      ev.note('Tapped the Help Center cat at world (4.39, 1.165), its centre in main/fixture.lua and config.ts.')
    },
  },

  'H2-30': {
    title: 'Minimap icons missing in partly visible galleries',
    sizes: ALL,
    async run(P, ev) { await walkStops(ev, [8, 22, 36], 'minimap') },
  },

  'H2-31': {
    title: 'Extra boot requests',
    sizes: ALL,
    async run(P, ev) {
      await ev.reload(); await ev.sleep(14000)
      ev.note('/api requests in the 14 s after reload: ' + apiList(ev))
      await ev.snap('booted')
    },
  },

  'H2-32': {
    title: 'Viewer shows the tapped painting from hall data; web waits with "Fetching"',
    motion: true,
    sizes: ALL,
    async run(P, ev) {
      await ev.walkTo(AT.painting.x)
      await ev.tapWorld(AT.painting.x, AT.painting.y, 80, 0)
      await ev.burst('open', 10, 100)
    },
  },

  'H2-33': {
    title: 'Start Visit holds a dark screen before the curtain',
    motion: true,
    sizes: ALL,
    async run(P, ev) {
      await settingsRow(ev, 'row-entrance', SEL.rowEntrance); await ev.sleep(2500)
      await ev.snap('landing')
      await press(ev, 'landing-start', SEL.landingStart, { after: 0 })
      await ev.burst('start-visit', 16, 100)
    },
  },

  'H2-34': {
    title: 'Swipe hint late, one arrow, behind the minimap',
    motion: true,
    sizes: ALL,
    async run(P, ev) {
      await ev.reload()
      await ev.sleep(5000)
      await ev.burst('hint', 20, 400)
      ev.note('Reloaded; frames from 5 s to ~13 s after the reload commit.')
    },
  },

  'H2-35': {
    title: 'No "Admin mode" section in Settings',
    sizes: ALL,
    async run(P, ev) {
      await asMember(P, ev)
      await settings(ev); await ev.snap('settings')
    },
  },

  'H2-36': {
    title: 'Home and Settings vanish behind account and bug sheets',
    sizes: ALL,
    async run(P, ev) {
      await settingsRow(ev, 'row-account', SEL.rowAccount); await ev.snap('account-sheet')
      await escape(ev)
      await settingsRow(ev, 'row-bug', SEL.rowBug); await ev.snap('bug-sheet')
    },
  },

  'H2-37': {
    title: '"View gift shop" pill smaller and higher',
    sizes: ALL,
    async run(P, ev) {
      await ev.walkTo(119.5); await ev.walk('right', 3000); await ev.cam()
      await ev.snap('gift-shop')
      ev.note('Walked to the far end of the hall (gift shop; camera clamps there, so the estimate overshoots).')
    },
  },

  'H2-38': {
    title: 'Placeholders, chat bubble stacking, matcha turn',
    sizes: ALL,
    async run(P, ev) {
      await interceptWrites(P, ev)
      if (await openChat(ev)) {
        await press(ev, 'chat-input', SEL.chatInput); await P.page.keyboard.type('replay bubble', { delay: 30 })
        await ev.key('Enter', 80); await ev.sleep(400)
        await press(ev, 'chat', SEL.chat); await ev.sleep(800)
        await ev.snap('chat-bubble')
      }
      await escape(ev)
      await settingsRow(ev, 'row-bug', SEL.rowBug); await ev.snap('bug-placeholders')
      await escape(ev)
      await refocus(P, ev)
      await tapThing(ev, AT.matcha); await ev.sleep(2500)
      await ev.snap('after-matcha')
      ev.note('Chat sent with Enter (a real local presence message). Matcha cup tapped at (52.21, 0.87).')
    },
  },

  'H2-39': {
    title: 'Stamp toast link not underlined',
    sizes: ALL,
    async run(P, ev) {
      await asMember(P, ev)
      await openViewer(ev)
      await ev.snap('viewer-toast')
      await ev.key('ArrowRight', 90); await ev.sleep(1500)
      await ev.snap('next-toast')
      ev.note('Stamp toast is expected when a painting is viewed; whether one appears depends on this browser\'s stamp state.')
    },
  },

  'H2-40': {
    title: 'Viewer close button smaller and offset',
    sizes: ALL,
    async run(P, ev) { await asMember(P, ev); await openViewer(ev); await ev.snap('viewer-close-button') },
  },

  'H2-41': {
    title: 'After a member closes the viewer web shows "+5 stamps"',
    sizes: ALL,
    async run(P, ev) {
      await asMember(P, ev)
      await openViewer(ev)
      await press(ev, 'viewer-close', SEL.viewerClose, { after: 0 })
      await ev.burst('after-close', 10, 200)
      ev.note('The +5 stamps toast depends on each dev member\'s stamp state for this painting today, so it can be absent on a side that already collected it.')
    },
  },
}
