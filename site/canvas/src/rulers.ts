/**
 * The rulers along the top and the left edge of the window: where their marks go, for however far
 * in or out it is seen. The marks are at 1, 2 or 5 of a power of ten apart, and each is numbered.
 */

/** How far in from its edge a ruler is, to drag a guide out of. */
export const RULER_THICKNESS = 16

/** How far apart the marks are on screen, at the least, for their numbers to be read. */
const APART = 64

/** A mark on a ruler: where it is, in the program's units, and what it says. */
export interface Tick {
	readonly at: number
	readonly label: string
}

/** The least of 1, 2 and 5 of a power of ten that is at least `n`. */
function niceAtLeast(n: number): number {
	const power = 10 ** Math.floor(Math.log10(n))
	return [1, 2, 5, 10].map(f => f * power).find(step => step >= n * (1 - 1e-9))!
}

/** A number as a ruler says it, as short as it can be. */
const said = (n: number): string => String(Number(n.toPrecision(6)) + 0)

/** The marks on a ruler that shows `from` to `to` of the program's units, at `zoom` pixels to one of them. */
export function ticksOf(from: number, to: number, zoom: number): readonly Tick[] {
	if (!(zoom > 0) || !Number.isFinite(from) || !Number.isFinite(to)) return []
	const [low, high] = from <= to ? [from, to] : [to, from]
	const step = niceAtLeast(APART / zoom)
	const ticks: Tick[] = []
	for (let i = Math.ceil(low / step); i <= Math.floor(high / step); i++) ticks.push({ at: i * step, label: said(i * step) })
	return ticks
}

export type RulerAxis = 'horizontal' | 'vertical'

/** Where the rulers' edges are on the canvas. */
export interface RulerPlace {
	readonly left: number
	readonly top: number
}

/**
 * Which ruler a place on the canvas is on, if either: the one along the top, which a level guide
 * is dragged out of, or the one down the side, for an upright one. Their corner is neither.
 */
export function rulerAt(x: number, y: number, { left, top }: RulerPlace): RulerAxis | null {
	const onTop = y >= top && y < top + RULER_THICKNESS && x >= left + RULER_THICKNESS
	const onSide = x >= left && x < left + RULER_THICKNESS && y >= top + RULER_THICKNESS
	return onTop ? 'horizontal' : onSide ? 'vertical' : null
}
