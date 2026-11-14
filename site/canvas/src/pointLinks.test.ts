import { buildPrelude, type Env, expand, type LetAST, print } from '@glisp/lang'
import { describe, expect, it } from 'vitest'

import { type Vec, withGraphics } from './graphics'
import { parse } from './program.testing'
import { alignedByReference, alignedPartsByReference, alignmentsNear, changed, nearestCallOf, withGripsOfParts, gripOfPointsOrNot, gripOfRows, type PartsOfRow, withBoxHandles, withBoxOfParts, cornersInOrder, drawnFrom, drawnOnto, gripAt, nearestSnap, pulledOnto, sceneOf, snappableIn, snapPointsOf, valueOfRow } from './scene'
import { reach, withSlotCommand } from '@glisp/tweeq/rowsClipboard'
import { rewritesOf } from '@glisp/tweeq/structure'

const env: Env = withGraphics(buildPrelude())

/** Two lines between the corners of a polygon, crossing, and a point written out as a point. */
const SOURCE = `{main = [
  point1 = ^point [575 -776.4]
  line2 = (style (path.line ../../polygon1/path:/points:/3 ../../polygon1/path:/points:/1) {stroke: "#000000"})
  line1 = (style (path.line ../../polygon1/path:/points:/0 ../../polygon1/path:/points:/2) {stroke: "#000000"})
  polygon1 = (style (path.polygon [441.3 -959.3] [416.4 -588.6] [696.4 -610.4] [746.7 -979.8]) {fill: "#ffffff" stroke: "#000000"})
]}`
const ROW = 'binding:point1'

const lineOf = (ast: ReturnType<typeof parse>) => print(ast).split('\n').find(line => line.includes('point1 ='))!

describe('a point written out, let go on what it snapped to', () => {
	const root = parse(SOURCE)
	const snaps = snapPointsOf(root, env, sceneOf(root, env))
	const handle = gripAt(root, env, ROW)!.handles.find(({ place }) => place === 'self')!

	it('goes by where two lines cross, staying a point, with each end of each line as a whole', () => {
		const crossing = snaps.find(({ label }) => label === 'intersection')!
		const next = pulledOnto(root, root, env, ROW, handle, crossing)!
		expect(next).not.toBeNull()
		expect(lineOf(next)).toContain('^point (line.intersection (line.fromPoints')
		expect(lineOf(next)).toContain('line1/path:/start:')
		const [x, y] = valueOfRow(next, env, ROW) as number[]
		expect(Math.hypot(x! - crossing.at[0], y! - crossing.at[1])).toBeLessThan(1e-6)
	})

	it('goes by a corner of something else, staying a point', () => {
		const corner = snaps.find(({ target }) => target !== null && target.includes('polygon1'))!
		const next = pulledOnto(root, root, env, ROW, handle, corner)!
		expect(lineOf(next)).toMatch(/\^point \S*polygon1/)
	})

	it('stays where it is, moved, when the polygon moves, as it refers to the crossing', () => {
		const crossing = snaps.find(({ label }) => label === 'intersection')!
		const linked = pulledOnto(root, root, env, ROW, handle, crossing)!
		const moved = parse(print(linked).replace('[441.3 -959.3]', '[341.3 -959.3]'))
		const [x] = valueOfRow(moved, env, ROW) as number[]
		expect(x).not.toBeCloseTo(crossing.at[0], 3)
	})
})

describe('a point cast as one, that refers to something by a path', () => {
	const SOURCE = `{main = [
  point1 = ^point (vec2.lerp ../../line1/path:/start: ../../line1/path:/end: 0.5)
  line1 = (style (path.line [523 -895] [747 -1292]) {stroke: "#32db86" width: 11})
]}`

	it('goes a step on to where it is, the path going up from inside the cast', () => {
		const next = withSlotCommand(parse(SOURCE), env, [ROW], 'step')!
		expect(lineOf(next)).toContain('point1 = ^point [635 -1093.5]')
	})

	it('and all the way, as well', () => {
		const next = withSlotCommand(parse(SOURCE), env, [ROW], 'all')!
		expect(lineOf(next)).toContain('point1 = ^point [635 -1093.5]')
	})
})

