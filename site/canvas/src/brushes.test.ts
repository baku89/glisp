import { buildPrelude, type Env, type LetAST, print } from '@glisp/lang'
import { bounds } from 'pave/path/metrics'
import { bound, parse } from './program.testing'
import { describe, expect, it } from 'vitest'

import {
	arcStrip,
	belt,
	type Brush,
	brushed,
	type BrushContext,
	closable,
	type Closes,
	comesBack,
	dubinsChain,
	radial,
	spray,
	triangleStrip,
} from './brushes'
import { NO_PAINT, type Vec, withGraphics } from './graphics'
import { gripAt, SHAPE_ATTRIBUTES, sceneOf } from './scene'

const env: Env = withGraphics(buildPrelude())
const blank = parse('{[]}') as LetAST
const context: BrushContext = {
	paint: { ...NO_PAINT, fill: '#ff0000', stroke: '#0000ff' },
	shape: SHAPE_ATTRIBUTES,
	zoom: 1,
}

type Step = ['press' | 'drag' | 'move' | 'release', Vec]
const go = <S,>(brush: Brush<S>, steps: readonly Step[], seed = 3): S =>
	steps.reduce((state, [what, at]) => brush[what](state, at, context), brush.start(seed))
const click = (at: Vec): Step[] => [['press', at], ['release', at]]
const row = <S,>(brush: Brush<S>, state: S, final = true) => {
	const ast = brushed(blank, env, brush, state, context, final)
	return { ast, source: print(bound(ast)[0]?.[1] ?? blank), shapes: sceneOf(ast, env) }
}

describe('spray', () => {
	const stroke: Step[] = [['press', [0, 0]], ['drag', [20, 0]], ['drag', [40, 0]], ['drag', [41, 0]], ['release', [41, 0]]]

	it('is one row of a dab for each place, each its own color and size', () => {
		const { ast, shapes } = row(spray, go(spray, stroke))
		expect(bound(ast)).toHaveLength(1)
		expect(shapes).toHaveLength(3)
		expect(new Set(shapes.map(s => s.row)).size).toBe(1)
		expect(new Set(shapes.map(s => s.paint?.fill)).size).toBeGreaterThan(1)
	})

	it('comes to the same from the same seed, and otherwise from another', () => {
		const fills = (seed: number) => row(spray, go(spray, stroke, seed)).shapes.map(s => s.paint?.fill)
		expect(fills(3)).toEqual(fills(3))
		expect(fills(3)).not.toEqual(fills(4))
	})

	it('leaves the dabs there are as they are when there are more', () => {
		const few = row(spray, go(spray, stroke.slice(0, 2))).shapes
		const more = row(spray, go(spray, stroke)).shapes
		// What comes first in a vector is in front, so it is drawn last.
		expect(more.at(-1)?.paint?.fill).toBe(few.at(-1)?.paint?.fill)
	})

	it('stays within how far it says it reaches, all the way around', () => {
		const center: Vec = [500, 500]
		const points = Array.from({ length: 300 }, (): Vec => center)
		const state = { seed: 3, points }
		const reach = spray.reach!(context)
		const ast = brushed(blank, env, spray, state, context, true)
		const corners = sceneOf(ast, env).map(({ value }) => {
			const [[left, top], [right, bottom]] = bounds(value as never)
			return [left, top, right, bottom] as const
		})
		const out = corners.map(([l, t, r, b]) => Math.max(...[[l, t], [r, t], [l, b], [r, b]].map(([x, y]) => Math.hypot(x! - 500, y! - 500))))
		// The corners of a box around a dot are outside of the dot, by up to the part of it that is its radius.
		expect(Math.max(...out)).toBeLessThanOrEqual(reach * Math.SQRT2)
		const middles = corners.map(([l, t, r, b]) => Math.hypot((l + r) / 2 - 500, (t + b) / 2 - 500))
		expect(Math.max(...middles)).toBeLessThanOrEqual(SHAPE_ATTRIBUTES.sprayJitter + 1e-6)
		expect(Math.max(...middles)).toBeGreaterThan(SHAPE_ATTRIBUTES.sprayJitter * 0.9)
	})

	it('says it is done as it is let go of', () => {
		expect(spray.oneStroke).toBe(true)
		expect(arcStrip.oneStroke).toBeFalsy()
	})

	it('is nothing until it has been anywhere', () => {
		expect(row(spray, spray.start(1)).ast).toBe(blank)
	})
})

