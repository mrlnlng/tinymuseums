// Atelier + costume findings A2-1..A2-12 (report: out/parity-audit-2/atelier/REPORT.md).
// Outfits are set through the member API before a fresh load (setup); everything else is real input.
// Where the web draws a control is read from the web DOM once per size and tapped at that same screen
// point on both sides, so a Defold layout that moved shows up as a dead tap.
import { sleep, waitLine, signIn, load, setOutfit, hall, enterAtelier, walkTo, tapW, tapAt, measure, boxes, centre } from '../lib-a3.mjs'

const ALL = ['d1080', 'se', 'ph']
const CLOSET = [4.055, 1.4], MIRROR = [1.914, 1.13]

async function worn(P, ev, label, o) { await setOutfit(P, o); await hall(P); await ev.snap(label) }
const open_ = async (P, at) => { await walkTo(P, at[0]); await tapW(P, at[0], at[1], 150); await sleep(2500) }

// Where the web draws the closet and mirror controls (centres, css px).
const ui = (P) => measure(P, 'ui', async (P2) => {
  await signIn(P2); P2.signed = true
  await enterAtelier(P2)
  await open_(P2, CLOSET)
  const c = await boxes(P2.page, '.closet-view button')
  const here = c.filter((b) => b.cls.includes('closet-bubble')); const i = here.findIndex((b) => b.here)
  const by = (l) => centre(c.find((b) => b.label === l))
  const closet = { close: by('Put everything back'), outfits: by('Outfits'), heads: by('Headpieces'), done: by('Wear this'), right1: centre(here[i + 1]), left1: centre(here[i - 1]) }
  await P2.page.keyboard.press('Escape'); await sleep(1200)
  await open_(P2, MIRROR)
  const m = await boxes(P2.page, '.mirror-view button')
  const mirror = { all: m.map((b) => ({ label: b.label, ...centre(b) })) }
  return { closet, mirror }
})
async function closetOn(P) { await enterAtelier(P); await open_(P, CLOSET) }

const outfitSteps = {
  'A2-1': { title: 'Headpieces vanish', sizes: ALL, async run(P, ev) {
    await worn(P, ev, 'bunny-hibiscus', { bow: 'hibiscus-pink' })
    await worn(P, ev, 'cat-blue-cap', { character: 'cat', bow: 'blue-cap' })
    await worn(P, ev, 'otter-daisy-clip', { character: 'otter', bow: 'daisy-clip' })
    await worn(P, ev, 'bruce-flower-crown', { character: 'bruce', bow: 'flower-crown' })
    ev.note('outfit set by API then hall reloaded; report also used the closet at 1280x800')
  } },
  'A2-2': { title: 'Near arm and paw hidden under dresses', sizes: ALL, async run(P, ev) {
    await worn(P, ev, 'bunny-kiki', { costume: 'kiki', bow: 'kiki' })
    await worn(P, ev, 'bunny-floral', { costume: 'blue-floral' })
    await worn(P, ev, 'bunny-gold-sequin', { costume: 'gold-sequin' })
    await worn(P, ev, 'bunny-cardigan-only', { top: 'cardigan-red' })
  } },
  'A2-3': { title: 'Cardigan over Kiki/floral/gold dress is buried', sizes: ALL, async run(P, ev) {
    await worn(P, ev, 'bunny-kiki-cardigan', { costume: 'kiki', bow: 'kiki', top: 'cardigan-red' })
    await worn(P, ev, 'bunny-floral-cardigan', { costume: 'blue-floral', top: 'cardigan-red' })
    await worn(P, ev, 'bunny-gold-cardigan', { costume: 'gold-sequin', top: 'cardigan-red' })
  } },
  'A2-5': { title: 'Some textures are the wrong colour', sizes: ALL, async run(P, ev) {
    await worn(P, ev, 'otter-plain', { character: 'otter' })
    await worn(P, ev, 'cat-kiki-bow', { character: 'cat', bow: 'kiki' })
  } },
  'A2-12': { title: "Bunny's chest ribbon is cut off", sizes: ALL, async run(P, ev) {
    await worn(P, ev, 'hall-bunny', {})
    await closetOn(P); await ev.snap('closet-bunny')
  } },
}

