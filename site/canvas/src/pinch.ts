/**
 * A pinch, wherever it is made, is for how far in the canvas is seen: over a panel, a card or a bar
 * as much as over the canvas, and never for the page, which a browser would make larger with it.
 * Only what is zoomed in itself, as a timeline is, keeps it.
 */

/** How much a pinch zooms by for what a wheel says of it, as it does over the canvas itself. */
const PINCH_RATE = 1.003 ** -2

/** How many times as large what is seen becomes, for what a wheel says of a pinch. */
export const pinchFactor = (deltaY: number): number => PINCH_RATE ** deltaY

/** What is zoomed in itself, or is to be, and so is not the canvas's to zoom by a pinch over it. */
const ZOOMS_ITSELF = '.Timeline, .CurvePanel, .NodeGraph'

/** Whether a pinch over `target` is that of something zoomed in itself, and not the canvas's. */
export const zoomsItself = (target: EventTarget | null): boolean =>
	target instanceof Element && target.closest(ZOOMS_ITSELF) !== null

/** A pinch as Safari says it, which is of no wheel: how many times as large it has come to since it began. */
export type GestureEvent = UIEvent & { readonly scale: number; readonly clientX: number; readonly clientY: number }
