import { buildPrelude, type Env, evaluate, parse } from '@glisp/lang'
import { length } from 'pave/path/metrics'
import { describe, expect, it } from 'vitest'

import { type PathValue, withGraphics } from './graphics'

const env: Env = withGraphics(buildPrelude())
const RECT = '(path.rect [0 0] [100 100])'

const valueOf = (source: string): unknown => {
	const { value, diagnostics } = evaluate(parse(source), env)
	expect(diagnostics).toEqual([])
	return value
}
const pathOf = (source: string) => (valueOf(source) as PathValue).path
const commandsOf = (source: string): string[] => pathOf(source).curves.flatMap(curve => curve.vertices.map(({ command }) => command))
const lengthOf = (source: string): number => length(pathOf(source))

describe('corners, as pave shapes them', () => {
	it('are curves in place of each, shorter round than the corner was', () => {
		expect(commandsOf(`(path.cornerCubic ${RECT} 10)`).filter(command => command === 'C')).toHaveLength(4)
		expect(lengthOf(`(path.cornerCubic ${RECT} 10)`)).toBeCloseTo(lengthOf(`(path.roundCorners ${RECT} 10)`), 1)
	})

	it('are a straight cut with handles of no length, as a chamfer is', () => {
		expect(lengthOf(`(path.cornerCubic ${RECT} 10 0)`)).toBeCloseTo(lengthOf(`(path.chamfer ${RECT} 10)`), 6)
	})

	it('are a straight cut by a shape of 0, and nearer to the corner as it goes up', () => {
		expect(lengthOf(`(path.cornerShape ${RECT} 20 0)`)).toBeCloseTo(lengthOf(`(path.chamfer ${RECT} 20)`), 3)
		expect(lengthOf(`(path.cornerShape ${RECT} 20 2)`)).toBeGreaterThan(lengthOf(`(path.cornerShape ${RECT} 20)`))
		expect(lengthOf(`(path.cornerShape ${RECT} 20 -1)`)).toBeLessThan(400)
	})
})

describe('what else pave does to a path', () => {
	it('smooths it through the points it has', () => {
		const smooth = pathOf(`(path.smooth ${RECT})`)
		expect(smooth.curves[0]!.vertices.every(({ command }) => command === 'C')).toBe(true)
		expect(smooth.curves[0]!.vertices.map(({ point }) => [...point])).toEqual(expect.arrayContaining([[0, 0], [100, 100]]))
	})

	it('swells it between its corners, with a point in the middle of each side', () => {
		const balloon = pathOf(`(path.balloon ${RECT})`)
		expect(balloon.curves[0]!.vertices.every(({ command }) => command === 'C')).toBe(true)
		expect(balloon.curves[0]!.vertices.map(({ point }) => [...point])).toEqual(expect.arrayContaining([[50, 0], [100, 50], [50, 100], [0, 50]]))
		expect(commandsOf(`(path.balloon ${RECT} 0)`)).toEqual(['L', 'L', 'L', 'L'])
	})

	it('writes lines and arcs as cubic curves', () => {
		expect(commandsOf(`(path.toCubicBezier ${RECT})`)).toEqual(['C', 'C', 'C', 'C'])
		const round = commandsOf('(path.toCubicBezier (path.circle [0 0] 10))')
		expect(round.length).toBeGreaterThanOrEqual(4)
		expect(round.every(command => command === 'C')).toBe(true)
		expect(lengthOf('(path.toCubicBezier (path.circle [0 0] 10))')).toBeCloseTo(20 * Math.PI, 1)
	})

	it('has arcs for curves', () => {
		expect(commandsOf('(path.arcify (path.cubic [0 0] [0 50] [50 100] [100 100]))')).toContain('A')
	})

	it('leaves out points that add nothing', () => {
		expect(commandsOf('(path.cleanup (path.polyline [0 0] [50 0] [100 0] [100 0] [100 50]))')).toHaveLength(3)
	})

	it('is outlines that do not cross, of the same area', () => {
		const area = (source: string) => valueOf(`(path.area ${source})`) as number
		const bow = '(path.polygon [0 0] [100 100] [100 0] [0 100])'
		expect(area(`(path.normalizeWinding ${bow})`)).toBeCloseTo(5000, 3)
		expect(pathOf(`(path.normalizeWinding ${bow} "evenodd")`).curves.length).toBeGreaterThan(0)
	})

	it('fits into an area, by a mode', () => {
		const within = (rest: string) => valueOf(`(path.bounds (path.fitInto (path.rect [0 0] [10 20]) (rect [100 100] [100 100])${rest}))`)
		expect(within('')).toMatchObject({ origin: [125, 100], size: [50, 100] })
		expect(within(' "cover"')).toMatchObject({ origin: [100, 50], size: [100, 200] })
		expect(within(' "stretch"')).toMatchObject({ origin: [100, 100], size: [100, 100] })
		expect(within(' "contain" 0 0')).toMatchObject({ origin: [100, 100], size: [50, 100] })
	})

	it('has a middle', () => {
		expect(valueOf(`(path.centroid ${RECT})`)).toEqual([50, 50])
	})
})

describe('shapes of pave', () => {
	it('draws a curve toward one place', () => {
		expect(commandsOf('(path.quadratic [0 0] [50 100] [100 0])')).toHaveLength(2)
	})

	it('draws half a circle, closed or not', () => {
		expect(pathOf('(path.semicircle [0 0] [100 0])').curves[0]!.closed).toBe(true)
		expect(pathOf('(path.semicircle [0 0] [100 0] false)').curves[0]!.closed).toBe(false)
		expect(lengthOf('(path.semicircle [0 0] [100 0] false)')).toBeCloseTo(Math.PI * 50, 3)
	})
})

describe('where paths cross', () => {
	const A = '(path.rect [0 0] [100 100])'
	const B = '(path.rect [50 50] [100 100])'
	const C = '(path.rect [-50 25] [100 10])'
	const EIGHT = '(path.polygon [0 0] [100 100] [100 0] [0 100])'
	const placesOf = (source: string) =>
		(valueOf(source) as number[][]).map(([x, y]) => [Math.round(x!), Math.round(y!)]).sort(([a, b], [c, d]) => a! - c! || b! - d!)

	it('is the places two of them meet at', () => {
		expect(placesOf(`(path.intersections [${A} ${B}])`)).toEqual([[50, 100], [100, 50]])
	})

	it('is those of each pair, of as many as there are', () => {
		expect(placesOf(`(path.intersections [${A} ${B} ${C}])`)).toEqual([[0, 25], [0, 35], [50, 100], [100, 50]])
	})

	it('has none of where one crosses itself, unless that is asked for', () => {
		expect(placesOf(`(path.intersections ${EIGHT})`)).toEqual([])
		expect(placesOf(`(path.intersections ${EIGHT} true)`)).toEqual([[50, 50]])
		expect(placesOf(`(path.intersections [${EIGHT} ${A}] self: true)`)).toContainEqual([50, 50])
	})
})
