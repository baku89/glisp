import { buildPrelude, evaluate, parse } from '@glisp/lang'
import { Path } from 'pave'
import { describe, expect, it } from 'vitest'

import { withGraphics } from './graphics'

const env = withGraphics(buildPrelude())

// Three segments, each 10 long, so that a place along it is plain to read.
const LINE = '(path.polyline [0 0] [10 0] [20 0] [30 0])'
const xs = (source: string): number[][] => {
	const { value, diagnostics } = evaluate(parse(source), env)
	expect(diagnostics).toEqual([])
	return (value as { path: Path }).path.curves.map(curve => curve.vertices.map(({ point }) => Math.round(point[0] * 100) / 100))
}

describe('path.trim', () => {
	it('is the part between two places in different segments, and not the rest as well', () => {
		expect(xs(`(path.trim ${LINE} 0.4 0.7)`)).toEqual([[12, 20, 21]])
		expect(xs(`(path.trim ${LINE} 0.3 0.4)`)).toEqual([[9, 10, 12]])
		expect(xs(`(path.trim ${LINE} 0.1 end: 0.9)`)).toEqual([[3, 10, 20, 27]])
		// The same of a path that is named where it is given.
		expect(xs(`(path.trim path1 = ${LINE} 0.4 end: 0.7)`)).toEqual([[12, 20, 21]])
	})

	it('is the part between two places in one segment', () => {
		expect(xs(`(path.trim ${LINE} 0.4 0.6)`)).toEqual([[12, 18]])
	})

	it('goes on past the end and round from the start, from further along than it goes to', () => {
		expect(xs(`(path.trim ${LINE} 0.7 0.4)`)).toEqual([[21, 30], [0, 10, 12]])
		expect(xs(`(path.trim ${LINE} 0.6 0.4)`)).toEqual([[18, 20, 30], [0, 10, 12]])
	})

	it('is the part asked for of a curve through anchors, as long as that part is', () => {
		const anchors = '(path.anchors [{at: [1516 -394] out: [1538 -419]} {at: [1579 -394] in: [1563 -411] out: [1596 -377]} {at: [1630 -422] in: [1627 -399]}])'
		const length = (source: string): number => Path.length((evaluate(parse(source), env).value as { path: Path }).path)
		const whole = length(anchors)
		expect(length(`(path.trim ${anchors} 0.363 end: 0.695)`) / whole).toBeCloseTo(0.695 - 0.363, 2)
		expect(xs(`(path.trim ${anchors} 0.363 end: 0.695)`).length).toBe(1)
	})
})