describe('an edge lined up with a point that is worked out', () => {
	it('refers to it when let go of where it already was, with its own corner a reference too', () => {
		const root = parse('{main = [rect1 = (style (path.rect ../../reflect1/point: [99.4 89.1]) {fill: "#ffffff"}) reflect1 = (vec2.reflect [-49.7 23.1] (line.vertical ../../axes1/origin:)) axes1 = (axes @[0 0])]}')
		const right = gripAt(root, env, 'binding:rect1')!.handles.find(h => h.name === 'right')!
		const points = snapPointsOf(root, env, snappableIn(root, env), new Set(['binding:rect1']))
		const snap = nearestSnap([...points, ...alignmentsNear(points, right.at!, 3)], right.at!, 3)!
		const next = pulledOnto(root, root, env, 'binding:rect1', right, snap)!
		expect(print(next)).toContain('(path.rect ../../reflect1/point: [(- (first reflect1) (first ../../../origin:)) 89.1])')
		// Symmetric across the axis: the input moved, the right edge is still its image.
		const moved = parse(print(next).replace('[-49.7 23.1]', '[-80 23.1]'))
		expect(gripAt(moved, env, 'binding:rect1')!.handles.find(h => h.name === 'right')!.at![0]).toBeCloseTo(80)
	})

	it('refers to its number as its first, as there is nothing written to go in to', () => {
		for (const q of ['^point [700 100]', '(vec2.reflect ../r/origin: (line.vertical [400 0]))']) {
			const root = parse(`{main = [r = (path.rect [100 100] [200 100]) q = ${q}]}`)
			const right = gripAt(root, env, 'binding:r')!.handles.find(h => h.name === 'right')!
			const points = snapPointsOf(root, env, snappableIn(root, env), new Set(['binding:r']))
			const snap = nearestSnap([...points, ...alignmentsNear(points, [701, 150], 3)], [701, 150], 3)!
			const dragged = changed(root, env, 'binding:r', right.to([700, 150], right.at!)).ast!
			const next = pulledOnto(dragged, root, env, 'binding:r', right, snap)!
			expect(print(next), q).toContain('r = (path.rect [100 100] [(- (first q) ../../origin:/0) 100])')
			// And it goes on being there, as the point moves: a line across from the rect's corner, further off.
			const moved = parse(print(next).replace('[400 0]', '[500 0]').replace('[700 100]', '[900 100]'))
			expect(gripAt(moved, env, 'binding:r')!.handles.find(h => h.name === 'right')!.at![0]).toBeCloseTo(900)
		}
	})
})

describe('a box drawn between a point and its image, either way', () => {
	it('goes from what is up and left, and as far as the other, whichever it starts on', () => {
		const root = parse('{main = [reflect1 = (vec2.reflect [-50 20] (line.vertical ../../axes1/origin:)) axes1 = (axes @[0 0])]}') as LetAST
		const points = snapPointsOf(root, env, snappableIn(root, env))
		const near = (at: Vec) => nearestSnap([...points, ...alignmentsNear(points, at, 3)], at, 3)!
		for (const [from, to] of [[[50, 20], [-50, 120]], [[50, 120], [-50, 20]], [[-50, 20], [50, 120]]] as [Vec, Vec][]) {
			const [start, end] = [near(from), near(to)]
			const { from: begin, to: until } = cornersInOrder({ at: start.at, snap: start }, { at: end.at, snap: end })
			const started = drawnFrom(root, env, 'rect1', 'rect', begin.snap!, until.at, false, 1)
			const ended = drawnOnto(started, env, 'binding:rect1', until.snap!, 1.5)!
			expect(print(ended), JSON.stringify([from, to])).toMatch(/rect1 = \(path\.rect \S.* \[\(- \(first reflect1\) .*\) 100\]\)/)
			// Its right goes on being the image of its left, as that moves.
			const moved = parse(print(ended).replace('[-50 20]', '[-80 20]'))
			expect(gripAt(moved, env, 'binding:rect1')!.handles.find(h => h.name === 'right')!.at![0], JSON.stringify([from, to])).toBeCloseTo(80)
		}
	})
})

