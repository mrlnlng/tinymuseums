/**
 * Phones play sideways, laid out exactly like a computer screen and shrunk to fit.
 *
 * A touch screen held sideways and shorter than VIRTUAL_HEIGHT gets `is-scaled` on <html> and
 * `--screen-scale` (its height over VIRTUAL_HEIGHT). The game screen is then laid out
 * VIRTUAL_HEIGHT tall, as a small laptop window would be, and scaled down as one picture, so
 * every scene, label, button and panel keeps the proportions it has on a computer.
 *
 * Code that measures elements on screen (getBoundingClientRect) gets shrunk sizes; divide a
 * measured distance by `screenScale()` before using it to place something inside the screen.
 */
/**
 * Whether phones play sideways. Off in the phone browser, where Safari's bars and keyboard leave a
 * sideways game too little room: phones play upright there, and a phone turned sideways is asked to
 * turn back. The sideways layout below is kept for the app, which switches this on.
 */
export const PLAY_SIDEWAYS = false

export const VIRTUAL_HEIGHT = 600
/** Below this (a phone with its browser bars showing), the layout would grow taller than VIRTUAL_HEIGHT. */
const MIN_SCALE = 0.45

/** Runs inline in <head>, before the first paint, and again whenever the screen changes size. */
export const SCREEN_SCALE_SCRIPT = `(function(){var d=document.documentElement;function f(){var w=innerWidth,h=innerHeight,s=1;if(${PLAY_SIDEWAYS}&&matchMedia('(pointer: coarse)').matches&&w>h&&h<${VIRTUAL_HEIGHT}){s=Math.max(${MIN_SCALE},h/${VIRTUAL_HEIGHT})}if(s<1){d.classList.add('is-scaled');d.style.setProperty('--screen-scale',s.toFixed(4))}else{d.classList.remove('is-scaled');d.style.removeProperty('--screen-scale')}}f();addEventListener('resize',f);addEventListener('orientationchange',f);if(window.visualViewport)visualViewport.addEventListener('resize',f)})()`

/** How much the game screen is shrunk on this device: 1 everywhere but a sideways phone. */
export function screenScale(): number {
  if (typeof document === 'undefined') return 1
  const value = Number.parseFloat(document.documentElement.style.getPropertyValue('--screen-scale'))
  return value > 0 && value < 1 ? value : 1
}

/** An element's box in the game screen's own pixels: getBoundingClientRect undone by the shrink. */
export function layoutRect(element: Element): DOMRect {
  const rect = element.getBoundingClientRect()
  const scale = screenScale()
  return scale === 1 ? rect : new DOMRect(rect.x / scale, rect.y / scale, rect.width / scale, rect.height / scale)
}