export const area = 'atelier'
export const steps = {
  ...outfitSteps,
  'A2-4': { title: 'Hidden body parts never come back', sizes: ALL, async run(P, ev) {
    const U = await ui(P).then((u) => u.closet)
    // otter in the daisy clip -> closet, Headpieces, step the wheel to none, Wear this
    await setOutfit(P, { character: 'otter', bow: 'daisy-clip' }); await hall(P); await ev.snap('otter-daisy-start')
    await closetOn(P); await tapAt(P, U.heads.x, U.heads.y); await sleep(900)
    await ev.snap('closet-heads-tab')
    await tapAt(P, U.right1.x, U.right1.y); await sleep(1200); await ev.snap('closet-after-none')
    await tapAt(P, U.done.x, U.done.y); await sleep(2500); await ev.snap('after-wear-none')
    // cat in the tutu -> closet, Outfits, wheel to none, Wear this
    await setOutfit(P, { character: 'cat', costume: 'tutu' }); await hall(P); await ev.snap('cat-tutu-start')
    await closetOn(P)
    const slot = U.left1 // tutu is the last item, so none is one step to the right of it
    await tapAt(P, U.right1.x, U.right1.y); await sleep(1200); await ev.snap('closet-cat-after-none')
    await tapAt(P, U.done.x, U.done.y); await sleep(2500); await ev.snap('after-wear-none-cat')
    ev.note('tabs/wheel/done tapped at the points the web draws; a dead tap on Defold is the finding (A2-9 on wide windows)')
  } },
  'A2-6': { title: 'Entrance mirror reflection comes apart', sizes: ALL, async run(P, ev) {
    await setOutfit(P, { costume: 'kiki', bow: 'kiki' }); await hall(P)
    await enterAtelier(P); await ev.snap('atelier-idle')
    await open_(P, MIRROR); await ev.snap('mirror-open')
    await sleep(1500); await ev.snap('mirror-open-later')
  } },
  'A2-7': { title: 'Atelier minimap, chat button, wide-screen HUD', sizes: ALL, async run(P, ev) {
    await signIn(P); P.signed = true
    await enterAtelier(P); await sleep(1500); await ev.snap('atelier-hud')
    await P.page.keyboard.down('ArrowRight'); await sleep(2500); await P.page.keyboard.up('ArrowRight'); await sleep(800); await ev.snap('atelier-hud-moved')
  } },
  'A2-8': { title: 'Close-ups have no backdrop blur', sizes: ALL, async run(P, ev) {
    await signIn(P); P.signed = true
    await enterAtelier(P); await open_(P, CLOSET); await ev.snap('closet-backdrop')
    await P.page.keyboard.press('Escape'); await sleep(1500)
    await open_(P, MIRROR); await ev.snap('mirror-backdrop')
  } },
  'A2-9': { title: 'Closet and mirror hit areas wrong on wide windows', sizes: ['d1080'], async run(P, ev) {
    const { closet, mirror } = await ui(P)
    await signIn(P); P.signed = true
    await enterAtelier(P); await open_(P, CLOSET); await ev.snap('closet-open')
    await tapAt(P, closet.close.x, closet.close.y); await sleep(1500); await ev.snap('after-click-drawn-X')
    ev.note(`clicked where the web draws the closet X: ${Math.round(closet.close.x)},${Math.round(closet.close.y)}`)
    await open_(P, MIRROR); await ev.snap('mirror-open')
    const next = mirror.all.find((b) => /next|right|forward/i.test(b.label)) ?? mirror.all[mirror.all.length - 1]
    await tapAt(P, next.x, next.y); await sleep(1500); await ev.snap('after-click-mirror-' + (next.label || 'btn').replace(/\W+/g, '-'))
    ev.note(`mirror control tapped: "${next.label}" at ${Math.round(next.x)},${Math.round(next.y)}; web mirror buttons: ${mirror.all.map((b) => b.label).join(' | ')}`)
  } },
  'A2-10': { title: 'Booth paintings do nothing', sizes: ALL, async run(P, ev) {
    const art = await measure(P, 'booth', async (P2) => {
      await enterAtelier(P2)
      await P2.page.keyboard.down('ArrowRight'); await sleep(14000); await P2.page.keyboard.up('ArrowRight'); await sleep(1500)
      const b = (await boxes(P2.page, '.atelier-artwork')).filter((x) => x.width > 0 && x.x + x.width > 0 && x.x < P2.W).pop()
      return b && centre(b)
    })
    if (!art) throw new Error('no visible .atelier-artwork on the web at the right end')
    await enterAtelier(P)
    await P.page.keyboard.down('ArrowRight'); await sleep(14000); await P.page.keyboard.up('ArrowRight'); await sleep(1500)
    await ev.snap('booth-end')
    await tapAt(P, art.x, art.y, 120); await sleep(300); await ev.snap('after-click-300ms')
    await sleep(3000); await ev.snap('after-click-3s')
    ev.note(`right painting clicked at ${Math.round(art.x)},${Math.round(art.y)} (the web's last visible .atelier-artwork)`)
  } },
  'A2-11': { title: 'Hall camera stops short of the left end', sizes: ALL, async run(P, ev) {
    await hall(P)
    await P.page.keyboard.down('ArrowLeft')
    for (const t of [2, 4, 6]) { await sleep(2000); await ev.snap(`left-${t}s`) }
    await P.page.keyboard.up('ArrowLeft'); await sleep(2000); await ev.snap('left-end')
  } },
}