describe('points in a box squashed flat', () => {
	const ROWS = ['binding:a', 'binding:b', 'binding:c']
	const POINTS = '{main = [a = ^point [10 0] b = ^point [40 (+ 1 49)] c = ^point [25 80]]}'
	/** The box of all three, its side at `side` pulled to `to`. */
	const squashed = (side: Vec, to: Vec, symmetric = false) => {
		const root = parse(POINTS)
		const { grip, rowOf } = withBoxHandles(gripOfRows(root, env, ROWS), sceneOf(root, env), ROWS)!
		const at = grip.handles.findIndex(({ name, at }) => name === 'box' && at?.[0] === side[0] && at?.[1] === side[1])
		const handle = grip.handles[at]!
		return { root, next: changed(root, env, rowOf[at]!, handle.to(to, handle.at!, { symmetric })).ast! }
	}

	it('lines them up, as far as the side that stays, however far past it the other is pulled', () => {
		expect(print(squashed([40, 40], [10, 40]).next)).toBe('{main = [a = ^point [10 0] b = ^point [10 (+ 1 49)] c = ^point [10 80]]}')
		expect(print(squashed([40, 40], [-20, 40]).next)).toBe('{main = [a = ^point [10 0] b = ^point [10 (+ 1 49)] c = ^point [10 80]]}')
	})

	it('has each of them refer to the one that stayed, that way only', () => {
		const { root, next } = squashed([40, 40], [10, 40])
		expect(print(alignedByReference(next, root, env, ROWS)!)).toBe(
			'{main = [a = ^point [10 0] b = ^point [(first a) (+ 1 49)] c = ^point [(first a) 80]]}'
		)
	})

	it('does so going down too', () => {
		const { root, next } = squashed([25, 0], [25, 80])
		expect(print(alignedByReference(next, root, env, ROWS)!)).toBe(
			'{main = [a = ^point [10 (last c)] b = ^point [40 (last c)] c = ^point [25 80]]}'
		)
	})

	it('has nothing to refer to where none stayed, or where they are not lined up', () => {
		const { root } = squashed([40, 40], [10, 40])
		expect(alignedByReference(root, root, env, ROWS)).toBeNull()
		const middle = squashed([40, 40], [10, 40], true)
		// What was in the middle stays, and so it is what the rest go by.
		expect(print(alignedByReference(middle.next, middle.root, env, ROWS)!)).toContain('a = ^point [(first c) 0]')
	})
})

describe('points chosen with the tool that goes by them, in a box squashed flat', () => {
	/** The box of what is `chosen`, its right side pulled to past its left. */
	const squashed = (source: string, chosen: readonly PartsOfRow[]) => {
		const root = parse(source)
		const rows = chosen.map(({ row }) => row)
		const { grip, rowOf, around } = withBoxOfParts(gripOfPointsOrNot(gripOfRows(root, env, rows), true), chosen)!
		const [[left, top], [right, bottom]] = around!
		const at = grip.handles.findIndex(({ name, across, at }) => name === 'box' && across && at?.[0] === right && at?.[1] === (top + bottom) / 2)
		const handle = grip.handles[at]!
		return { root, next: changed(root, env, rowOf[at]!, handle.to([left - 5, (top + bottom) / 2], handle.at!)).ast! }
	}
	const LINE_AND_CIRCLE = '{main = [a = (path.line [10 0] [40 50]) b = (path.circle [25 80] 5)]}'
	const ENDS_AND_CENTER = [
		{ row: 'binding:a', parts: ['arg0', 'arg1'] },
		{ row: 'binding:b', parts: ['arg0'] },
	]

	it('lines them up as far as the side that stays', () => {
		expect(print(squashed(LINE_AND_CIRCLE, ENDS_AND_CENTER).next)).toBe('{main = [a = (path.line [10 0] [10 50]) b = (path.circle [10 80] 5)]}')
	})

	it('has each refer to the one that stayed, wherever it is, that way only', () => {
		const { root, next } = squashed(LINE_AND_CIRCLE, ENDS_AND_CENTER)
		expect(print(alignedPartsByReference(next, root, env, ENDS_AND_CENTER)!)).toBe(
			'{main = [a = (path.line [10 0] [../start:/0 50]) b = (path.circle [../../a/start:/0 80] 5)]}'
		)
	})

	it('keeps what says the other way with more than a number', () => {
		const source = '{main = [a = (path.line [10 0] [40 (+ 1 49)]) r = (path.rect [25 80] [10 10])]}'
		const chosen = [
			{ row: 'binding:a', parts: ['arg0', 'arg1'] },
			{ row: 'binding:r', parts: ['arg0'] },
		]
		const { root, next } = squashed(source, chosen)
		expect(print(alignedPartsByReference(next, root, env, chosen)!)).toBe(
			// A rect's origin moved by itself keeps its other corner where it was, as it does when pulled.
			'{main = [a = (path.line [10 0] [../start:/0 (+ 1 49)]) r = (path.rect [../../a/start:/0 80] [25 10])]}'
		)
	})

	it('lines up the points of a path written as data, which has nothing in it to refer by', () => {
		const chosen = [{ row: 'binding:d', parts: ['0:0', '0:1', '0:2'] }]
		const { root, next } = squashed('{main = [d = (path.d "M10 0 L40 50 L25 80")]}', chosen)
		expect(print(next)).toBe('{main = [d = (path.d "M 10,0 L 10,50 L 10,80")]}')
		expect(alignedPartsByReference(next, root, env, chosen)).toBeNull()
	})
})