describe('arcStrip', () => {
	it('is a group of arcs, each through three places in a row, going on from the one before by what they have in common', () => {
		const state = go(arcStrip, [...click([0, 0]), ...click([50, 50]), ...click([100, 0]), ...click([150, 50])])
		const { source, shapes } = row(arcStrip, state)
		expect(source).toMatch(/^\[arc1 = .*\(path\.arcThrough \[0 0\] \[50 50\] \[100 0\]\).* arc2 = .*\(path\.arcThrough \S*arc1\/(?:path:\/)?through: \S*arc1\/(?:path:\/)?end: \[150 50\]\)/)
		expect(source).not.toContain('fill=')
		expect(shapes).toHaveLength(2)
	})

	it('goes on going through a place the arcs have in common, as it moves', () => {
		const state = go(arcStrip, [...click([0, 0]), ...click([50, 50]), ...click([100, 0]), ...click([150, 50])])
		const moved = parse(print(brushed(blank, env, arcStrip, state, context, true)).replace('[100 0]', '[100 20]'))
		const arcs = sceneOf(moved, env)
			.map(shape => shape.row)
			.sort()
			.map(row => gripAt(moved, env, row)!.handles.map(h => h.at))
		expect(arcs).toEqual([
			[[0, 0], [50, 50], [100, 20]],
			[[50, 50], [100, 20], [150, 50]],
		])
	})

	it('is a line while there are only two places, and not a mistake for three in a line', () => {
		expect(row(arcStrip, go(arcStrip, [...click([0, 0]), ...click([50, 0])])).shapes).toHaveLength(1)
		expect(row(arcStrip, go(arcStrip, [...click([0, 0]), ...click([50, 0]), ...click([100, 0])])).shapes).toHaveLength(1)
	})
})

describe('triangleStrip', () => {
	it('has a triangle for each place after the second, each mixed from the two colors', () => {
		const state = go(triangleStrip, [...click([0, 0]), ...click([50, 0]), ...click([0, 50]), ...click([50, 50])])
		const { ast, shapes } = row(triangleStrip, state)
		expect(bound(ast)).toHaveLength(1)
		expect(shapes).toHaveLength(2)
		expect(shapes[0]!.paint?.fill).not.toBe(shapes[1]!.paint?.fill)
	})

	it('is nothing with fewer than three', () => {
		expect(row(triangleStrip, go(triangleStrip, [...click([0, 0]), ...click([50, 0])])).ast).toBe(blank)
	})
})

describe('radial', () => {
	it('puts its center down first, and then a line out from it for each drag', () => {
		const state = go(radial, [
			...click([100, 100]),
			['press', [150, 100]],
			['drag', [200, 100]],
			['drag', [130, 100]],
			['release', [130, 100]],
		])
		expect(row(radial, state).source).toContain('(path.line [130 100] [200 100])')
	})

	it('keeps to its line, wherever the drag goes', () => {
		const state = go(radial, [...click([0, 0]), ['press', [100, 0]], ['drag', [150, 90]], ['release', [150, 90]]])
		expect(row(radial, state).source).toContain('(path.line [100 0] [150 0])')
	})

	it('moves the center by a drag of the first press', () => {
		const state = go(radial, [['press', [0, 0]], ['drag', [40, 40]], ['release', [40, 40]], ['press', [90, 40]], ['drag', [120, 40]], ['release', [120, 40]]])
		expect(row(radial, state).source).toContain('(path.line [90 40] [120 40])')
	})

	it('comes to a group of lines, each painted as a line is, and one row however many there are', () => {
		const pull = (from: Vec, to: Vec): Step[] => [['press', from], ['drag', to], ['release', to]]
		const state = go(radial, [...click([0, 0]), ...pull([10, 0], [50, 0]), ...pull([0, 10], [0, 50])])
		const { ast, shapes } = row(radial, state)
		expect(bound(ast)).toHaveLength(1)
		expect(shapes.map(({ row: at }) => at).sort()).toEqual(['binding:radial1/binding:line1', 'binding:radial1/binding:line2'])
		expect(shapes.every(({ paint }) => paint?.fill === 'none')).toBe(true)
	})

	it('has no style with no color for its line, to be seen as what has none is', () => {
		const state = go(radial, [...click([0, 0]), ['press', [10, 0]], ['drag', [50, 0]], ['release', [50, 0]]])
		const none = brushed(blank, env, radial, state, { ...context, paint: NO_PAINT }, true)
		expect(print(bound(none)[0]![1])).toBe('[line1 = (path.line [10 0] [50 0])]')
	})

	it('leaves out a press that went nowhere', () => {
		const state = go(radial, [...click([0, 0]), ...click([50, 0])])
		expect(row(radial, state).ast).toBe(blank)
	})

	it('shows the way it would go', () => {
		const state = go(radial, [...click([0, 0]), ['move', [0, 10]]])
		expect(radial.guides(state, context).points).toEqual([[0, 0]])
		expect(radial.guides(state, context).lines).toHaveLength(1)
	})
})

describe('a brush that comes back to where it began', () => {
	// All that one says of it: where it began, and what it is written as, come back there.
	interface Loop extends Closes {
		readonly places: readonly Vec[]
	}
	const loop = (byClick: boolean): Brush<Loop> =>
		closable<Loop>(
			{
				kind: 'loop',
				painted: 'line',
				start: () => ({ places: [] }),
				press: (state, at) => ({ ...state, places: [...state.places, at] }),
				drag: (state, at) => ({ ...state, places: [...state.places.slice(0, -1), at] }),
				move: state => state,
				release: state => state,
				source: (state, _, final) =>
					state.places.length < 2 ? null : `(${comesBack(state, final) ? 'path.polygon' : 'path.polyline'} ${state.places.map(([x, y]) => `[${x} ${y}]`).join(' ')})`,
				guides: ({ places }) => ({ points: places }),
			},
			{ begins: ({ places }) => (places.length >= 3 ? places[0]! : null), byClick }
		)
	const down: Step[] = [...click([0, 0]), ...click([100, 0]), ...click([100, 100])]

	it('says where it would close, of a pointer near enough on screen, once there is enough to close', () => {
		const brush = loop(false)
		expect(brush.closing!(go(brush, down), [5, 5], context)).toEqual([0, 0])
		expect(brush.closing!(go(brush, down), [5, 5], { ...context, zoom: 10 })).toBeNull()
		expect(brush.closing!(go(brush, down), [40, 40], context)).toBeNull()
		expect(brush.closing!(go(brush, down.slice(0, 4)), [0, 0], context)).toBeNull()
	})

	it('is shown closed while the pointer is there, and is closed by a press, which is the end of it', () => {
		const brush = loop(false)
		const over = go(brush, [...down, ['move', [2, 2]]])
		expect(row(brush, over, false).source).toContain('(path.polygon [0 0] [100 0] [100 100])')
		expect(row(brush, over, true).source).toContain('(path.polyline ')
		expect(brush.done!(over)).toBe(false)
		const closed = go(brush, [...down, ['press', [2, 2]]])
		// Nothing more is put down: the press only closes it.
		expect(closed.places).toHaveLength(3)
		expect(brush.done!(closed)).toBe(true)
		expect(row(brush, closed, true).source).toContain('(path.polygon [0 0] [100 0] [100 100])')
		// Closed, there is no more to it, whatever the pointer does.
		expect(go(brush, [...down, ['press', [2, 2]], ['drag', [50, 50]], ['release', [50, 50]], ['move', [0, 0]]])).toEqual(closed)
	})

	it('closes only when let go of there, where a press there is something else as well', () => {
		const brush = loop(true)
		// The press is what it is otherwise, here one more place, until it is let go of.
		const pressed = go(brush, [...down, ['press', [2, 2]]])
		expect(brush.done!(pressed)).toBe(false)
		expect(brush.done!(go(brush, [...down, ...click([2, 2])]))).toBe(true)
		// Pulled away, it is only that other thing.
		const pulled = go(brush, [...down, ['press', [2, 2]], ['drag', [3, 3]], ['drag', [60, 60]], ['release', [60, 60]]])
		expect(brush.done!(pulled)).toBe(false)
		expect(pulled.places.at(-1)).toEqual([60, 60])
	})
})

describe('dubinsChain', () => {
	const pull = (from: Vec, to: Vec): Step[] => [['press', from], ['drag', to], ['release', to]]

	it('goes the way it was pulled, and turns as tightly as it was pulled far', () => {
		const state = go(dubinsChain, [...pull([0, 0], [50, 0]), ...pull([200, 100], [200, 130])])
		const { source, shapes } = row(dubinsChain, state)
		expect(source).toContain('[[[0 0] 0 50] [[200 100] 90 30]]')
		expect(shapes).toHaveLength(1)
		expect((shapes[0]!.value as { curves: unknown[] }).curves.length).toBeGreaterThan(0)
	})

	it('has what the tool says for a click, and goes on the way it came', () => {
		const state = go(dubinsChain, [...click([0, 0]), ...click([100, 100])])
		const { source } = row(dubinsChain, state)
		expect(source).toContain(`[[[0 0] 0] [[100 100] 45]] ${SHAPE_ATTRIBUTES.dubinsRadius})`)
	})

	it('has a click go on as tightly as the last that was pulled', () => {
		const state = go(dubinsChain, [...pull([0, 0], [50, 0]), ...click([100, 0])])
		expect(row(dubinsChain, state).source).toContain('[[100 0] 0 50]')
	})

	it('takes a press that hardly moved for a click', () => {
		const state = go(dubinsChain, [...click([0, 0]), ...pull([100, 0], [101, 1])])
		expect(row(dubinsChain, state).source).toContain('[[[0 0] 0] [[100 0] 0]]')
	})

	it('has an arrow at the end of each direction, as far out as it turns', () => {
		const state = go(dubinsChain, pull([0, 0], [0, 50]))
		const { arrows, points } = dubinsChain.guides(state, context)
		expect(points).toEqual([[0, 0]])
		expect(arrows).toHaveLength(1)
		expect(arrows![0]!.at[0]).toBeCloseTo(0)
		expect(arrows![0]!.at[1]).toBeCloseTo(50)
		expect(arrows![0]!.angle).toBeCloseTo(90)
	})

	it('takes hold of an arrow again, rather than putting down another', () => {
		const state = go(dubinsChain, [...pull([0, 0], [50, 0]), ...pull([200, 0], [250, 0]), ...pull([50, 0], [0, 80])])
		expect(state.stops).toHaveLength(2)
		expect(state.stops[0]).toEqual({ at: [0, 0], angle: 90, radius: 80 })
	})

	it('moves a place by taking hold of it, going the way it was', () => {
		const state = go(dubinsChain, [...pull([0, 0], [50, 0]), ...pull([200, 0], [250, 0]), ...pull([200, 0], [210, 40])])
		expect(state.stops).toHaveLength(2)
		expect(state.stops[1]).toEqual({ at: [210, 40], angle: 0, radius: 50 })
	})

	it('takes hold of what is near enough on screen, at any zoom', () => {
		const zoomed = { ...context, zoom: 10 }
		const first = dubinsChain.press(dubinsChain.start(0), [0, 0], zoomed)
		const near = dubinsChain.press(dubinsChain.release(first, [0, 0], zoomed), [0.5, 0], zoomed)
		expect(near.stops).toHaveLength(1)
		const far = dubinsChain.press(dubinsChain.release(first, [0, 0], zoomed), [5, 5], zoomed)
		expect(far.stops).toHaveLength(2)
	})

	describe('coming back to where it began', () => {
		const down: Step[] = [...pull([0, 0], [50, 0]), ...pull([200, 100], [200, 150])]

		it('says so of a pointer on the first place, once there is somewhere to come back from', () => {
			expect(dubinsChain.closing!(go(dubinsChain, down), [3, -2], context)).toEqual([0, 0])
			expect(dubinsChain.closing!(go(dubinsChain, down), [30, 30], context)).toBeNull()
			// The end of its arrow is taken hold of before it, and the last place is only a place.
			expect(dubinsChain.closing!(go(dubinsChain, down), [50, 0], context)).toBeNull()
			expect(dubinsChain.closing!(go(dubinsChain, down), [200, 100], context)).toBeNull()
			expect(dubinsChain.closing!(go(dubinsChain, pull([0, 0], [50, 0])), [0, 0], context)).toBeNull()
		})

		it('ends there, going the way it set out, when it is pressed and let go of', () => {
			const state = go(dubinsChain, [...down, ...click([2, 1])])
			// Only the two that were put down: where it began is gone on to, in what is written.
			expect(state.stops).toHaveLength(2)
			expect(dubinsChain.done!(state)).toBe(true)
			expect(row(dubinsChain, state).source).toContain('[[[0 0] 0 50] [[200 100] 90 50] [[0 0] 0 50]]')
			expect(dubinsChain.closing!(state, [0, 0], context)).toBeNull()
		})

		it('is shown gone on to there, while the pointer is on it', () => {
			const on = go(dubinsChain, [...down, ['move', [1, 1]]])
			expect(row(dubinsChain, on, false).source).toContain('[[[0 0] 0 50] [[200 100] 90 50] [[0 0] 0 50]]')
			expect(row(dubinsChain, on, true).source).toContain('[[[0 0] 0 50] [[200 100] 90 50]]')
			const off = go(dubinsChain, [...down, ['move', [1, 1]], ['move', [80, 80]]])
			expect(row(dubinsChain, off, false).source).toContain('[[[0 0] 0 50] [[200 100] 90 50]]')
		})

		it('is only moved, pulled from there, as any other place is', () => {
			const state = go(dubinsChain, [...down, ...pull([0, 0], [20, 30])])
			expect(state.stops).toHaveLength(2)
			expect(state.stops[0]!.at).toEqual([20, 30])
			expect(dubinsChain.done!(state)).toBe(false)
		})
	})

	it('says to leave what it drew selected', () => {
		expect(dubinsChain.selectedAfter).toBe(true)
		expect(spray.selectedAfter).toBeFalsy()
	})

	it('turns on the way to a stop as tightly as that stop says, not the one it left', () => {
		const path = (first: number, second: number) =>
			JSON.stringify(
				sceneOf(parse(`{[a = (path.dubinsChain [[[0 0] 0 ${first}] [[0 200] 180 ${second}]] 20)]}`), env)[0]!.value
			)
		expect(path(30, 40)).not.toBe(path(30, 90))
		expect(path(30, 40)).toBe(path(90, 40))
	})

	it('is nothing with one place', () => {
		expect(row(dubinsChain, go(dubinsChain, click([0, 0]))).ast).toBe(blank)
	})
})

describe('belt', () => {
	const pull = (from: Vec, to: Vec): Step[] => [['press', from], ['drag', to], ['release', to]]

	it('is a circle for each press, as large as it was pulled out, and a corner where it was only clicked', () => {
		const state = go(belt, [...pull([0, 0], [0, -30]), ...click([200, 0]), ...pull([200, 200], [200, 220])])
		const { source, shapes } = row(belt, state)
		expect(source).toContain('(path.belt [[[0 0] 30 true] [[200 0] 0 true] [[200 200] 20 ')
		expect(source).toContain('] false)')
		expect(shapes).toHaveLength(1)
	})

	it('goes around a circle by the side of it that was pulled out, of the line it comes along', () => {
		// Going right, on a canvas that goes down: pulled up is to the left, which is clockwise.
		const wayOf = (to: Vec) => row(belt, go(belt, [...click([0, 0]), ...pull([100, 0], to), ...click([200, 0])])).source
		expect(wayOf([100, -20])).toContain('[[100 0] 20 true]')
		expect(wayOf([100, 20])).toContain('[[100 0] 20 false]')
	})

	it('goes around the first by the side that was pulled out, of the line it leaves along', () => {
		const wayOf = (to: Vec) => row(belt, go(belt, [...pull([0, 0], to), ...click([100, 0])])).source
		expect(wayOf([0, -20])).toContain('[[0 0] 20 true]')
		expect(wayOf([0, 20])).toContain('[[0 0] 20 false]')
	})

	it('touches each circle on the side it was pulled out to', () => {
		const state = go(belt, [...click([0, 0]), ...pull([100, 0], [100, -20]), ...click([200, 0])])
		const [, top] = bounds(row(belt, state).shapes[0]!.value as never)[0]
		expect(top).toBeCloseTo(-20)
	})

	it('goes on to where the pointer is, until it is done', () => {
		const state = go(belt, [...pull([0, 0], [0, -30]), ['move', [100, 50]]])
		expect(row(belt, state, false).source).toContain('[[100 50] 0 true]] false)')
		expect(row(belt, state).ast).toBe(blank)
	})

	it('is shown as it would be, come back around, while the pointer is on where it began', () => {
		const down: Step[] = [...pull([0, 0], [0, -30]), ...pull([200, 0], [200, -20]), ...click([100, 150])]
		expect(belt.closing!(go(belt, down), [3, 3], context)).toEqual([0, 0])
		expect(belt.closing!(go(belt, down), [30, 30], context)).toBeNull()
		// With only one more down, there is nothing to come back around.
		expect(belt.closing!(go(belt, pull([0, 0], [0, -30])), [0, 0], context)).toBeNull()
		const on = go(belt, [...down, ['move', [0, 0]]])
		expect(row(belt, on, false).source).toContain('[[[0 0] 30 true] [[200 0] 20 true] [[100 150] 0 true]] true)')
		// Off it again, it goes on to where the pointer is, as it did.
		const off = go(belt, [...down, ['move', [0, 0]], ['move', [50, 80]]])
		expect(row(belt, off, false).source).toContain('[[50 80] 0 ')
		expect(row(belt, off, false).source).toContain('] false)')
		// Ended there without a press, it is as open as it was.
		expect(row(belt, on, true).source).toContain('] false)')
		expect(belt.done!(on)).toBe(false)
	})

	it('comes back around to the first where that is pressed, and that is all of it', () => {
		const open = go(belt, [...pull([0, 0], [0, -30]), ...pull([200, 0], [200, -20]), ...click([100, 150])])
		expect(belt.done!(open)).toBe(false)
		const closed = go(belt, [...pull([0, 0], [0, -30]), ...pull([200, 0], [200, -20]), ...click([100, 150]), ...click([2, 2])])
		expect(belt.done!(closed)).toBe(true)
		const { source } = row(belt, closed)
		expect(source).toContain('] true)')
		// Only the three that were put down: where it began is not one more.
		expect(source.match(/\] \d+ (true|false)\]/g)).toHaveLength(3)
	})

	it('shows the circles there are, to go by', () => {
		const state = go(belt, [...pull([0, 0], [0, -30]), ...click([100, 0])])
		expect(belt.guides(state, context)).toEqual({ points: [[0, 0], [100, 0]], circles: [{ center: [0, 0], radius: 30 }] })
	})
})

