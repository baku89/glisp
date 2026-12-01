/** What a gradient is to what draws it: its colors as stops, and its ends in a box. */
import { between, type Curve, type Space } from '@qnu/curve'
import Color from 'colorjs.io'

import { vec2 } from 'linearly'

import { type Frame, type GradientValue, isGradient, type Paint, toHex, type Vec } from './graphics'

/** One color to stand for a fill, where only a color will do: the first of a gradient's. */
export const flatFill = (fill: Paint['fill']): string => (isGradient(fill) ? (fill.stops[0]?.v ?? 'none') : fill)

/** The stops of a gradient as a curve of colors. */
export const rampOf = (gradient: GradientValue): Curve<string> => ({ keys: gradient.stops })

/** The lightness and the two axes of a color in Oklab, and how much of it there is. */
function parts(color: string): [number, number, number, number] {
	try {
		const { coords, alpha } = new Color(color).to('oklab')
		return [coords[0] || 0, coords[1] || 0, coords[2] || 0, alpha ?? 1]
	} catch {
		return [0, 0, 0, 1]
	}
}

/**
 * Colors mixed as CSS mixes the stops of a gradient: in Oklab, with their alpha multiplied
 * in, so that what is clear does not tint what it fades to.
 */
const space: Space<string> = {
	mix(a, b, u) {
		const p = parts(a)
		const q = parts(b)
		const alpha = p[3] + (q[3] - p[3]) * u
		const coords = [0, 1, 2].map(i =>
			alpha > 0 ? (p[i]! * p[3] + (q[i]! * q[3] - p[i]! * p[3]) * u) / alpha : p[i]! + (q[i]! - p[i]!) * u
		) as [number, number, number]
		return toHex(new Color('oklab', coords, Math.min(1, Math.max(0, alpha))))
	},
	distance(a, b) {
		const p = parts(a)
		const q = parts(b)
		return Math.hypot(...p.map((x, i) => q[i]! - x))
	},
}
const SAMPLES = 8

/**
 * The colors of a gradient as stops from 0 to 1, for what mixes them in a way of its own, as
 * a canvas and an SVG do: between two that differ there are more, mixed as a gradient mixes.
 */
export function sampledStops(gradient: GradientValue): Array<{ offset: number; color: string }> {
	const keys = gradient.stops
	const first = keys[0]
	if (first === undefined) return []
	const at = (t: number) => Math.min(1, Math.max(0, t))
	const stops = [{ offset: at(first.t), color: first.v }]
	keys.forEach((a, i) => {
		const b = keys[i + 1]
		if (b === undefined) return
		if (b.t > a.t && a.v !== b.v) {
			for (let j = 1; j < SAMPLES; j++) {
				const u = j / SAMPLES
				stops.push({ offset: at(a.t + (b.t - a.t) * u), color: between(keys, i, u, space) })
			}
		}
		stops.push({ offset: at(b.t), color: b.v })
	})
	return stops
}

/**
 * Where a gradient starts and ends, in the coordinates of what it fills: in the box around that,
 * or in the `frame` it had before it was turned, and turned with it.
 */
export function endsIn(gradient: GradientValue, around: readonly [Vec, Vec], frame?: Frame): [Vec, Vec] {
	const [[left, top], [right, bottom]] = frame?.bounds ?? around
	const place = ([x, y]: Vec): Vec => {
		const at: Vec = [left + (right - left) * x, top + (bottom - top) * y]
		return frame === undefined ? at : ([...vec2.transformMat2d(at, frame.by)] as unknown as Vec)
	}
	return [place(gradient.from), place(gradient.to)]
}