describe('what is picked out of what is taken hold of', () => {
	const root = parse(`{main = [
  corner = [10 20]
  box = (path.rect (vec2.offset ../../corner [5 5]) [30 40])
]}`)
	const held = gripOfRows(root, env, ['binding:box'])!

	it('is taken by its own handles, where it is a call that has them, in place of what was there', () => {
		const picked = withGripsOfParts(held, root, env, ['binding:box/arg0'])!
		const rowed = picked.grip.handles.map((handle, i) => ({ handle, row: picked.rowOf[i]! }))
		expect(rowed.filter(({ row }) => row === 'binding:box/arg0').map(({ handle }) => handle.name)).toContain('offset')
		// What the box had where the offset point is gives way to it.
		const there = rowed.filter(({ handle }) => handle.at?.[0] === 15 && handle.at[1] === 25)
		expect(new Set(there.map(({ row }) => row))).toEqual(new Set(['binding:box/arg0']))
		expect(picked.rowOf).toHaveLength(picked.grip.handles.length)
	})

	it('is as it was for what is written out, which has no handles of its own', () => {
		expect(withGripsOfParts(held, root, env, ['binding:box/arg1'])).toBe(held)
		expect(withGripsOfParts(held, root, env, [])).toBe(held)
	})
})

describe('what the cursor is in, in the code', () => {
	const root = parse(`{main = [
  corner = [10 20]
  box = (path.rect (vec2.offset ../../corner [5 5]) [30 40])
]}`)

	it('is the nearest call it is in', () => {
		expect(nearestCallOf(root, env, 'binding:box/arg0/arg1/0')).toBe('binding:box/arg0')
		expect(nearestCallOf(root, env, 'binding:box/arg1/0')).toBe('binding:box')
		expect(nearestCallOf(root, env, 'binding:box')).toBe('binding:box')
	})

	it('is the row it is in, where it is in no call', () => {
		expect(nearestCallOf(root, env, 'binding:corner/0')).toBe('binding:corner')
	})
})

describe('an arc through places that it refers to', () => {
	// Its ends are those of a line, and what it goes through is as far across as the origin.
	const root = parse(`{main = [
  arc1 = (path.arcThrough ../line1/start: [../../axes1/origin:/0 -50] ../line1/end:)
  line1 = (path.line [-40 0] [40 0])
  axes1 = (axes @[0 0])
]}`)
	const slot = reach(root, env, 'binding:arc1')!.chain.at(-1)!

	it('steps to the arc about its center, each place being what it comes to from within the call', () => {
		expect(print(expand(slot.ast, slot.env))).toMatch(/^\(path\.arc \[0 -9\S*\] 41\S* /)
	})

	it('has other ways to be written, and finding them does not throw', () => {
		expect(() => rewritesOf(slot.ast, slot.env)).not.toThrow()
	})

	it('has no next rung, rather than throwing, where a place comes to nothing', () => {
		const broken = parse('{main = [arc1 = (path.arcThrough ../nothing/start: [0 -50] [40 0])]}')
		const at = reach(broken, env, 'binding:arc1')!.chain.at(-1)!
		expect(() => expand(at.ast, at.env)).not.toThrow()
	})
})