describe('what a brush has drawn', () => {
	const gripOf = (source: string) => gripAt(parse(`{[a = ${source}]}`), env, 'binding:a')!

	it('takes a belt by the center and the radius of each circle, and turns it the other way around', () => {
		const grip = gripOf('(path.belt [[[0 0] 30 true] [[100 0] 20 false]] true)')
		expect(grip.handles.map(({ kind }) => kind)).toEqual(['arrow', 'button', 'point', 'arrow', 'button', 'point'])
		const [radius, way, center] = grip.handles
		expect(radius!.to([50, 0], [30, 0])).toEqual([{ route: [0], value: [[[0, 0], 50, true], [[100, 0], 20, false]] }])
		expect(way!.to(way!.at!, way!.at!)).toEqual([{ route: [0], value: [[[0, 0], 30, false], [[100, 0], 20, false]] }])
		expect(center!.to([5, 5], [0, 0])).toEqual([{ route: [0], value: [[[5, 5], 30, true], [[100, 0], 20, false]] }])
		expect(grip.move!([1, 1])).toEqual([{ route: [0], value: [[[1, 1], 30, true], [[101, 1], 20, false]] }])
		expect(grip.guides).toHaveLength(2)
	})

	it('can be taken hold of at its places, and moved as a whole', () => {
		const grip = gripOf('(triangleStrip [[0 0] [50 50] [100 0]] 3 "#ff0000" "#0000ff")')
		expect(grip.handles.map(handle => handle.at)).toEqual([[0, 0], [50, 50], [100, 0]])
		expect(grip.move!([1, 2])).toEqual([{ route: [0], value: [[1, 2], [51, 52], [101, 2]] }])
		expect(grip.handles[1]!.to([9, 9], [50, 50])).toEqual([{ route: [0], value: [[0, 0], [9, 9], [100, 0]] }])
	})

	it('moves a spray as a whole, with no handle for each of its places', () => {
		const grip = gripOf('(spray [[0 0] [10 0]] 3 5 20 40 "#ff0000" "#0000ff")')
		expect(grip.handles).toEqual([])
		expect(grip.move!([1, 1])).toEqual([{ route: [0], value: [[1, 1], [11, 1]] }])
	})

	it('moves a stop of a Dubins path, going the way it was going', () => {
		const grip = gripOf('(path.dubinsChain [[[0 0] 90] [[100 0] 45 30]] 20)')
		const place = grip.handles.filter(handle => handle.kind === 'point')[1]!
		expect(place.to([5, 5], [100, 0])).toEqual([{ route: [0], value: [[[0, 0], 90], [[5, 5], 45, 30]] }])
		expect(grip.move!([1, 1])).toEqual([{ route: [0], value: [[[1, 1], 90], [[101, 1], 45, 30]] }])
	})

	it('turns a Dubins path by the end of a line that says which way, and how tightly', () => {
		const grip = gripOf('(path.dubinsChain [[[0 0] 0] [[100 0] 90 30]] 20)')
		const tips = grip.handles.filter(handle => handle.kind === 'direction')
		// One that says nothing goes by what the whole does, and the other by its own.
		expect(tips.map(tip => tip.at)).toEqual([[20, 0], [expect.closeTo(100), expect.closeTo(30)]])
		expect(tips[0]!.pivot).toEqual([0, 0])
		expect(grip.guides).toHaveLength(2)
		const [{ value }] = tips[0]!.to([0, 50], [20, 0]) as [{ value: [number[], number, number][] }]
		expect(value[0]![0][0]).toBe(0)
		expect(value[0]![1]).toBeCloseTo(90)
		expect(value[0]![2]).toBeCloseTo(50)
		expect(value[1]).toEqual([[100, 0], 90, 30])
	})
})
