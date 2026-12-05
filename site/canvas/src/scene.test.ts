import {
	type AST,
	buildPrelude,
	type Env,
	evaluate,
	expandLadder,
	type LetAST,
	
	print,
	solve,
	toAst,
} from '@glisp/lang'
import { bound, parse } from './program.testing'
import {
	extractedAt,
	inspectRows,
	isMixed,
	merged,
	withValuesAt,
} from '@glisp/tweeq/multiRows'
import { capitalCase, enumIconsOf, inspectionOf, isSizeInput, isTranslatable, titleOf, viewOf } from '@glisp/tweeq/structure'
import { withSlotCommand } from '@glisp/tweeq/rowsClipboard'
import { describe, expect, it } from 'vitest'

import {
	type Change,
	iconOfPath,
	isPath,
	LINE_CAPS,
	LINE_JOINS,
	lineCapType,
	lineJoinType,
	PathValue,
	type Vec,
	withGraphics,
	NO_PAINT,
	type Paint,
	POINT_ICON,
} from './graphics'
import {
	type Anchor,
	changed,
	dOfAnchors,
	dragStep,
	drawn,
	drawnFrom,
	gripAt,
	hasInside,
	type Shape,
	linked,
	nameFor,
	axesThrough,
	axesCrossing,
	alignmentsNear,
	gripOfRows,
	withGuideHandles,
	isDirectlyIn,
	numbersChanged,
	nearestSnap,
	lineSnappedTo,
	withAcquired,
	withOneAcquired,
	acquirableAt,
	alongSnapped,
	movedOnto,
	pulledOnto,
	valueOfRow,
	drawnOnto,
	drawnThrough,
	paintedRow,
	closingPulled,
	penGuided,
	penned,
	placeOnRow,
	dimensionAt,
	readoutOf,
	roundedChanges,
	roundedTo,
	rowsChanged,
	rowsWithin,
	hiddenShapesOf,
	paintAt,
	sceneOf,
	snappableIn,
	snapPointsOf,
	snapsInView,
	referredOnto,
	lineNear,
	withPaint,
	withPaintOfRows,
	writtenAsNow,
} from './scene'

const env: Env = withGraphics(buildPrelude())
const scene = (src: string) =>
	sceneOf(parse(src), env).map(({ row, draw }) => `${row} ${draw}`)

describe('path', () => {
	it('makes paths that a type can tell', () => {
		expect(isPath(evaluate(parse('(path.circle [0 0] 10)'), env).value)).toBe(true)
		expect(evaluate(parse('^path 1'), env).value).toEqual(new PathValue({ curves: [] } as never))
	})

	it('is a type that functions come with', () => {
		const { value } = evaluate(
			parse('{f = (=> [p: path]: path p) (f (path.circle [0 0] 1))}'),
			env
		)
		expect(isPath(value)).toBe(true)
	})
})

describe('iconOfPath', () => {
	const icon = (src: string) => iconOfPath(evaluate(parse(src), env).value)

	it('is the shape itself, centered, whatever its size', () => {
		const small = icon('(path.rect [0 0] [10 10])')
		expect(small).toMatch(/^stroke:M/)
		expect(icon('(path.rect [100 100] [800 800])')).toBe(small)
	})

	it('keeps the proportions', () => {
		const coords = icon('(path.rect [0 0] [100 50])')!.match(/-?[\d.]+/g)!.map(Number)
		const ys = coords.filter((_, i) => i % 2 === 1)
		expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(9)
	})

	it('is in the colors it is painted', () => {
		const rect = '(path.rect [0 0] [10 10])'
		const d = icon(rect)!.slice('stroke:'.length)
		expect(icon(`(style ${rect} {fill: "#ff0000"})`)).toBe(`paint:#ff0000|none|${d}`)
		expect(icon(`(style ${rect} {stroke: "#00ff00"})`)).toBe(`paint:none|#00ff00|${d}`)
		expect(icon(`(style ${rect} {fill: "#ff0000" stroke: "#00ff00"})`)).toBe(`paint:#ff0000|#00ff00|${d}`)
	})

	it('has no line where one has no width, and an outline where nothing is painted', () => {
		const rect = '(path.rect [0 0] [10 10])'
		const d = icon(rect)!.slice('stroke:'.length)
		expect(icon(`(style ${rect} {fill: "#ff0000" stroke: "#00ff00" width: 0})`)).toBe(`paint:#ff0000|none|${d}`)
		expect(icon(`(style ${rect})`)).toBe(`stroke:${d}`)
	})

	it('is nothing for what is not a path, or has no size', () => {
		expect(iconOfPath(1)).toBeNull()
		expect(icon('^path 1')).toBeNull()
	})
})

describe('sceneOf', () => {
	it('has what comes to something to draw, and no more', () => {
		expect(scene('{r = 10 c = (path.circle [0 0] r) s = [1 2]}')).toEqual(['binding:c path'])
	})

	it('goes by the type, as not every vec2 is a point', () => {
		expect(scene('{a = ^point [1 2] b = ^vec2 [1 2]}')).toEqual(['binding:a point'])
	})

	it('goes through a name, and into a vector', () => {
		expect(scene('{c = (path.circle [0 0] 1) d = c}')).toEqual(['binding:c path', 'binding:d path'])
		expect(scene('{v = [(path.circle [0 0] 1) (path.circle [1 1] 1)]}')).toEqual([
			'binding:v/1 path',
			'binding:v/0 path',
		])
	})

	it('goes into a group, and not past a Return', () => {
		expect(scene('{g = {c = (path.circle [0 0] 1)}}')).toEqual(['binding:g/binding:c path'])
		expect(scene('{g = {c = (path.circle [0 0] 1) d = (path.circle [1 1] 1) d}}')).toEqual([
			'binding:g path',
		])
	})

	it('has a path that has been evaluated in place', () => {
		const value = evaluate(parse('(path.rect [0 0] [10 10])'), env).value
		expect(scene(`{c = ${print(toAst(value, env))}}`)).toEqual(['binding:c path'])
	})

	it('leaves out what is bypassed, which can still be referred to', () => {
		expect(scene('{c = #_(path.circle [0 0] 1) d = c}')).toEqual(['binding:d path'])
	})
})

describe('the paint of what is hidden', () => {
	const hidden = parse('{s = #_(style (path.rect [0 0] [1 1]) {fill: "#ff0000" stroke: "#000000" width: 2})}')

	it('is what it says, as it is if it is not hidden', () => {
		expect(paintAt(hidden, env, 'binding:s')).toMatchObject({
			fill: '#ff0000',
			stroke: '#000000',
			width: 2,
		})
	})

	it('keeps the line and stays hidden, when its fill goes', () => {
		const next = withPaint(hidden, env, 'binding:s', { fill: 'none' })
		expect(print(next)).toBe('[s = #_(style (path.rect [0 0] [1 1]) {stroke: "#000000" width: 2})]')
	})
})

describe('hiddenShapesOf', () => {
	const rowsOf = (src: string, rows: string[]) =>
		hiddenShapesOf(parse(src), env, rows).map(({ row, draw, paint }) => [row, draw, paint?.fill])

	it('has what is hidden of what is selected, and sceneOf does not', () => {
		const src = '{a = #_(path.rect [0 0] [1 1]) b = (path.rect [0 0] [2 2])}'
		expect(rowsOf(src, ['binding:a'])).toEqual([['binding:a', 'path', undefined]])
		expect(sceneOf(parse(src), env).map(({ row }) => row)).toEqual(['binding:b'])
	})

	it('has nothing of what is not hidden, or not selected', () => {
		const src = '{a = #_(path.rect [0 0] [1 1]) b = (path.rect [0 0] [2 2])}'
		expect(rowsOf(src, ['binding:b'])).toEqual([])
		expect(rowsOf(src, [])).toEqual([])
	})

	it('goes into a group that is hidden, and to what is hidden in one that is not', () => {
		expect(rowsOf('{g = #_{a = (path.rect [0 0] [1 1])}}', ['binding:g'])).toEqual([
			['binding:g/binding:a', 'path', undefined],
		])
		expect(
			rowsOf('{g = {a = #_(path.rect [0 0] [1 1]) b = (path.rect [0 0] [1 1])}}', ['binding:g'])
		).toEqual([['binding:g/binding:a', 'path', undefined]])
	})

	it('has what is in a style, with what it says', () => {
		expect(rowsOf('{s = #_(style (path.rect [0 0] [1 1]) {fill: "#ff0000"})}', ['binding:s'])).toEqual([
			['binding:s', 'path', '#ff0000'],
		])
	})
})

describe('the ladder', () => {
	const ladder = (src: string) => expandLadder(parse(src), env).map(print)

	it('goes from a circle to an ellipse', () => {
		expect(ladder('(path.circle [0 0] 10)')).toEqual([
			'(path.circle [0 0] 10)',
			'(path.ellipse [0 0] [10 10])',
		])
	})

	it('keeps what was written, on the way', () => {
		expect(ladder('(path.circle [0 0] (+ 1 2))')[1]).toBe('(path.ellipse [0 0] [(+ 1 2) (+ 1 2)])')
	})

	it('goes from a rect to its corners', () => {
		expect(ladder('(path.rect [5 5] [10 20])')).toEqual([
			'(path.rect [5 5] [10 20])',
			'(path.polygon [5 5] [15 5] [15 25] [5 25])',
		])
	})

	it('goes from a line to a polyline', () => {
		expect(ladder('(path.line [0 0] [1 1])')).toEqual([
			'(path.line [0 0] [1 1])',
			'(path.polyline [0 0] [1 1])',
		])
	})

	it('goes from an ngon to its vertices', () => {
		expect(ladder('(path.ngon [0 0] 10 4)')[1]).toMatch(/^\(path\.polygon \[10 0\]/)
	})

	it('comes to the same shape on every rung', () => {
		for (const src of ['(path.rect [0 0] [10 20])', '(path.line [0 0] [1 1])']) {
			const [first, second] = expandLadder(parse(src), env)
			expect(iconOfPath(evaluate(second!, env).value)).toBe(iconOfPath(evaluate(first!, env).value))
		}
	})
})

describe('drawing a shape', () => {
	const root = parse('{a = 1}') as LetAST
	const shape = (tool: 'rect' | 'ellipse', to: Vec, even = false) =>
		print(drawn(root, 'x', tool, [10, 10], to, even))

	it('adds a rect from corner to corner', () => {
		expect(shape('rect', [30.126, 50])).toBe('[x = (path.rect [10 10] [20.13 40]) a = 1]')
		expect(shape('rect', [0, 0])).toBe('[x = (path.rect [0 0] [10 10]) a = 1]')
	})

	it('adds an ellipse within those corners', () => {
		expect(shape('ellipse', [30, 50])).toBe('[x = (path.ellipse [20 30] [10 20]) a = 1]')
		expect(shape('ellipse', [-10, -10])).toBe('[x = (path.ellipse [0 0] [10 10]) a = 1]')
	})

	it('adds a polygon out from where it was pressed', () => {
		expect(shape('ngon', [13, 14])).toBe('[x = (path.ngon [10 10] 5 5 53.13) a = 1]')
		expect(nameFor(root, 'ngon', false)).toBe('ngon1')
	})

	it('is even when asked to, as far as the longer side goes', () => {
		expect(shape('rect', [30, 50], true)).toBe('[x = (path.square [10 10] 40) a = 1]')
		expect(shape('rect', [-30, 20], true)).toBe('[x = (path.square [-30 10] 40) a = 1]')
		expect(shape('ellipse', [30, 50], true)).toBe('[x = (path.circle [30 30] 20) a = 1]')
	})

	it('is named for what it is, and nothing already there', () => {
		expect(nameFor(root, 'rect', false)).toBe('rect1')
		expect(nameFor(parse('{rect1 = 1 rect2 = 2}') as LetAST, 'rect', false)).toBe('rect3')
		expect(nameFor(root, 'ellipse', false)).toBe('ellipse1')
	})

	it('is a circle when an ellipse is even, and counts those on their own', () => {
		expect(nameFor(root, 'ellipse', true)).toBe('circle1')
		expect(nameFor(parse('{ellipse1 = 1 circle1 = 2}') as LetAST, 'ellipse', true)).toBe('circle2')
		expect(nameFor(root, 'rect', true)).toBe('square1')
		expect(nameFor(root, 'rect', false)).toBe('rect1')
	})
})

describe('the pen', () => {
	it('goes straight from where it was only clicked', () => {
		expect(dOfAnchors([{ at: [0, 0] }, { at: [10, 0] }], false)).toBe('M 0,0 L 10,0')
	})

	it('curves where it was pulled, the same both ways', () => {
		expect(dOfAnchors([{ at: [0, 0], out: [5, 0] }, { at: [10, 10] }], false)).toBe(
			'M 0,0 C 5,0 10,10 10,10'
		)
		expect(dOfAnchors([{ at: [0, 0] }, { at: [10, 10], out: [15, 10] }], false)).toBe(
			'M 0,0 C 0,0 5,10 10,10'
		)
	})

	it('closes back to where it started', () => {
		expect(dOfAnchors([{ at: [0, 0] }, { at: [10, 0] }, { at: [10, 10] }], true)).toBe(
			'M 0,0 L 10,0 L 10,10 L 0,0 Z'
		)
	})

	describe('comes to what it can be said to be', () => {
		const root = parse('{a = 1}') as LetAST
		const clicks = (...points: Vec[]): Anchor[] => points.map(at => ({ at }))
		const drawn_ = (anchors: Anchor[], closed = false) => {
			const { ast, name } = penned(root, env, anchors, closed)
			return `${name} = ${print(bound(ast).at(-1)![1])}`
		}

		it('two clicks are a line', () => {
			expect(drawn_(clicks([0, 0], [1, 1]))).toBe('line1 = (path.line [0 0] [1 1])')
		})

		it('more are a polyline', () => {
			expect(drawn_(clicks([0, 0], [1, 1], [2, 0]))).toBe('polyline1 = (path.polyline [0 0] [1 1] [2 0])')
		})

		it('closed, a polygon', () => {
			expect(drawn_(clicks([0, 0], [1, 1], [2, 0]), true)).toBe('polygon1 = (path.polygon [0 0] [1 1] [2 0])')
		})

		it('one pull, between two places, a curve', () => {
			expect(drawn_([{ at: [0, 0], out: [5, 0] }, { at: [10, 10] }])).toBe(
				'cubic1 = (path.cubic [0 0] [5 0] [10 10] [10 10])'
			)
			expect(drawn_([{ at: [0, 0] }, { at: [10, 10], out: [15, 10] }])).toBe(
				'cubic1 = (path.cubic [0 0] [0 0] [5 10] [10 10])'
			)
		})

		it('anything more, a path through its anchors, each a place, or a place with the handles it has', () => {
			expect(drawn_([{ at: [0, 0], out: [5, 0] }, { at: [10, 10] }, { at: [20, 0] }])).toBe(
				'path1 = (path.anchors [{at: [0 0] out: [5 0]} [10 10] [20 0]])'
			)
			expect(drawn_([{ at: [0, 0] }, { at: [10, 0], out: [15, 0] }, { at: [20, 0] }])).toBe(
				'path1 = (path.anchors [[0 0] {at: [10 0] in: [5 0] out: [15 0]} [20 0]])'
			)
			expect(drawn_(clicks([0, 0], [1, 1]), true)).toBe('path1 = (path.anchors [[0 0] [1 1]] closed: true)')
		})

		it('counts each kind on its own', () => {
			const taken = parse('{line1 = 1 polyline1 = 2}') as LetAST
			expect(penned(taken, env, clicks([0, 0], [1, 1]), false).name).toBe('line2')
		})

		it('can be taken hold of as what it is', () => {
			const { ast, name } = penned(root, env, clicks([0, 0], [1, 1], [2, 0]), false)
			expect(sceneOf(ast, env).map(s => s.row)).toEqual([`binding:${name}`])
			expect(gripAt(ast, env, `binding:${name}`)!.handles.filter(h => !h.between)).toHaveLength(3)
		})

		it('refers to what a place was put down on', () => {
			const circle = parse('{c = (path.circle [100 100] 10)}') as LetAST
			const center = nearestSnap(snapPointsOf(circle, env, sceneOf(circle, env)), [100, 100], 1)!
			const { ast } = penned(circle, env, [{ at: [100, 100], snap: center }, { at: [0, 0] }], false)
			expect(print(bound(ast).at(-1)![1])).toBe('(path.line /c/center: [0 0])')
			const curve = penned(
				circle,
				env,
				[{ at: [0, 0], out: [1, 0] }, { at: [100, 100], snap: center }],
				false
			)
			expect(print(bound(curve.ast).at(-1)![1])).toContain('[100 100] /c/center:)')
		})

		it('has only the value, as an anchor in a path does not refer to anything yet', () => {
			const circle = parse('{c = (path.circle [100 100] 10)}') as LetAST
			const center = nearestSnap(snapPointsOf(circle, env, sceneOf(circle, env)), [100, 100], 1)!
			const { ast } = penned(circle, env, [{ at: [100, 100], snap: center, out: [1, 1] }, { at: [0, 0] }, { at: [5, 5] }], false)
			expect(print(bound(ast).at(-1)![1])).toMatch(/^\(path\.anchors \[\{at: \[100 100\]/)
		})
	})
})

describe('what a vector is made of', () => {
	const elements = (src: string, arg: number) => {
		const inside = viewOf(parse(src), env).slots[arg]!
		return viewOf(inside.ast, inside.env, inside.expected).slots.map(s => [
			s.label,
			s.numberOptions,
		])
	}

	it('says X and Y, for a point', () => {
		expect(elements('(path.circle [1 2] 3)', 0)).toEqual([
			['X', { leftIcon: 'char:X' }],
			['Y', { leftIcon: 'char:Y' }],
		])
	})

	it('has arrows, for a size', () => {
		expect(elements('(path.rect [0 0] [1 2])', 1)).toEqual([
			['Width', { min: 0, leftIcon: 'ph:arrows-horizontal' }],
			['Height', { min: 0, leftIcon: 'ph:arrows-vertical' }],
		])
	})

	it('has a pad to take a point by, and not a size', () => {
		const [center] = viewOf(parse('(path.circle [1 2] 3)'), env).slots
		const [, rectSize] = viewOf(parse('(path.rect [0 0] [1 2])'), env).slots
		expect(isTranslatable(center!.expected)).toBe(true)
		expect(isTranslatable(rectSize!.expected)).toBe(false)
	})

	it('has a chain for a size, and not for a point', () => {
		const [origin, rectSize] = viewOf(parse('(path.rect [0 0] [1 2])'), env).slots
		expect(isSizeInput(rectSize!.expected)).toBe(true)
		expect(isSizeInput(origin!.expected)).toBe(false)
	})
})

describe('what a row is called, to read', () => {
	const slots = (src: string) => viewOf(parse(src), env).slots

	it('is a name as words', () => {
		expect(capitalCase('topLeft')).toBe('Top Left')
		expect(capitalCase('control1')).toBe('Control 1')
		expect(capitalCase('d')).toBe('D')
		expect(capitalCase('top-left')).toBe('Top Left')
		expect(capitalCase('X')).toBe('X')
	})

	it('is a parameter as words, keeping what code calls it', () => {
		const [origin] = slots('(path.rect [0 0] [1 1])')
		expect(titleOf(origin!)).toBe('Origin')
		expect(origin!.label).toBe('origin')
	})

	it('is the label, if it was given one', () => {
		const inner = (src: string) => {
			const [, call] = slots(src)
			return viewOf(call!.ast, call!.env).slots.map(titleOf)
		}
		expect(inner('{f = (=> [r: (: number label: "dB level")]: number r) y = (f 1)}')).toEqual(['dB level'])
	})

	it('is what is bound, as it is', () => {
		expect(slots('{topLeft = 1}').map(titleOf)).toEqual(['topLeft'])
	})
})

describe('what heads an inspector', () => {
	const root = parse('{r = (path.rect [0 0] [1 1]) n = 1}')

	it('is its name, and the function it is a call of', () => {
		expect(inspectionOf(root, env, 'binding:r')).toEqual({ name: 'r', fn: 'Rectangle', outer: null })
		expect(inspectionOf(root, env, 'binding:n')).toEqual({ name: 'n', fn: null, outer: null })
	})

	it('goes out to what holds it', () => {
		expect(inspectionOf(root, env, 'binding:r/arg1')).toMatchObject({ name: 'Size', outer: 'binding:r' })
	})

	it('is nothing for a row no longer there', () => {
		expect(inspectionOf(root, env, 'binding:gone')).toBeNull()
	})
})

describe('several rows at once', () => {
	const rows = ['binding:a', 'binding:b']
	const mixed_root = () => parse('{a = (path.ngon [0 0] 10 5) b = (path.circle [3 4] 20)}')
	const root = parse('{a = (path.rect [0 0] [10 20]) b = (path.rect [5 5] [30 20])}')
	const inspected = inspectRows(root, env, rows)!
	const field = (arg: number, element: number) => inspected.args[arg]!.fields[element]!

	it('have what they say to each argument', () => {
		expect(inspected.fn).toBe('path.rect')
		expect(inspected.label).toBe('Rectangle')
		expect(inspected.heads).toEqual([{ fn: 'path.rect', label: 'Rectangle', icon: inspected.icon }])
		expect(inspected.args.map(a => a.label)).toEqual(['Origin', 'Size'])
		// Each argument shows what it is, as its row does for one of them.
		expect(inspected.args.map(a => a.icon)).toEqual([POINT_ICON, 'ph:frame-corners'])
		expect(field(1, 0).values).toEqual([10, 30])
		expect(field(1, 0).label).toBe('Width')
		expect(field(1, 0).options).toEqual({ min: 0, leftIcon: 'ph:arrows-horizontal' })
		expect(isMixed(field(1, 0).values)).toBe(true)
		expect(isMixed(field(1, 1).values)).toBe(false)
	})

	it('have a row for an argument with no numbers, which stands for the whole of it, and is pulled out as one', () => {
		const two = ['binding:a', 'binding:b']
		const same = parse('[a = (vec2.reflect [0 0] (line.fromPoints [5 0] [5 10])) b = (vec2.reflect [1 1] (line.fromPoints [5 0] [5 10]))]')
		const line = inspectRows(same, env, two)!.args.find(arg => arg.label === 'Line')!
		expect(line.fields).toEqual([])
		expect(line.summary).toBe('Line Through Points')
		expect(line.places).toEqual([{ path: 'binding:a/arg1', element: null }, { path: 'binding:b/arg1', element: null }])
		const pulled = print(extractedAt(same, env, line.places, line.shared!, 'line')!.ast)
		// `line` is the type of lines, so it is called something near that.
		expect(pulled).toBe('[line2 = (line.fromPoints [5 0] [5 10]) a = (vec2.reflect [0 0] line2) b = (vec2.reflect [1 1] line2)]')
		// A point's row is the whole of it, and its numbers are its fields, which are not.
		const point = inspectRows(same, env, two)!.args.find(arg => arg.label === 'Point')!
		expect(point.places.every(({ element }) => element === null)).toBe(true)
		expect(point.fields.map(({ places }) => places[0]!.element)).toEqual([0, 1])
		const differ = parse('[a = (vec2.reflect [0 0] (line.fromPoints [5 0] [5 10])) b = (vec2.reflect [1 1] (line.at [0 0] 30))]')
		const mixed = inspectRows(differ, env, two)!.args.find(arg => arg.label === 'Line')!
		expect([mixed.summary, mixed.shared]).toEqual(['Mixed', null])
	})

	it('are nothing in common unless they share an argument, or come to the same kind of numbers', () => {
		expect(inspectRows(parse('{a = (path.rect [0 0] [1 1]) b = (+ 1 2)}'), env, rows)).toBeNull()
		expect(inspectRows(parse('{a = 1 b = [2 3]}'), env, rows)).toBeNull()
		// Numbers, however written, are numbers to edit together, and vectors of as many are their numbers.
		expect(inspectRows(parse('{a = 1 b = (+ 1 1)}'), env, rows)!.args[0]!.fields[0]!.values).toEqual([1, 2])
		const vectors = inspectRows(parse('{a = [1 2] b = [3 4]}'), env, rows)!
		expect(vectors.args[0]!.fields.map(field => field.values)).toEqual([[1, 3], [2, 4]])
	})

	it('have numbers as well as vectors', () => {
		const circles = inspectRows(parse('{a = (path.circle [0 0] 1) b = (path.circle [0 0] 2)}'), env, rows)!
		expect(circles.args[1]!.fields[0]!.values).toEqual([1, 2])
	})

	describe('of different functions', () => {
		const mixed = inspectRows(parse('{a = (path.ngon [0 0] 10 5) b = (path.circle [3 4] 20)}'), env, rows)!

		it('have the arguments that are called the same, with where each is in its own call', () => {
			expect(mixed.fn).toBe('')
			expect(mixed.label).toBe('Regular Polygon, Circle')
			expect(mixed.heads.map(head => head.fn)).toEqual(['path.ngon', 'path.circle'])
			expect(mixed.heads.every(head => head.icon !== null)).toBe(true)
			expect(mixed.args.map(arg => arg.label)).toEqual(['Center', 'Radius'])
			expect(mixed.args[0]!.icon).toBe(POINT_ICON)
			expect(mixed.args[1]!.fields[0]!.values).toEqual([10, 20])
			expect(mixed.args[1]!.fields[0]!.places).toEqual([
				{ path: 'binding:a/arg1', element: null },
				{ path: 'binding:b/arg1', element: null },
			])
			expect(mixed.args[0]!.fields.map(field => field.values)).toEqual([[0, 3], [0, 4]])
		})

		it('go by what each is called, wherever it is, and not by what is only the same kind of number', () => {
			// A star has an outer and an inner radius, and points, which are not a polygon's radius and sides.
			const star = inspectRows(parse('{a = (path.star [0 0] 10 4 5 30) b = (path.ngon [0 0] 20 6 45)}'), env, rows)!
			expect(star.args.map(arg => arg.label)).toEqual(['Center', 'Angle'])
			expect(star.args[1]!.fields[0]!.values).toEqual([30, 45])
			expect(star.args[1]!.fields[0]!.places.map(place => place.path)).toEqual(['binding:a/arg4', 'binding:b/arg3'])
		})

		it('can be set together', () => {
			const { ast } = withValuesAt(mixed_root(), env, mixed.args[1]!.fields[0]!.places, [15, 15])
			expect(print(ast!)).toBe('[b = (path.circle [3 4] 15) a = (path.ngon [0 0] 15 5)]')
		})

		it('take what any of them says of an argument, as its limits, icons and what its numbers are called', () => {
			const plain = '{f = (=> [center: vec2 radius: number] (path.circle center radius)) a = (f [0 0] 1) b = (path.circle [3 4] 2)}'
			const own = inspectRows(parse(plain), env, rows)!
			const circles = inspectRows(parse('{a = (path.circle [0 0] 1) b = (path.circle [3 4] 2)}'), env, rows)!
			expect(own.args.map(arg => arg.label)).toEqual(['Center', 'Radius'])
			expect(own.args[0]!.fields.map(field => field.label)).toEqual(['X', 'Y'])
			expect(own.args[0]!.fields.map(field => field.options)).toEqual(circles.args[0]!.fields.map(field => field.options))
			expect(own.args[0]!.fields[0]!.options).toMatchObject({ leftIcon: 'char:X' })
			expect(own.args[1]!.fields[0]!.options).toEqual(circles.args[1]!.fields[0]!.options)
		})

		it('are nothing where only the kind of value is shared under a different name', () => {
			expect(inspectRows(parse('{a = (path.rect [0 0] [1 1]) b = (path.spiral [0 0] 0 5 3)}'), env, rows)).toBeNull()
		})
	})

	describe('are worked out', () => {
		const of = (source: string, arg: number, element = 0) =>
			inspectRows(parse(source), env, rows)!.args[arg]!.fields[element]!.workedOut

		it('in all of them, where every row refers to something', () => {
			expect(of('{s = 6 a = (path.circle [0 0] s) b = (path.circle [0 0] s)}', 1)).toBe('all')
		})

		it('in some of them, where a number is written in the others', () => {
			expect(of('{s = 6 a = (path.circle [0 0] s) b = (path.circle [0 0] 6)}', 1)).toBe('some')
		})

		it('in none of them, where all have a number written', () => {
			expect(of('{a = (path.circle [0 0] 1) b = (path.circle [0 0] 1)}', 1)).toBe('none')
		})

		it('number by number, in a vector that is written', () => {
			const source = '{s = 6 a = (path.rect [0 0] [s 2]) b = (path.rect [0 0] [s 2])}'
			expect(of(source, 1, 0)).toBe('all')
			expect(of(source, 1, 1)).toBe('none')
		})

		it('in all of the numbers of a vector that is not written', () => {
			const source = '{v = [1 2] a = (path.rect [0 0] v) b = (path.rect [0 0] v)}'
			expect(of(source, 1, 0)).toBe('all')
			expect(of(source, 1, 1)).toBe('all')
		})

		it('in some, with a vector written in one and referred to in the other', () => {
			const source = '{a = (path.rect [0 0] [1 2]) b = (path.rect ../a/origin: [1 2])}'
			expect(of(source, 0, 0)).toBe('some')
			expect(of(source, 0, 1)).toBe('some')
		})
	})

	it('come to one value, however that is asked for', () => {
		expect(merged([10, 30, 20], 'first')).toBe(10)
		expect(merged([10, 30, 20], 'last')).toBe(20)
		expect(merged([10, 30, 20], 'ave')).toBe(20)
		expect(merged([10, 30, 20], 'min')).toBe(10)
		expect(merged([10, 30, 20], 'max')).toBe(30)
		expect(merged([1, 2], 'ave')).toBe(1.5)
		expect(merged([0, 0, 1], 'ave')).toBe(0.333)
	})

	it('go back to what each of them is written as', () => {
		const { ast } = withValuesAt(root, env, field(1, 0).places, [7, 8])
		expect(print(ast!)).toBe('[b = (path.rect [5 5] [8 20]) a = (path.rect [0 0] [7 20])]')
	})

	it('say why they cannot, at a pin', () => {
		const pinned = parse('{w = @10 a = (path.rect [0 0] [w 20]) b = (path.rect [5 5] [30 20])}')
		const { ast, problem } = withValuesAt(pinned, env, field(1, 0).places, [7, 8])
		expect(ast).toBeNull()
		expect(problem).toBe('locked')
	})

	it('can have a number pulled out, that they all refer to', () => {
		const result = extractedAt(root, env, field(1, 0).places, 20, field(1, 0).name)!
		expect(print(result.ast)).toBe(
			'[width = 20 b = (path.rect [5 5] [width 20]) a = (path.rect [0 0] [width 20])]'
		)
		const pulled = inspectRows(result.ast, env, rows)!
		expect(pulled.args[1]!.fields[0]!.values).toEqual([20, 20])
	})

	it('can go on being edited as one, through what was pulled out', () => {
		const { ast: pulled } = extractedAt(root, env, field(1, 0).places, 20, field(1, 0).name)!
		const again = inspectRows(pulled, env, rows)!.args[1]!.fields[0]!
		const { ast } = withValuesAt(pulled, env, again.places, [50, 50])
		expect(print(ast!)).toContain('width = 50')
	})

	it('give what is pulled out a name of its own, ahead of the first of them', () => {
		const taken = parse('{width = 1 a = (path.rect [0 0] [10 20]) b = (path.rect [5 5] [30 20])}')
		const result = extractedAt(taken, env, inspectRows(taken, env, rows)!.args[1]!.fields[0]!.places, 20, 'width')!
		expect(result.name).toBe('width2')
		expect(print(result.ast)).toMatch(/^\[width2 = 20 width = 1 b =/)
	})
})

describe('a shape stepped to what it is made of', () => {
	it('is as free as that is: a square stepped to a rect has a width and a height of its own', () => {
		for (const [src, handle] of [['[s = (path.square [0 0] 60)]', 'right'], ['[s = (path.circle [0 0] 60)]', 'right']] as const) {
			const stepped = withSlotCommand(parse(src), env, ['binding:s'], 'step')!
			const side = gripAt(stepped, env, 'binding:s')!.handles.find(h => h.name === handle)!
			const next = changed(stepped, env, 'binding:s', side.to([side.at![0] + 30, side.at![1]], side.at!)).ast!
			const [w, h] = print(next).match(/\[(\d+) (\d+)\]\)\]$/)!.slice(1).map(Number)
			expect(w).not.toBe(h)
		}
	})
})

describe('a circle drawn through places', () => {
	const circleOf = (root: AST, row: string) => {
		const grip = gripAt(root, env, row)!
		const center = snapPointsOf(root, env, sceneOf(root, env).filter(s => s.row === row)).find(p => p.label === 'center')!.at
		return { center, through: grip.handles.map(h => h.at!) }
	}

	it('has two at either end of a line through its center', () => {
		const next = drawnThrough(parse('[]') as LetAST, env, 'circle1', [{ at: [0, 0] }, { at: [100, 0] }])
		expect(print(next)).toContain('circle1 = (path.circleFromDiameter [0 0] [100 0])')
		expect(circleOf(next, 'binding:circle1').center).toEqual([50, 0])
	})

	it('goes through three, or, of three in a line, has the two furthest apart at either end', () => {
		const next = drawnThrough(parse('[]') as LetAST, env, 'circle1', [{ at: [0, 0] }, { at: [100, 0] }, { at: [50, 50] }])
		expect(print(next)).toContain('circle1 = (path.circleThrough [0 0] [100 0] [50 50])')
		const { center } = circleOf(next, 'binding:circle1')
		expect(center[0]).toBeCloseTo(50)
		expect(center[1]).toBeCloseTo(0)
		const inLine = drawnThrough(parse('[]') as LetAST, env, 'circle1', [{ at: [0, 0] }, { at: [30, 0] }, { at: [100, 0] }])
		expect(circleOf(inLine, 'binding:circle1').center).toEqual([50, 0])
	})

	it('refers to what each was put on, and goes on going through it', () => {
		const root = parse('[r = (path.rect [0 0] [100 40])]') as LetAST
		const corners = snapPointsOf(root, env, sceneOf(root, env))
		const at = (where: Vec) => ({ at: where, snap: nearestSnap(corners, where, 1) })
		const next = drawnThrough(root, env, 'circle1', [at([0, 0]), at([100, 40])])
		expect(print(next)).toMatch(/\(path\.circleFromDiameter \S*r\/origin:? /)
		const moved = parse(print(next).replace('[0 0] [100 40]', '[0 0] [200 40]'))
		expect(circleOf(moved, 'binding:circle1').center).toEqual([100, 20])
	})

	describe('has its center and where it is furthest each way, to refer to', () => {
		const shapes = {
			'(path.circleFromDiameter [0 0] [100 0])': { center: [50, 0], top: [50, -50], right: [100, 0], bottom: [50, 50], left: [0, 0] },
			'(path.circleThrough [0 0] [100 0] [50 50])': { center: [50, 0], top: [50, -50], right: [100, 0], bottom: [50, 50], left: [0, 0] },
		} as Record<string, Record<string, Vec>>
		/** The place `label` of `c` in `root`. */
		const placeOf = (root: AST, label: string) =>
			snapPointsOf(root, env, sceneOf(root, env).filter(s => s.row === 'binding:c')).find(p => p.label === label)!

		for (const [shape, places] of Object.entries(shapes)) {
			it(`as ${shape} does`, () => {
				const root = parse(`{c = ${shape}}`)
				for (const [label, at] of Object.entries(places)) {
					const place = placeOf(root, label)
					expect(place.at[0]).toBeCloseTo(at[0])
					expect(place.at[1]).toBeCloseTo(at[1])
					expect(place.code).toBeDefined()
				}
			})

			it(`and what is put on one of ${shape} goes on being there`, () => {
				const both = parse(`{c = ${shape} l = (path.line [200 200] [300 300])}`) as LetAST
				const top = snapPointsOf(both, env, sceneOf(both, env), new Set(['binding:l'])).find(p => p.label === 'top')!
				const next = linked(both, env, 'binding:l', 0, top)!
				const moved = parse(print(next).replace('[100 0]', '[200 0]'))
				const start = gripAt(moved, env, 'binding:l')!.handles.find(h => h.place === 0)!.at!
				const now = placeOf(moved, 'top').at
				expect(start[0]).toBeCloseTo(now[0])
				expect(start[1]).toBeCloseTo(now[1])
				expect(now).not.toEqual(places.top)
			})
		}

		it('and is put on another by any of them, moving with it', () => {
			const both = parse('{r = (path.rect [0 0] [100 40]) c = (path.circleFromDiameter [80 -20] [120 -20])}')
			const own = placeOf(both, 'bottom')
			const corner = nearestSnap(snapPointsOf(both, env, sceneOf(both, env), new Set(['binding:c'])), [100, 0], 1)!
			const next = movedOnto(both, env, 'binding:c', own, corner)!
			expect(next).not.toBeNull()
			const at = placeOf(parse(print(next).replace('[0 0] [100 40]', '[10 5] [100 40]')), 'bottom').at
			expect(at[0]).toBeCloseTo(110)
			expect(at[1]).toBeCloseTo(5)
		})
	})

	it('comes to a circle around its center, as a step', () => {
		const stepped = withSlotCommand(parse('[c = (path.circleThrough [0 0] [100 0] [50 50])]'), env, ['binding:c'], 'step')!
		expect(print(stepped)).toContain('c = (path.circle [50 0] 50)')
	})
})

describe('an arc through three places', () => {
	it('goes from the first through the second to the last, and comes to an arc around its center, as a step', () => {
		const stepped = withSlotCommand(parse('[a = (path.arcThrough [0 0] [50 -50] [100 0])]'), env, ['binding:a'], 'step')!
		expect(print(stepped)).toContain('a = (path.arc [50 0] 50 180 360)')
		const under = withSlotCommand(parse('[a = (path.arcThrough [0 0] [50 50] [100 0])]'), env, ['binding:a'], 'step')!
		expect(print(under)).toContain('a = (path.arc [50 0] 50 180 0)')
	})

	it('has its places as handles, and where it goes round to refer to', () => {
		const root = parse('{a = (path.arcThrough [0 0] [50 -50] [100 0])}')
		expect(gripAt(root, env, 'binding:a')!.handles.map(h => h.at)).toEqual([[0, 0], [50, -50], [100, 0]])
		const center = snapPointsOf(root, env, sceneOf(root, env)).find(p => p.label === 'center')!
		expect(center.at[0]).toBeCloseTo(50)
		expect(center.at[1]).toBeCloseTo(0)
		expect(center.code).toBeDefined()
	})

	it('is a line, for three in a line', () => {
		const root = parse('{a = (path.arcThrough [0 0] [50 0] [100 0])}')
		expect(sceneOf(root, env)).toHaveLength(1)
		expect(snapPointsOf(root, env, sceneOf(root, env)).some(p => p.label === 'center')).toBe(false)
	})
})

describe('snapping', () => {
	const root = parse('{c = (path.circle [100 100] 10) r = (path.rect [0 0] [10 10])}') as LetAST
	const points = snapPointsOf(root, env, sceneOf(root, env))

	it('has the places of what is drawn, and what says where they are', () => {
		const has = (point: object) => expect(points).toContainEqual(expect.objectContaining(point))
		has({ at: [100, 100], target: 'binding:c/arg0' })
		has({ at: [110, 100], target: null })
		has({ at: [0, 0], target: 'binding:r/arg0' })
		has({ at: [10, 10], target: null })
	})

	it('has what each kind of thing has to line up with', () => {
		const has = (point: object) => expect(points).toContainEqual(expect.objectContaining(point))
		has({ at: [90, 100], target: null })
		has({ at: [100, 110], target: null })
		has({ at: [5, 5], target: null })
		has({ at: [10, 0], to: [10, 10], target: null })
		const gon = parse('{g = (path.ngon [0 0] 10 4)}')
		const around = snapPointsOf(gon, env, sceneOf(gon, env))
		expect(around.filter(p => p.to !== undefined)).toHaveLength(4)
	})

	it('snaps along a line', () => {
		expect(nearestSnap(points, [12, 7], 2.5)!.at).toEqual([10, 7])
		expect(nearestSnap(points, [12, 7], 2.5)!.beyond).toBeUndefined()
		expect(nearestSnap(points, [12, 7], 1)).toBeNull()
		expect(nearestSnap(points, [12, 7], 2.5)!.target).toBeNull()
	})

	describe('where a line would go, if it went on', () => {
		const edge = { at: [0, 0] as Vec, to: [10, 0] as Vec, target: null, label: 'edge' }

		it('snaps there only when asked to, saying so, on either side', () => {
			expect(nearestSnap([edge], [20, 1], 2)).toBeNull()
			expect(nearestSnap([edge], [20, 1], 2, true)).toMatchObject({ at: [20, 0], beyond: true, line: [[0, 0], [10, 0]] })
			expect(nearestSnap([edge], [-20, 1], 2, true)).toMatchObject({ at: [-20, 0], beyond: true })
			expect(nearestSnap([edge], [20, 3], 2, true)).toBeNull()
		})

		it('has a line itself go before it, and a place before that', () => {
			const other = { at: [19, -5] as Vec, to: [19, 5] as Vec, target: null, label: 'other' }
			expect(nearestSnap([edge, other], [20, 1], 2, true)).toMatchObject({ at: [19, 1], label: 'other' })
			const place = { at: [20, 2] as Vec, target: null, label: 'place' }
			expect(nearestSnap([edge, place], [20, 1], 2, true)).toMatchObject({ at: [20, 2], label: 'place' })
		})
	})

	describe('a line that goes on without end, as the axes of a circle do', () => {
		it('is had by a circle, through its center, and by an ellipse along its own axes', () => {
			const has = (point: object) => expect(points).toContainEqual(expect.objectContaining(point))
			has({ at: [100, 100], to: [110, 100], endless: true, label: 'horizontal' })
			has({ at: [100, 100], to: [100, 110], endless: true, label: 'vertical' })
			// A side of a rect is an edge as any other is, from corner to corner, until it has been gone over.
			has({ at: [0, 0], to: [10, 0], label: 'top' })
			expect(points.filter(p => p.endless).map(p => p.label)).toEqual(['horizontal', 'vertical'])
			const turned = parse('{e = (path.ellipse [0 0] [10 5] 90)}')
			const axes = snapPointsOf(turned, env, sceneOf(turned, env)).filter(p => p.endless)
			expect(axes.map(p => p.label)).toEqual(['x axis', 'y axis'])
			expect(axes[0]!.to[0]).toBeCloseTo(0)
			expect(axes[0]!.to[1]).toBeCloseTo(10)
		})

		it('snaps anywhere along it, far past the circle, without being asked to go beyond', () => {
			expect(nearestSnap(points, [300, 101], 2)).toMatchObject({ at: [300, 100], label: 'horizontal', endless: true })
			expect(nearestSnap(points, [300, 101], 2)!.beyond).toBeUndefined()
			expect(nearestSnap(points, [101, -50], 2)).toMatchObject({ at: [100, -50], label: 'vertical' })
			expect(nearestSnap(points, [300, 104], 2)).toBeNull()
		})
	})

	it('has a place go before a line', () => {
		expect(nearestSnap(points, [10.5, 8], 4)!.at).toEqual([10, 10])
	})

	describe('only what is in view', () => {
		const labels = (seen: readonly [Vec, Vec], src = '{c = (path.circle [100 100] 10) r = (path.rect [0 0] [10 10])}') => {
			const root = parse(src) as LetAST
			return snapsInView(snapPointsOf(root, env, snappableIn(root, env)), seen)
		}

		it('has the places that are there, and none of what is out of it', () => {
			const seen = labels([[-5, -5], [50, 50]])
			expect(seen).toContainEqual(expect.objectContaining({ at: [0, 0] }))
			expect(seen).toContainEqual(expect.objectContaining({ at: [10, 10] }))
			expect(seen.some(({ at, to }) => to === undefined && at[0] > 50)).toBe(false)
			// Whichever way round the corners are said.
			expect(labels([[50, 50], [-5, -5]]).map(({ at }) => at)).toEqual(seen.map(({ at }) => at))
		})

		it('has a line that goes through it, though its ends are out of it', () => {
			const seen = labels([[6, -2], [8, 2]])
			expect(seen.filter(({ to }) => to !== undefined).map(({ label }) => label)).toEqual(['top'])
			expect(seen.filter(({ to }) => to === undefined)).toEqual([])
		})

		it('has no side of a rect nor axis of a circle that only goes through it going on', () => {
			// Level with the circle and under the rect, with neither of them there.
			const seen = labels([[40, 95], [60, 105]])
			expect(seen).toEqual([])
			const all = labels([[-1000, -1000], [1000, 1000]])
			expect(nearestSnap(all, [50, 100.5], 2)).toMatchObject({ label: 'horizontal' })
			expect(nearestSnap(seen, [50, 100.5], 2)).toBeNull()
		})

		it('has no place where two lines cross, with either of them out of it', () => {
			const src = '{r = (path.circle [0 0] 10) s = (path.circle [200 200] 10)}'
			const at = (seen: readonly [Vec, Vec]) => labels(seen, src).filter(({ label }) => label === 'intersection').map(({ at }) => at)
			// As high as the one and as far along as the other, where their axes meet, with neither there.
			expect(at([[-1000, -1000], [1000, 1000]])).toContainEqual([200, 0])
			expect(at([[150, -50], [250, 50]])).toEqual([])
			// With both there, it is.
			expect(at([[-50, -50], [250, 250]])).toContainEqual([200, 0])
		})

		it('has a line primitive and the axes wherever they go through, as all of them is drawn', () => {
			const src = '{l = (line.fromPoints [0 0] [10 10]) a = (axes @[0 0])}'
			const far = labels([[500, 490], [520, 530]], src)
			expect(far.map(({ label }) => label)).toEqual(['line'])
			expect(labels([[500, -10], [520, 10]], src).map(({ label }) => label)).toEqual(['x axis'])
			expect(labels([[500, 100], [520, 110]], src)).toEqual([])
		})

		it('is lined up with nothing that is out of it', () => {
			const all = labels([[-1000, -1000], [1000, 1000]])
			expect(alignmentsNear(all, [50, 100.5], 2).map(({ label }) => label)).toEqual(['horizontal'])
			expect(alignmentsNear(labels([[-5, -5], [60, 120]]), [50, 100.5], 2)).toEqual([])
		})
	})

	it('has nothing that is only there to turn or count by', () => {
		const gon = parse('{g = (path.ngon [0 0] 10 4 90)}')
		const places = snapPointsOf(gon, env, sceneOf(gon, env)).filter(p => p.to === undefined)
		expect(places.every(p => p.label !== '')).toBe(true)
	})

	describe('where two lines cross', () => {
		const crossingIn = (src: string) => {
			const root = parse(src) as LetAST
			const points = snapPointsOf(root, env, sceneOf(root, env), new Set(['binding:c']))
			return { root, crossings: points.filter(({ label }) => label === 'intersection') }
		}
		const put = (root: LetAST, snap: SnapPoint) => print(bound(linked(root, env, 'binding:c', 0, snap) as LetAST).find(([name]) => name === 'c')![1])

		it('is a place, which refers to both lines, so that it stays where they cross', () => {
			const { root, crossings } = crossingIn('{a = (line.fromPoints [0 0] [10 10]) b = (line.fromPoints [0 10] [10 0]) c = (path.line [200 200] [300 300])}')
			expect(crossings.map(({ at }) => at)).toEqual([[5, 5]])
			expect(put(root, crossings[0]!)).toBe('(path.line (line.intersection a b) [300 300])')
			const moved = parse('{a = (line.fromPoints [0 0] [10 10]) b = (line.fromPoints [0 20] [10 10]) c = (path.line (line.intersection a b) [300 300])}')
			expect(gripAt(moved, env, 'binding:c')!.handles.find(h => h.place === 0)!.at).toEqual([10, 10])
		})

		it('is where a line goes on past its handles, and where it meets an edge, by that edge\'s ends', () => {
			const { root, crossings } = crossingIn('{l = (line.fromPoints [-20 3] [-10 3]) r = (path.rect [0 0] [10 10]) c = (path.line [200 200] [300 300])}')
			expect(crossings.map(({ at }) => at)).toEqual([[10, 3], [0, 3]])
			expect(put(root, crossings[1]!)).toBe(
				// The corner that is the origin is that, as a whole, and the other is worked out from it.
				'(path.line (line.intersection l (line.fromPoints [/r/origin:/0 (+ /r/origin:/1 /r/size:/1)] /r/origin:)) [300 300])'
			)
		})

		it('is not a corner that is a place already, nor where lines never meet', () => {
			expect(crossingIn('{l = (line.fromPoints [0 0] [10 10]) r = (path.rect [0 0] [10 10]) c = (path.line [200 200] [300 300])}').crossings).toEqual([])
			expect(crossingIn('{a = (line.fromPoints [0 0] [10 0]) b = (line.fromPoints [0 5] [10 5]) c = (path.line [200 200] [300 300])}').crossings).toEqual([])
		})

		/** The side of a rect called `label` that starts at `from`, among `points`. */
		const sideOf = (points: readonly SnapPoint[], label: string, from: Vec) =>
			points.find(p => p.to !== undefined && p.label === label && p.at[0] === from[0] && p.at[1] === from[1])!
		const crossed = (points: readonly SnapPoint[]) => points.filter(({ label }) => label === 'intersection')

		it('is where the sides of two rects would meet, going on, only once both have been gone over', () => {
			const root = parse('{r = (path.rect [0 0] [10 10]) s = (path.rect [3 20] [10 10]) c = (path.line [200 200] [300 300])}') as LetAST
			const points = snapPointsOf(root, env, sceneOf(root, env), new Set(['binding:c']))
			// Apart, with no side of either going on, they meet nowhere: every side of every rect going on is too much.
			expect(crossed(points)).toEqual([])
			const [top, left] = [sideOf(points, 'top', [0, 0]), sideOf(points, 'left', [3, 30])]
			// One going on does not get to the other, which stays between its corners.
			expect(crossed(withAcquired(points, [top]))).toEqual([])
			const both = crossed(withAcquired(points, [top, left]))
			// Where each, going on, gets to the other: past both, and on the bottom of the one, which is there.
			expect(both.map(({ at }) => at)).toEqual([[3, 0], [3, 10]])
			expect(both[0]!.beyond).toBe(true)
			expect(put(root, both[0]!)).toMatch(/^\(path\.line \(line\.intersection \(line\.fromPoints /)
		})

		it('is where the axis of a circle meets the side of a rect, going on, once that side has been gone over', () => {
			const root = parse('{o = (path.circle [100 100] 10) r = (path.rect [0 0] [10 10]) c = (path.line [200 200] [300 300])}') as LetAST
			const points = snapPointsOf(root, env, sceneOf(root, env), new Set(['binding:c']))
			expect(crossed(points)).toEqual([])
			// The axes of a circle go on anyway, through its center: only the side has to.
			const gone = crossed(withAcquired(points, [sideOf(points, 'top', [0, 0]), sideOf(points, 'left', [0, 10])]))
			expect(gone.map(({ at }) => at)).toContainEqual([100, 0])
			expect(gone.map(({ at }) => at)).toContainEqual([0, 100])
		})

		it('is where a horizontal and a vertical line cross, as `line.at` would be at 0 and 90 degrees', () => {
			const { crossings } = crossingIn('{h = (line.horizontal [0 30]) v = (line.vertical [70 0]) c = (path.line [200 200] [300 300])}')
			expect(crossings.map(({ at }) => at)).toEqual([[70, 30]])
			expect(evaluate(parse('(line.intersection (line.horizontal [0 30]) (line.vertical [70 0]))'), env).value).toEqual([70, 30])
		})

		it('is a place of its own, which `line.intersection` works out', () => {
			expect(evaluate(parse('(line.intersection (line.fromPoints [0 0] [10 10]) (line.at [0 10] 0))'), env).value).toEqual([10, 10])
		})
	})

	describe('stepped, one rung down', () => {
		it('is a place that refers to the axes, as the numbers it comes to, in a vector as much as alone', () => {
			const root = parse('{line1 = (style (path.line [../../../axes1/origin:/0 216] [../../../axes1/origin:/0 ../../../axes1/origin:/1]) {stroke: "#000000"}) axes1 = (axes [0 0])}') as LetAST
			expect(print(withSlotCommand(root, env, ['binding:line1/arg0/arg0'], 'step')!)).toContain('(path.line [0 216] [../../../axes1/origin:/0')
			expect(print(withSlotCommand(root, env, ['binding:line1/arg0/arg1'], 'step')!)).toContain('(path.line [../../../axes1/origin:/0 216] [0 0])')
		})

		it('is `line.at` for a level or upright line, not what it comes to', () => {
			const root = parse('{reflect1 = (vec2.reflect [-91.9 49.2] (line.vertical ../../axes1/origin:)) axes1 = (axes @[0 0])}') as LetAST
			expect(print(withSlotCommand(root, env, ['binding:reflect1/arg1'], 'step')!)).toContain('(vec2.reflect [-91.9 49.2] (line.at ../../axes1/origin: 90))')
		})
	})

	describe('on the axes, which have nothing to take hold of but are there to snap to', () => {
		const dropped = (axes: string, at: Vec): { label: string | undefined; p: string | null } => {
			const root = parse(`{p = ^point [500 500] l = (line.fromPoints [0 0] [100 100]) a = ${axes}}`) as LetAST
			const snap = nearestSnap(snapPointsOf(root, env, snappableIn(root, env), new Set(['binding:p'])), at, 3)
			const next = snap && pulledOnto(root, root, env, 'binding:p', gripAt(root, env, 'binding:p')!.handles[0]!, snap)
			return { label: snap?.label, p: next && print(bound(next as LetAST).find(([name]) => name === 'p')![1]) }
		}

		it('are its origin, as a point', () => {
			expect(dropped('(axes origin: [10 20])', [11, 21])).toEqual({ label: 'origin', p: '^point [/a/origin:/0 /a/origin:/1]' })
			expect(dropped('(axes [10 20])', [11, 21])).toEqual({ label: 'origin', p: '^point [/a/origin:/0 /a/origin:/1]' })
		})

		it('are the two lines through it, across and down, on and on', () => {
			expect(dropped('(axes origin: [10 20])', [200, 21])).toEqual({ label: 'x axis', p: '^point [200 /a/origin:/1]' })
			expect(dropped('(axes origin: [10 20])', [11, -300])).toEqual({ label: 'y axis', p: '^point [/a/origin:/0 -300]' })
		})

		it('are where those lines cross another', () => {
			expect(dropped('(axes origin: [10 20])', [20.5, 20])).toEqual({ label: 'intersection', p: '^point (line.intersection l (line.horizontal /a/origin:))' })
		})

		it('are lines, for what asks for a line to refer to, as what to reflect across', () => {
			const root = parse('{p = ^point [500 500] q = (vec2.reflect p (line.at [0 0] 45)) a = (axes origin: [10 20])}') as LetAST
			const points = snapPointsOf(root, env, snappableIn(root, env), new Set(['binding:q']))
			const across = lineNear(points, [300, 21], 3)!
			expect(across.label).toBe('x axis')
			expect(print(referredOnto(root, env, 'binding:q/arg1', across)!)).toContain('q = (vec2.reflect p (line.horizontal /a/origin:))')
			const down = lineNear(points, [11, -300], 3)!
			expect(print(referredOnto(root, env, 'binding:q/arg1', down)!)).toContain('q = (vec2.reflect p (line.vertical /a/origin:))')
			expect(lineNear(points, [300, 40], 3)).toBeNull()
		})

		it('are where the origin is, unwritten, which is said for it to be referred to', () => {
			const root = parse('{a = (axes)}') as LetAST
			const points = snapPointsOf(root, env, snappableIn(root, env))
			expect(points.map(({ label, at }) => [label, at])).toEqual([['origin', [0, 0]], ['x axis', [0, 0]], ['y axis', [0, 0]]])
			const drawn = parse('{p = ^point [500 500] a = (axes)}') as LetAST
			const snap = nearestSnap(snapPointsOf(drawn, env, snappableIn(drawn, env), new Set(['binding:p'])), [200, 1], 3)!
			const next = pulledOnto(drawn, drawn, env, 'binding:p', gripAt(drawn, env, 'binding:p')!.handles[0]!, snap)!
			expect(print(next)).toContain('p = ^point [200 /a/origin:/1]')
			expect(print(next)).toContain('a = (axes @[0 0])')
		})
	})

	describe('refers to what it is on, along a line', () => {
		const onto = (other: string, at: Vec, beyond = false): string | null => {
			const both = parse(`{o = ${other} c = (path.line [200 200] [300 300])}`) as LetAST
			const snap = nearestSnap(snapPointsOf(both, env, sceneOf(both, env), new Set(['binding:c'])), at, 5, beyond)!
			const next = linked(both, env, 'binding:c', 0, snap)
			return next && print(bound((next as LetAST)).find(([name]) => name === 'c')![1])
		}

		it('as much of the way along an edge, by its ends', () => {
			expect(onto('(path.rect [0 0] [100 40])', [30, 1])).toBe('(path.line [(lerp /o/origin:/0 (+ /o/origin:/0 /o/size:/0) 0.3) /o/origin:/1] [300 300])')
		})

		it('as `vec2.lerp` of the two points, where each end of the edge is one', () => {
			expect(onto('(path.polyline [0 0] [100 0] [100 100])', [99, 37])).toBe('(path.line (vec2.lerp /o/points:/1 /o/points:/2 0.37) [300 300])')
			// The edge that closes a polygon goes from its last point back to its first.
			expect(onto('(path.polygon [0 0] [100 0] [100 100])', [30, 31])).toBe('(path.line (vec2.lerp /o/points:/2 /o/points:/0 0.695) [300 300])')
		})

		it('as `vec2.midpoint` of the two points, at the middle of an edge', () => {
			expect(onto('(path.polygon [0 0] [100 0] [100 100])', [50, 51])).toBe('(path.line (vec2.midpoint /o/points:/2 /o/points:/0) [300 300])')
			expect(onto('(path.polyline [0 0] [100 0] [100 100])', [101, 50])).toBe('(path.line (vec2.midpoint /o/points:/1 /o/points:/2) [300 300])')
		})

		it('as a point that is only a point, let go on an edge, which stays a point', () => {
			const both = parse('{p = ^point [500 500] o = (path.polygon [0 0] [100 0] [100 100])}') as LetAST
			const snap = nearestSnap(snapPointsOf(both, env, sceneOf(both, env), new Set(['binding:p'])), [100.5, 30], 5)!
			const handle = gripAt(both, env, 'binding:p')!.handles[0]!
			const next = pulledOnto(both, both, env, 'binding:p', handle, snap)!
			expect(print(bound(next as LetAST).find(([name]) => name === 'p')![1])).toBe('^point (vec2.lerp /o/points:/1 /o/points:/2 0.3)')
		})

		it('as `line.project` onto a line of its own, which has no ends to go by', () => {
			const both = parse('{g = (line.at [0 0] 30) c = (path.line [200 200] [300 300])}') as LetAST
			const snap = nearestSnap(snapPointsOf(both, env, sceneOf(both, env), new Set(['binding:c'])), [200, 116], 5)!
			const next = linked(both, env, 'binding:c', 0, snap)!
			const c = (ast: AST) => print(bound(ast as LetAST).find(([name]) => name === 'c')![1])
			expect(c(next)).toBe('(path.line (line.project g [200.2 115.6]) [300 300])')
			// It stays on the line as the line turns, as near as it can be to where it was.
			const turned = parse(print(next).replace('(line.at [0 0] 30)', '(line.at [0 0] 90)'))
			expect(gripAt(turned, env, 'binding:c')!.handles.find(h => h.place === 0)!.at![0]).toBeCloseTo(0)
			// Dragged across, it goes along the line as far across as that.
			const start = gripAt(next, env, 'binding:c')!.handles.find(h => h.place === 0)!
			const dragged = changed(next, env, 'binding:c', start.to([300, 120], start.at!)).ast!
			expect(c(dragged)).toMatch(/^\(path\.line \(line\.project g \[300 173\.2050807\d*\]\) \[300 300\]\)$/)
		})

		it('is where two line primitives would cross if they went on, asked to go beyond, referring to both', () => {
			const src =
				'[point1 = ^point [432 -555] line2 = (style (path.line [564 -645] [852 -599]) {stroke: "#32db86" width: 11}) line1 = (style (path.line [523 -895] [747 -1292]) {stroke: "#32db86" width: 11})]'
			const root = parse(src) as LetAST
			const points = snapPointsOf(root, env, sceneOf(root, env), new Set(['binding:point1']))
			const crossing = points.find(({ label, beyond }) => label === 'intersection' && beyond === true)!
			expect(crossing).toBeDefined()
			// A place, as where they are is, without being asked to go beyond, and shown with both lines going on to it.
			expect(nearestSnap(points, crossing.at, 5)).toBe(crossing)
			expect(crossing.crossed).toHaveLength(2)
			const handle = gripAt(root, env, 'binding:point1')!.handles.find(({ place }) => place === 'self')!
			const next = pulledOnto(root, root, env, 'binding:point1', handle, crossing)!
			const written = print(bound(next as LetAST).find(([name]) => name === 'point1')![1])
			expect(written).toMatch(/^\^point \(line\.intersection \(line\.fromPoints .*line\d.*\) \(line\.fromPoints .*line\d.*\)\)$/)
			expect(written).toContain('line1')
			expect(written).toContain('line2')
			const [x, y] = valueOfRow(next, env, 'binding:point1') as number[]
			expect(Math.hypot(x! - crossing.at[0], y! - crossing.at[1])).toBeLessThan(1e-6)
		})

		it('is on past the ends of a line primitive, without being asked to go beyond, as as much of the way as that is', () => {
			const root = parse('{l = (style (path.line [0 0] [100 50]) {stroke: "#000"}) p = ^point [500 500]}') as LetAST
			const points = snapPointsOf(root, env, sceneOf(root, env), new Set(['binding:p']))
			const snap = nearestSnap(points, [151, 75], 5)!
			expect(snap.beyond).toBe(true)
			expect(snap.at[0]).toBeCloseTo(150.4, 0)
			const handle = gripAt(root, env, 'binding:p')!.handles.find(({ place }) => place === 'self')!
			const next = pulledOnto(root, root, env, 'binding:p', handle, snap)!
			// As much of the way as it is, past 1, which goes on past the end.
			expect(print(bound(next as LetAST).find(([name]) => name === 'p')![1])).toBe('^point (vec2.lerp /l/path:/start: /l/path:/end: 1.508)')
			// What is only an edge of something does not go on, unless asked to.
			const edge = parse('{o = (path.polygon [0 0] [100 50] [0 100]) p = ^point [500 500]}') as LetAST
			expect(nearestSnap(snapPointsOf(edge, env, sceneOf(edge, env), new Set(['binding:p'])), [151, 75], 5)).toBeNull()
		})

		it('goes on past the ends of an edge, once that has been snapped to, and is where it would cross others', () => {
			const root = parse('{o = (path.polygon [0 0] [100 0] [100 100]) q = (path.polyline [300 -50] [300 150]) p = ^point [500 500]}') as LetAST
			const points = snapPointsOf(root, env, sceneOf(root, env), new Set(['binding:p']))
			const tolerance = 5
			// Past the end of the top edge, it is nothing, until that edge has been snapped to.
			expect(nearestSnap(points, [200, 1], tolerance)).toBeNull()
			const onEdge = nearestSnap(points, [30, 1], tolerance)!
			const edge = lineSnappedTo(points, onEdge)!
			expect(edge).not.toBeNull()
			const acquired = withAcquired(points, [edge])
			const past = nearestSnap(acquired, [200, 1], tolerance)!
			expect(past.beyond).toBe(true)
			expect(past.at[1]).toBeCloseTo(0)
			// And where it would cross the line of the polyline, going on, which is a place.
			const crossing = acquired.find(({ label, at }) => label === 'intersection' && Math.hypot(at[0] - 300, at[1]) < 1e-6)
			expect(crossing).toBeDefined()
			expect(nearestSnap(acquired, [301, 2], tolerance)).toBe(crossing)
		})

		it('is not where a curve would go on, which only lines do', () => {
			const root = parse('{a = (path.line [0 0] [10 0]) b = (path.arc [100 100] 10 0 90) c = (path.line [200 200] [300 300])}') as LetAST
			const points = snapPointsOf(root, env, sceneOf(root, env), new Set(['binding:c']))
			expect(points.filter(({ beyond, label }) => beyond === true && label === 'intersection')).toEqual([])
		})

		it('on past the ends of a straight path, along `line.along` it, which goes on both ways', () => {
			const both = parse('{l = (path.line [0 0] [100 0]) g = (line.along l) c = (path.line [200 200] [300 300])}') as LetAST
			const [through, direction] = evaluate(parse('(line.along (path.line [0 0] [100 0]))'), env).value as [Vec, Vec]
			expect(through).toEqual([0, 0])
			expect(direction[0]).toBeCloseTo(1)
			expect(direction[1]).toBeCloseTo(0)
			// Well past where the path ends, it is still on the line.
			const snap = nearestSnap(snapPointsOf(both, env, sceneOf(both, env), new Set(['binding:c'])), [250, 1], 5)!
			expect(snap.at[1]).toBeCloseTo(0)
			const next = linked(both, env, 'binding:c', 0, snap)!
			expect(print(bound(next as LetAST).find(([name]) => name === 'c')![1])).toMatch(/^\(path\.line .*\bg\b.* \[300 300\]\)$/)
			// The path turned, it goes on the way the path goes now.
			const turned = parse(print(next).replace('(path.line [0 0] [100 0])', '(path.line [0 0] [0 100])'))
			expect(gripAt(turned, env, 'binding:c')!.handles.find(h => h.place === 0)!.at![0]).toBeCloseTo(0)
		})

		it('and stays on the edge, sliding along it, as it is dragged', () => {
			const both = parse('{o = (path.polygon [0 0] [100 0] [100 100]) c = (path.line [200 200] [300 300])}') as LetAST
			const snap = nearestSnap(snapPointsOf(both, env, sceneOf(both, env), new Set(['binding:c'])), [101, 30], 5)!
			const next = linked(both, env, 'binding:c', 0, snap)!
			const start = gripAt(next, env, 'binding:c')!.handles.find(h => h.place === 0)!
			const dragged = changed(next, env, 'binding:c', start.to([120, 60], start.at!)).ast!
			expect(print(bound(dragged as LetAST).find(([name]) => name === 'c')![1])).toBe('(path.line (vec2.lerp /o/points:/1 /o/points:/2 0.6) [300 300])')
			const moved = parse(print(dragged).replace('[100 100]', '[100 200]'))
			expect(gripAt(moved, env, 'binding:c')!.handles.find(h => h.place === 0)!.at).toEqual([100, 120])
		})

		it('only across, where a level or upright edge would go on, being only lined up with it', () => {
			// A named argument is reached by its name, whichever way a path says that.
			expect(onto('(path.rect [0 0] [100 40])', [130, 0.5], true)).toMatch(/^\(path\.line \[130 \/o\/origin:\/1\] \[300 300\]\)$/)
			expect(onto('(path.rect [0 0] [100 40])', [100.5, 60], true)).toMatch(/^\(path\.line \[\(\+ \/o\/origin:\/0 \/o\/size:\/0\) 60\] \[300 300\]\)$/)
			expect(onto('(path.rect [0 0] [100 40])', [-30, 0.5], true)).toMatch(/^\(path\.line \[-30 \/o\/origin:\/1\] \[300 300\]\)$/)
		})

		it('only across or down, anywhere along an axis of a circle, as it is through its center', () => {
			expect(onto('(path.circle [50 50] 20)', [130, 50.5])).toMatch(/^\(path\.line \[130 \/o\/center:\/1\] \[300 300\]\)$/)
			expect(onto('(path.circle [50 50] 20)', [50.5, -30])).toMatch(/^\(path\.line \[\/o\/center:\/0 -30\] \[300 300\]\)$/)
			// Between its center and its side, it is as much of the way from the one to the other.
			expect(onto('(path.circle [50 50] 20)', [60, 50.5])).toMatch(/^\(path\.line \[\(lerp \/o\/center:\/0 \(\+ \/o\/center:\/0 \/o\/radius:\) 0\.5\) \/o\/center:\/1\] \[300 300\]\)$/)
		})

		it('past the corners of a rect, along a side of it, only once that side has been gone over', () => {
			const both = parse('{o = (path.rect [0 0] [100 40]) c = (path.line [200 200] [300 300])}') as LetAST
			const points = snapPointsOf(both, env, sceneOf(both, env), new Set(['binding:c']))
			const put = (snap: SnapPoint) => print(bound(linked(both, env, 'binding:c', 0, snap) as LetAST).find(([name]) => name === 'c')![1])
			// Past its corner, a side is nothing to go by, as an edge of anything is not.
			expect(nearestSnap(points, [130, 0.5], 5)).toBeNull()
			expect(nearestSnap(points, [100.5, 60], 5)).toBeNull()
			// Gone over, between its corners, it is what is gone by from then on, and goes on.
			const [top] = acquirableAt(points, [30, 0.5], 5)
			// Over the middle of a side, which is a place, it is over the side as much as over that place.
			const [middle, right] = acquirableAt(points, [100.5, 20], 5)
			expect([top!.label, top!.to, middle!.at, middle!.to, right!.label, right!.to]).toEqual(['top', [100, 0], [100, 20], undefined, 'right', [100, 40]])
			// Over a corner, where two sides end, it is over neither of them.
			expect(acquirableAt(points, [100.5, 0.5], 5).map(({ at, to }) => [at, to])).toEqual([[[100, 0], undefined]])
			const gone = withAcquired(points, [top!, right!])
			expect(put(nearestSnap(gone, [130, 0.5], 5)!)).toMatch(/^\(path\.line \[130 \/o\/origin:\/1\] \[300 300\]\)$/)
			expect(put(nearestSnap(gone, [100.5, 60], 5)!)).toMatch(/^\(path\.line \[\(\+ \/o\/origin:\/0 \/o\/size:\/0\) 60\] \[300 300\]\)$/)
			// The other sides, which were not gone over, still end at their corners.
			expect(nearestSnap(gone, [130, 40.5], 5)).toBeNull()
		})

		it('and not past the vertices of a regular polygon, whose sides end there', () => {
			const gon = parse('{g = (path.ngon [0 0] 10 4 45)}')
			const sides = snapPointsOf(gon, env, sceneOf(gon, env))
			const top = 10 * Math.sin(Math.PI / 4)
			expect(nearestSnap(sides, [0, top + 1], 2)).toMatchObject({ label: 'edge' })
			expect(nearestSnap(sides, [30, top + 1], 2)).toBeNull()
		})

		it('and where it would go, if it went on: of a line primitive anyway, and of an edge when asked to', () => {
			expect(onto('(path.line [0 0] [100 100])', [150, 149], true)).toBe('(path.line (vec2.lerp /o/start: /o/end: 1.495) [300 300])')
			expect(onto('(path.line [0 0] [100 100])', [150, 149], false)).toBe('(path.line (vec2.lerp /o/start: /o/end: 1.495) [300 300])')
			const edge = parse('{o = (path.polygon [0 0] [100 100] [0 100]) c = (path.line [200 200] [300 300])}') as LetAST
			const points = snapPointsOf(edge, env, sceneOf(edge, env), new Set(['binding:c']))
			expect(nearestSnap(points, [150, 149], 5)).toBeNull()
			expect(nearestSnap(points, [150, 149], 5, true)?.beyond).toBe(true)
		})

		it('and goes on being there as the line moves', () => {
			const both = parse('{o = (path.line [0 0] [100 0]) c = (path.line [200 200] [300 300])}') as LetAST
			const snap = nearestSnap(snapPointsOf(both, env, sceneOf(both, env), new Set(['binding:c'])), [25, 1], 5)!
			const next = print(linked(both, env, 'binding:c', 0, snap)!).replace('(path.line [0 0] [100 0])', '(path.line [0 0] [0 100])')
			const moved = parse(next)
			const start = gripAt(moved, env, 'binding:c')!.handles.find(h => h.place === 0)!.at!
			expect(start[0]).toBeCloseTo(0)
			expect(start[1]).toBeCloseTo(25)
		})
	})

	describe('puts a place on what is moved on another, as much as another on it', () => {
		/** `shape` moved for its place `label` at `ownAt` to be on the corner of a rect at [100 0], and the program then. */
		const moved = (shape: string, label: string, ownAt: Vec): AST | null => {
			const both = parse(`{r = (path.rect [0 0] [100 40]) c = ${shape}}`)
			const own = snapPointsOf(both, env, sceneOf(both, env).filter(s => s.row === 'binding:c')).find(
				p => p.label === label && Math.hypot(p.at[0] - ownAt[0], p.at[1] - ownAt[1]) < 1e-6
			)!
			const corner = nearestSnap(snapPointsOf(both, env, sceneOf(both, env), new Set(['binding:c'])), [100, 0], 1)!
			return movedOnto(both, env, 'binding:c', own, corner)
		}
		/** Where the place `label` of `c` is in `source`, with `from` written as `to`. */
		const placeIn = (ast: AST, label: string, from: string, to: string): Vec[] => {
			const source = parse(print(ast).replace(from, to))
			return snapPointsOf(source, env, sceneOf(source, env).filter(s => s.row === 'binding:c'))
				.filter(p => p.label === label)
				.map(p => p.at)
		}
		const near = (places: Vec[], at: Vec) =>
			expect(places.some(p => Math.hypot(p[0] - at[0], p[1] - at[1]) < 1e-6)).toBe(true)

		it('which stays on it, whatever else of it changes', () => {
			const top = moved('(path.circle [100 -10] 10)', 'top', [100, -20])!
			near(placeIn(top, 'top', '] 10)', '] 25)'), [100, 0])
			const right = moved('(path.circle [90 0] 10)', 'right', [100, 0])!
			near(placeIn(right, 'right', '] 10)', '] 25)'), [100, 0])
			const corner = moved('(path.rect [80 -30] [20 30])', 'bottom right', [100, 0])!
			near(placeIn(corner, 'bottom right', '[20 30]', '[50 5]'), [100, 0])
		})

		it('and moves with what it is on', () => {
			const top = moved('(path.circle [100 -10] 10)', 'top', [100, -20])!
			near(placeIn(top, 'top', '[100 40]', '[150 40]'), [150, 0])
		})

		it('or is where it says it is, if it is that', () => {
			const center = moved('(path.circle [100 0] 10)', 'center', [100, 0])!
			near(placeIn(center, 'center', '[100 40]', '[150 40]'), [150, 0])
		})

		it('stays on it as it is pulled, with what it is on staying where it is', () => {
			const top = moved('(path.ellipse [100 -10] [10 10])', 'top', [100, -20])!
			// Twice as tall, from its top, as the box around it does it.
			const next = changed(top, env, 'binding:c', gripAt(top, env, 'binding:c')!.box!.scaled(1, 2, [100, 0])).ast!
			const rect = gripAt(next, env, 'binding:r')!.handles.find(h => h.place === 0)!.at!
			expect(rect).toEqual([0, 0])
			near(snapPointsOf(next, env, sceneOf(next, env).filter(s => s.row === 'binding:c')).filter(p => p.label === 'top').map(p => p.at), [100, 0])
		})

		it('or has a corner pulled onto it stay there, by what pulling it changed', () => {
			// Each corner of the box at [20 20] [40 40] onto the corner of the rect nearest it, none crossing the other side.
			const cases: [string, Vec, Vec][] = [
				['bottom right', [60, 60], [100, 40]],
				['top right', [60, 20], [100, 0]],
				['bottom left', [20, 60], [0, 40]],
			]
			for (const [name, from, to] of cases) {
				const both = parse('{r = (path.rect [0 0] [100 40]) c = (path.rect [20 20] [40 40])}')
				const handle = gripAt(both, env, 'binding:c')!.handles.find(h => h.name === name && h.at![0] === from[0] && h.at![1] === from[1])!
				const corner = nearestSnap(snapPointsOf(both, env, sceneOf(both, env), new Set(['binding:c'])), to, 1)!
				const pulled = changed(both, env, 'binding:c', handle.to(corner.at, handle.at!)).ast!
				const next = pulledOnto(pulled, both, env, 'binding:c', handle, corner)!
				expect(next).not.toBeNull()
				// And it goes with the rect.
				const moved = parse(print(next).replace('[0 0] [100 40]', '[10 5] [100 40]'))
				const at = gripAt(moved, env, 'binding:c')!.handles.find(h => h.name === name)!.at!
				expect(at[0]).toBeCloseTo(to[0] + 10)
				expect(at[1]).toBeCloseTo(to[1] + 5)
			}
		})

		it('or what is drawn from one place to another refers to both', () => {
			const both = parse('{a = (path.rect [0 0] [100 40]) b = (path.rect [200 60] [50 50])}') as LetAST
			const others = snapPointsOf(both, env, sceneOf(both, env))
			const from = nearestSnap(others, [100, 0], 1)!
			const to = nearestSnap(others, [200, 110], 1)!
			const started = drawnFrom(both, env, 'c', 'rect', from, to.at, false)
			const ended = drawnOnto(started, env, 'binding:c', to)!
			expect(ended).not.toBeNull()
			const corners = (source: string) => {
				const handles = gripAt(parse(source), env, 'binding:c')!.handles
				return ['top left', 'bottom right'].map(name => handles.find(h => h.name === name)!.at!)
			}
			const program = print(ended)
			// Each end goes with what it was drawn from, or to.
			const [start, end] = corners(program.replace('[0 0] [100 40]', '[10 5] [100 40]').replace('[200 60] [50 50]', '[220 70] [50 50]'))
			expect(start[0]).toBeCloseTo(110)
			expect(start[1]).toBeCloseTo(5)
			expect(end[0]).toBeCloseTo(220)
			expect(end[1]).toBeCloseTo(120)
		})

		it('keeps what its start was drawn along, when its end is drawn only across from something', () => {
			const root = parse('{a = (path.rect [0 0] [100 40])}') as LetAST
			const sides = snapPointsOf(root, env, sceneOf(root, env))
			// Its top and its right side go on, having been gone over.
			const points = withAcquired(sides, [...acquirableAt(sides, [30, 0.3], 3), ...acquirableAt(sides, [100.3, 12], 3)])
			// Begun along the top of `a`, past its right, and drawn up and left onto where its right side goes on.
			const start = nearestSnap(points, [150, 0.3], 3)!
			const end = nearestSnap(points, [100.3, -30], 3)!
			const started = drawnFrom(root, env, 'b', 'rect', start, end.at, false, 0.1)
			// Its bottom is the top of `a`: as far above it as it is high, by its own size, which stays a number.
			expect(print(started)).toMatch(/b = \(path\.rect \[100 \(- \/a\/origin:\/1 (?:\.\.\/)*size:\/1\)\] \[50 30\]\)/)
			const ended = drawnOnto(started, env, 'binding:b', end, 0.15)!
			expect(ended).not.toBeNull()
			expect(print(ended)).toMatch(/b = \(path\.rect \[\(\+ \/a\/origin:\/0 \/a\/size:\/0\) \(- \/a\/origin:\/1 (?:\.\.\/)*size:\/1\)\] \[50 30\]\)/)
			// Its bottom left is the top right of `a`: it goes with `a`, as it is, whatever size `a` comes to.
			const of = (source: string) => gripAt(parse(source), env, 'binding:b')!.handles
			const bottomLeft = (source: string) => of(source).find(h => h.name === 'bottom left')!.at
			expect(bottomLeft(print(ended).replace('[0 0] [100 40]', '[10 5] [120 80]'))).toEqual([130, 5])
			const size = (source: string) => { const [tl, br] = ['top left', 'bottom right'].map(n => of(source).find(h => h.name === n)!.at!); return [br[0] - tl[0], br[1] - tl[1]] }
			expect(size(print(ended).replace('[0 0] [100 40]', '[10 5] [120 80]'))).toEqual([50, 30])
		})

		it('from a corner, drawn back from it, stays at that corner by its own size, which stays a number', () => {
			const root = parse('{a = (path.rect [0 0] [100 40])}') as LetAST
			const corner = nearestSnap(snapPointsOf(root, env, sceneOf(root, env)), [100, 0], 1)!
			const drawn = drawnFrom(root, env, 'b', 'rect', corner, [60, -30], false, 0.1)
			expect(print(drawn)).toMatch(/b = \(path\.rect \[\(- \(\+ \/a\/origin:\/0 \/a\/size:\/0\) (?:\.\.\/)*size:\/0\) \(- \/a\/origin:\/1 (?:\.\.\/)*size:\/1\)\] \[40 30\]\)/)
			const bottomRight = gripAt(parse(print(drawn).replace('[40 30]', '[70 50]')), env, 'binding:b')!.handles.find(h => h.name === 'bottom right')!.at
			expect(bottomRight).toEqual([100, 0])
			const upRight = drawnFrom(root, env, 'b', 'rect', corner, [140, -30], false, 0.1)
			expect(print(upRight)).toMatch(/b = \(path\.rect \[\(\+ \/a\/origin:\/0 \/a\/size:\/0\) \(- \/a\/origin:\/1 (?:\.\.\/)*size:\/1\)\] \[40 30\]\)/)
		})

		it('drawn to a place from nowhere in particular, has its origin go by that, and its size stay a number', () => {
			const root = parse('{a = (path.rect [0 0] [100 40])}') as LetAST
			const corner = nearestSnap(snapPointsOf(root, env, sceneOf(root, env)), [100, 40], 1)!
			const started = drawnFrom(root, env, 'b', 'rect', { at: [50, 10], target: null, label: '' }, corner.at, false, 0.1)
			const ended = drawnOnto(started, env, 'binding:b', corner, 0.15)!
			expect(print(ended)).toMatch(/b = \(path\.rect \[\(- \(\+ \/a\/origin:\/0 \/a\/size:\/0\) (?:\.\.\/)*size:\/0\) \(- \(\+ \/a\/origin:\/1 \/a\/size:\/1\) (?:\.\.\/)*size:\/1\)\] \[50 30\]\)/)
		})

		it('and to a place its numbers, rounded as they are drawn, fall a little short of', () => {
			const both = parse('{a = (path.circle [100.5 50.5] 20)}') as LetAST
			const center = nearestSnap(snapPointsOf(both, env, sceneOf(both, env)), [100.5, 50.5], 1)!
			// Begun anywhere, with whole numbers only, as on a screen with one pixel to a unit.
			const started = drawnFrom(both, env, 'c', 'rect', { at: [20.3, 10.7], target: null, label: '' }, center.at, false, 1)
			expect(print(started)).toContain('(path.rect [20 11] [80 40])')
			expect(drawnOnto(started, env, 'binding:c', center)).toBeNull()
			const ended = drawnOnto(started, env, 'binding:c', center, 1.5)!
			expect(ended).not.toBeNull()
			const corner = gripAt(ended, env, 'binding:c')!.handles.find(h => h.name === 'bottom right')!.at!
			expect(corner).toEqual([100.5, 50.5])
		})

		it('goes with what it is on, rather than changing shape, as it is moved', () => {
			const both = parse('{a = (path.circle [0 0] 10) b = (path.circle [30 0] 20)}')
			const left = snapPointsOf(both, env, sceneOf(both, env).filter(s => s.row === 'binding:b')).find(p => p.label === 'left' && p.code !== undefined)!
			const right = nearestSnap(snapPointsOf(both, env, sceneOf(both, env), new Set(['binding:b'])), [10, 0], 1)!
			const on = movedOnto(both, env, 'binding:b', left, right)!
			// Worked back to, where it is goes by where what it is on is, and not by how big that is.
			const moved = changed(on, env, 'binding:b', gripAt(on, env, 'binding:b')!.move!([5, 7])).ast!
			const center = (row: string) => gripAt(moved, env, row)!.handles.find(h => h.name === 'center')!.at!
			expect(center('binding:a')).toEqual([5, 7])
			expect(center('binding:b')[0]).toBeCloseTo(35)
			expect(center('binding:b')[1]).toBeCloseTo(7)
			const radius = gripAt(moved, env, 'binding:b')!.handles.find(h => h.name === 'right')!.at!
			expect(radius[0] - center('binding:b')[0]).toBeCloseTo(20)
		})

		it('or has a radius pulled onto it go by where that is, as the side of a circle is worked out from it', () => {
			const both = parse('[s = (path.circle [100 0] 10) o = (path.circle [80 0] 40)]')
			const handle = gripAt(both, env, 'binding:o')!.handles.find(h => h.name === 'right')!
			const edge = nearestSnap(snapPointsOf(both, env, sceneOf(both, env), new Set(['binding:o'])), [110, 0], 1)!
			const pulled = changed(both, env, 'binding:o', handle.to(edge.at, handle.at!)).ast!
			const next = pulledOnto(pulled, both, env, 'binding:o', handle, edge)!
			expect(next).not.toBeNull()
			// The small one grown, the right of the large one is still where the right of the small one is.
			const grown = parse(print(next).replace('[100 0] 10)', '[100 0] 25)'))
			const right = gripAt(grown, env, 'binding:o')!.handles.find(h => h.name === 'right')!.at!
			expect(right[0]).toBeCloseTo(125)
		})

		it('and a center that is all a reference, as one drawn from another is', () => {
			const all = parse('[c = (path.circle [80 0] 10) s = (path.circle [100 0] 10) o = (path.circle /c/center: 40)]')
			const handle = gripAt(all, env, 'binding:o')!.handles.find(h => h.name === 'right')!
			const edge = nearestSnap(snapPointsOf(all, env, sceneOf(all, env), new Set(['binding:o'])), [110, 0], 1)!
			const pulled = changed(all, env, 'binding:o', handle.to(edge.at, handle.at!)).ast!
			const next = pulledOnto(pulled, all, env, 'binding:o', handle, edge)!
			expect(next).not.toBeNull()
			const grown = parse(print(next).replace('[100 0] 10)', '[100 0] 25)'))
			expect(gripAt(grown, env, 'binding:o')!.handles.find(h => h.name === 'right')!.at![0]).toBeCloseTo(125)
		})

		it('by a handle that is only a handle there, taken where it was before it was moved', () => {
			const before = parse('[o = (path.circle [0 0] 30) s = (path.circle [100 0] 10)]')
			const handle = snapPointsOf(before, env, sceneOf(before, env).filter(p => p.row === 'binding:o')).find(p => p.label === 'right' && p.code === undefined)!
			// Moved, as a canvas moves it, for its right [30 0] to be on the left of the other [90 0].
			const moved = changed(before, env, 'binding:o', gripAt(before, env, 'binding:o')!.move!([60, 0])).ast!
			const left = nearestSnap(snapPointsOf(moved, env, sceneOf(moved, env), new Set(['binding:o'])), [90, 0], 1)!
			const next = movedOnto(moved, env, 'binding:o', handle, left)!
			expect(next).not.toBeNull()
			const grown = parse(print(next).replace('[100 0] 10)', '[100 0] 20)'))
			expect(gripAt(grown, env, 'binding:o')!.handles.find(h => h.name === 'right')!.at![0]).toBeCloseTo(80)
		})

		it('or, for what is not moved by one thing that says where it is, by all it goes through, as it is', () => {
			const middle = moved('(path.line [100 0] [200 0])', 'middle', [150, 0])!
			expect(middle).not.toBeNull()
			near(placeIn(middle, 'middle', '[100 40]', '[150 40]'), [150, 0])
			const ends = gripAt(parse(print(middle).replace('[0 0] [100 40]', '[0 10] [100 40]')), env, 'binding:c')!.handles.map(h => h.at!)
			expect(Math.hypot(ends[1]![0] - ends[0]![0], ends[1]![1] - ends[0]![1])).toBeCloseTo(100)
		})
	})

	it('can be somewhere else along the same line, for what goes only one way to get to it', () => {
		const snap = nearestSnap(points, [12, 7], 2.5)!
		expect(alongSnapped(snap, [10, 3], 2.5)).toMatchObject({ at: [10, 3], line: [[10, 0], [10, 10]] })
		expect(alongSnapped(snap, [10, 3], 2.5)!.code).toBeDefined()
		expect(alongSnapped(nearestSnap(points, [10, 10], 1)!, [0, 0], 1)).toBeNull()
	})

	it('says what it is', () => {
		const label = (at: Vec, reach = 2) => nearestSnap(points, at, reach)?.label
		expect(label([100, 100])).toBe('center')
		expect(label([100, 90])).toBe('top')
		expect(label([0, 0])).toBe('top left')
		expect(label([5, 5])).toBe('center')
		expect(label([10, 3], 1.5)).toBe('right')
	})

	it('says what line it went along', () => {
		expect(nearestSnap(points, [11, 3], 1.5)).toMatchObject({
			at: [10, 3],
			target: null,
			label: 'right',
			line: [[10, 0], [10, 10]],
		})
	})

	it('finds the nearest, within reach', () => {
		expect(nearestSnap(points, [102, 101], 8)).toMatchObject({ at: [100, 100], target: 'binding:c/arg0' })
		expect(nearestSnap(points, [50, 50], 8)).toBeNull()
	})

	it('has a rect refer to the center it was drawn from', () => {
		const next = drawnFrom(root, env, 'x', 'rect', points.find(p => p.target === 'binding:c/arg0')!, [130, 120], false)
		expect(print(bound(next).at(-1)![1])).toBe('(path.rect /c/center: [30 20])')
		const [, , shape] = sceneOf(next, env)
		expect(gripAt(next, env, shape!.row)!.handles[0]!.at).toEqual([100, 110])
	})

	it('moves along with what it refers to', () => {
		const next = drawnFrom(root, env, 'x', 'rect', points.find(p => p.target === 'binding:c/arg0')!, [130, 120], false)
		const { ast } = changed(next, env, 'binding:c', gripAt(next, env, 'binding:c')!.move!([50, 0]))
		expect(gripAt(ast!, env, 'binding:x')!.handles[0]!.at).toEqual([150, 110])
	})

	it('has a polygon refer from its center, whichever way it goes', () => {
		const next = drawnFrom(root, env, 'x', 'ngon', points.find(p => p.target === 'binding:c/arg0')!, [90, 90], false)
		expect(print(bound(next).at(-1)![1])).toMatch(/^\(path\.ngon \/c\/center: /)
	})

	it('refers from there, whichever way it was drawn', () => {
		const start = points.find(p => p.target === 'binding:c/arg0')!
		const drawnAs = (tool: 'rect' | 'roundRect' | 'ellipse', to: Vec, even = false) =>
			print(bound(drawnFrom(root, env, 'x', tool, start, to, even)).at(-1)![1])
		expect(drawnAs('rect', [130, 120])).toBe('(path.rect /c/center: [30 20])')
		// Drawn back from there, it is short of it by its own size, so that it stays there as it grows.
		expect(drawnAs('rect', [90, 90])).toMatch(/^\(path\.rect \[\(- \S*c\/center:\/0 \S*size:\/0\) \(- \S*c\/center:\/1 \S*size:\/1\)\] \[10 10\]\)$/)
		expect(drawnAs('rect', [130, 90])).toMatch(/^\(path\.rect \[\S*c\/center:\/0 \(- \S*c\/center:\/1 \S*size:\/1\)\] \[30 10\]\)$/)
		expect(drawnAs('rect', [90, 90], true)).toMatch(/^\(path\.square \[\(- \S*c\/center:\/0 \S*size:\) \(- \S*c\/center:\/1 \S*size:\)\] 10\)$/)
		expect(drawnAs('roundRect', [90, 90])).toMatch(/^\(path\.roundRect \[\(- \S*c\/center:\/0 \S*size:\/0\) \(- \S*c\/center:\/1 \S*size:\/1\)\] \[10 10\] /)
		expect(drawnAs('ellipse', [120, 130])).toBe('(path.ellipse /c/center: [20 30])')
		expect(drawnAs('ellipse', [120, 130], true)).toBe('(path.circle /c/center: 30)')
	})

	describe('what no one argument says', () => {
		const at = (where: Vec) => nearestSnap(points, where, 0.5)!
		const refers = (where: Vec) => {
			const next = drawnFrom(root, env, 'x', 'ngon', at(where), [500, 500], false)
			return {
				code: print(bound(next).at(-1)![1]),
				center: gripAt(next, env, 'binding:x')!.handles.at(-1)!.at,
			}
		}

		it('is worked out from them', () => {
			expect(refers([10, 10])).toMatchObject({ center: [10, 10] })
			expect(refers([10, 10]).code).toContain('(+ /r/origin:/0 /r/size:/0)')
			expect(refers([5, 5]).center).toEqual([5, 5])
			expect(refers([10, 0]).center).toEqual([10, 0])
			expect(refers([110, 100]).center).toEqual([110, 100])
			expect(refers([100, 90]).center).toEqual([100, 90])
		})

		it('goes along with what it is worked out from', () => {
			const next = drawnFrom(root, env, 'x', 'ngon', at([10, 10]), [500, 500], false)
			const { ast } = changed(next, env, 'binding:r', gripAt(next, env, 'binding:r')!.move!([3, 4]))
			expect(gripAt(ast!, env, 'binding:x')!.handles.at(-1)!.at).toEqual([13, 14])
		})

		it('has a handle dragged to it refer too', () => {
			const next = linked(root, env, 'binding:c', 0, at([10, 10]))!
			expect(print(next)).toContain('(path.circle [(+ /r/origin:/0 /r/size:/0)')
			expect(gripAt(next, env, 'binding:c')!.handles.at(-1)!.at).toEqual([10, 10])
		})

		it('has only the value, when what it comes from is out of reach', () => {
			const hidden = parse('{p = [0 0] r = (path.rect p [10 10]) c = (path.circle [50 50] 1)}') as LetAST
			const near = nearestSnap(snapPointsOf(hidden, env, sceneOf(hidden, env)), [10, 10], 0.5)!
			const next = drawnFrom(hidden, env, 'x', 'ngon', near, [90, 90], false)
			expect(print(bound(next).at(-1)![1])).toMatch(/^\(path\.ngon \[10 10\]|\(path\.ngon \[\(\+/)
		})
	})

	describe('a handle', () => {
		const center = { at: [100, 100], target: 'binding:c/arg0', label: 'c center' } as const

		it('has what it was dragged to refer to it', () => {
			const next = linked(root, env, 'binding:r', 0, center)!
			expect(print(next)).toBe('[r = (path.rect /c/center: [10 10]) c = (path.circle [100 100] 10)]')
		})

		it('does not, for a place that no row says', () => {
			expect(linked(root, env, 'binding:r', 0, { at: [110, 100], target: null, label: '' })).toBeNull()
		})

		it('does not, for what already refers to it', () => {
			const around = parse('{c = (path.circle ../r/origin: 10) r = (path.rect [0 0] [10 10])}')
			expect(linked(around, env, 'binding:r', 0, { at: [0, 0], target: 'binding:c/arg0', label: '' })).toBeNull()
		})

		it('has nothing of its own row to snap to', () => {
			const others = snapPointsOf(root, env, sceneOf(root, env), new Set(['binding:c']))
			expect(others.every(p => p.target !== 'binding:c/arg0')).toBe(true)
			expect(others.length).toBeGreaterThan(0)
		})
	})

	describe('what is moving', () => {
		const moved = (src: string, row: string) => {
			const before = parse(src)
			const { ast } = changed(before, env, row, gripAt(before, env, row)!.move!([5, 5]))
			return [...rowsChanged(before, ast!, env)]
		}

		it('is the row itself', () => {
			expect(moved('{a = (path.circle [0 0] 1) b = (path.circle [9 9] 1)}', 'binding:a')).toEqual(['binding:a'])
		})

		it('is what refers to it, as well', () => {
			expect(
				moved('{a = (path.circle [0 0] 1) b = (path.rect ../a/center: [1 1]) c = (path.circle [9 9] 1)}', 'binding:a')
			).toEqual(['binding:a', 'binding:b'])
		})

		it('is what has another name, and what it is another name of', () => {
			expect(moved('{a = (path.circle [0 0] 1) b = a}', 'binding:b')).toEqual(['binding:a', 'binding:b'])
		})

		it('is the row that holds what was taken hold of', () => {
			const before = parse('{a = (path.circle [0 0] 1)}')
			const { ast } = changed(before, env, 'binding:a/arg0', [{ route: [], value: [5, 5] }])
			expect([...rowsChanged(before, ast!, env)]).toEqual(['binding:a'])
		})
	})

	it('has only the value, for a place that no row says', () => {
		expect(print(bound(drawnFrom(root, env, 'x', 'rect', { at: [10, 10], target: null, label: '' }, [20, 20], false)).at(-1)![1])).toBe(
			'(path.rect [10 10] [10 10])'
		)
	})
})

describe('what a handle has changed', () => {
	const readout = (src: string, index: number, to: Vec, row = 'binding:c') => {
		const root = parse(src)
		const changes = gripAt(root, env, row)!.handles[index]!.to(to, to)
		return readoutOf(changed(root, env, row, changes).ast!, env, row, changes, root)
	}

	it('is what it is called, and what it is now', () => {
		expect(readout('{c = (path.circle [0 0] 10)}', 0, [30, 0])).toEqual(['Radius 30'])
		expect(readout('{c = (path.circle [0 0] 10)}', 1, [5, 6])).toEqual(['Center 5, 6'])
	})

	it('has each thing, once', () => {
		expect(readout('{c = (path.rect [0 0] [10 10])}', 4, [-5, -6])).toEqual([
			'X -5',
			'Width 15',
			'Y -6',
			'Height 16',
		])
	})

	it('leaves out what is not any different', () => {
		expect(readout('{c = (path.rect [0 0] [10 10])}', 7, [20, 30])).toEqual(['Width 20', 'Height 30'])
	})

	it('is only the part of a vector that was taken hold of', () => {
		expect(readout('{c = (path.rect [0 0] [10 10])}', 2, [25, 99])).toEqual(['Width 25'])
		expect(readout('{c = (path.rect [0 0] [10 10])}', 3, [99, 25])).toEqual(['Height 25'])
		expect(readout('{c = (path.rect [0 0] [10 10])}', 0, [-5, 99])).toEqual(['X -5', 'Width 15'])
		expect(readout('{c = (path.ellipse [0 0] [10 20])}', 0, [30, 99])).toEqual(['Width 30'])
	})

	it('has what it is, until anything is different', () => {
		expect(readout('{c = (path.circle [0 0] 10)}', 0, [10, 0])).toEqual(['Radius 10'])
	})

	it('comes to what it refers to, as well', () => {
		expect(readout('{r = 10 c = (path.circle [0 0] r)}', 0, [30, 0])).toEqual(['Radius 30'])
	})

	it('goes down to the call that makes a matrix', () => {
		expect(readout('{c = (path.transform (path.circle [0 0] 1) (mat2d.rotate 0))}', 0, [0, 80])).toEqual([
			'Angle 90',
		])
	})

	it('leaves out what is not numbers', () => {
		expect(readout('{c = (path.d "M 0,0 L 10,0")}', 1, [5, 5])).toEqual([])
	})

	it('is rounded to read', () => {
		const root = parse('{c = (path.circle [0 0] 1)}')
		const next = parse('{c = (path.circle [0 0] 1.23456)}')
		const changes = gripAt(root, env, 'binding:c')!.handles[0]!.to([9, 0], [9, 0])
		expect(readoutOf(next, env, 'binding:c', changes)).toEqual(['Radius 1.235'])
	})
})

describe('a square', () => {
	it('is a rect, on the way', () => {
		expect(expandLadder(parse('(path.square [1 2] (+ 1 2))'), env).map(print)[1]).toBe(
			'(path.rect [1 2] [(+ 1 2) (+ 1 2)])'
		)
	})

	it('can be referred to, by its corners', () => {
		const root = parse('{s = (path.square [10 10] 20) c = (path.circle [0 0] 1)}') as LetAST
		const near = nearestSnap(snapPointsOf(root, env, sceneOf(root, env)), [30, 30], 0.5)!
		const next = drawnFrom(root, env, 'x', 'ngon', near, [90, 90], false)
		expect(gripAt(next, env, 'binding:x')!.handles.at(-1)!.at).toEqual([30, 30])
	})

	it('refers from where it starts, as far short of that as it is drawn the other way', () => {
		const root = parse('{c = (path.circle [100 100] 10)}') as LetAST
		const center = nearestSnap(snapPointsOf(root, env, sceneOf(root, env)), [100, 100], 1)!
		const drawnAs = (to: Vec) => print(bound(drawnFrom(root, env, 'x', 'rect', center, to, true)).at(-1)![1])
		expect(drawnAs([130, 120])).toBe('(path.square /c/center: 30)')
		expect(drawnAs([70, 80])).toMatch(/^\(path\.square \[\(- \S*c\/center:\/0 \S*size:\) \(- \S*c\/center:\/1 \S*size:\)\] 30\)$/)
		expect(drawnAs([130, 80])).toMatch(/^\(path\.square \[\S*c\/center:\/0 \(- \S*c\/center:\/1 \S*size:\)\] 30\)$/)
	})
})

describe('how finely a pointer says anything', () => {
	it('goes by the zoom and the screen, in powers of ten', () => {
		expect(dragStep(1, 1)).toBe(1)
		expect(dragStep(1, 2)).toBeCloseTo(0.1)
		expect(dragStep(4, 1)).toBeCloseTo(0.1)
		expect(dragStep(20, 1)).toBeCloseTo(0.01)
		expect(dragStep(0.05, 1)).toBe(10)
	})

	it('rounds without leaving anything behind', () => {
		expect(roundedTo(88.490715445, 0.1)).toBe(88.5)
		expect(roundedTo(0.30000000000000004, 0.1)).toBe(0.3)
		expect(roundedTo(137.86, 1)).toBe(138)
		expect(roundedTo(137.86, 10)).toBe(140)
	})

	it('rounds what is to change, wherever a number is in it', () => {
		const unset = Symbol.for('glisp.unset')
		expect(
			roundedChanges(
				[
					{ route: [0], value: [1.234, unset] },
					{ route: [1], value: 'M 1.234,5.678 A 1.234,1.234 0 0 1 2,3 Z' },
				],
				0.1
			)
		).toEqual([
			{ route: [0], value: [1.2, unset] },
			{ route: [1], value: 'M 1.2,5.7 A 1.2,1.2 0 0 1 2,3 Z' },
		])
	})
})

describe('color', () => {
	const value = (src: string) => evaluate(parse(src), env).value

	it('is made of what it has', () => {
		expect(value('(color.rgb 1 0 0)')).toBe('#ff0000')
		expect(value('(color.gray 0)')).toBe('#000000')
		expect(value('(color.hsl 120 1 0.5)')).toBe('#00ff00')
		expect(value('(color.alpha (color.rgb 1 0 0) 0.5)')).toBe('#ff000080')
	})

	it('is worked out from others', () => {
		expect(value('(color.invert "#000000")')).toBe('#ffffff')
		expect(value('(color.mix "#000000" "#ffffff" 0)')).toBe('#000000')
		expect(value('(color.mix "#000000" "#ffffff" 1)')).toBe('#ffffff')
		const lighter = value('(color.brighten "#444444" 1)') as string
		expect(lighter > '#444444').toBe(true)
		expect((value('(color.darken "#444444" 1)') as string) < '#444444').toBe(true)
	})

	it('is a type that what is not one falls back from', () => {
		expect(value('^color "#ff0000"')).toBe('#ff0000')
		expect(value('^color "red"')).toBe('red')
		expect(value('^color 1')).toBe('#000000')
	})

	it('goes back through what it was made of', () => {
		const edited = (src: string, color: string) => {
			const root = parse(src)
			const [slot] = viewOf(root, env).slots
			return print(solve(root, env, slot!.ast, color).ast!)
		}
		expect(edited('{c = (color.gray 0)}', '#ffffff')).toContain('(color.gray 1)')
		expect(edited('{c = (color.invert "#000000")}', '#000000')).toContain('(color.invert "#ffffff")')
	})
})

describe('painting', () => {
	const row = 'binding:c'
	const root = parse('{c = (path.circle [0 0] 10)}')

	it('is drawn as it says', () => {
		const painted = parse('{c = (style (path.circle [0 0] 10) {fill: "#ff0000" stroke: "none" width: 2})}')
		expect(sceneOf(painted, env)[0]!.paint).toMatchObject({ fill: '#ff0000', stroke: 'none', width: 2 })
		expect(sceneOf(root, env)[0]!.paint).toBeUndefined()
	})

	it('wraps what has none, and goes on in it', () => {
		const once = withPaint(root, env, row, { fill: '#ff0000' })
		expect(print(once)).toBe('[c = (style (path.circle [0 0] 10) {fill: "#ff0000"})]')
		const twice = withPaint(once, env, row, { stroke: '#000000', width: 2 })
		expect(print(twice)).toBe('[c = (style (path.circle [0 0] 10) {fill: "#ff0000" stroke: "#000000" width: 2})]')
	})

	it('says how its line ends, turns and breaks', () => {
		const line = withPaint(root, env, row, { stroke: '#000000', cap: 'round', dash: [4, 2] })
		expect(print(line)).toBe('[c = (style (path.circle [0 0] 10) {stroke: "#000000" cap: "round" dash: [4 2]})]')
		expect(sceneOf(line, env)[0]!.paint).toMatchObject({ cap: 'round', join: 'miter', dash: [4, 2] })
		expect(evaluate(line, env).diagnostics).toEqual([])
		expect(print(withPaint(line, env, row, { cap: 'butt', join: 'bevel' }))).toBe(
			'[c = (style (path.circle [0 0] 10) {stroke: "#000000" join: "bevel" dash: [4 2]})]'
		)
	})

	it('has an icon for each way a line ends and turns, where an editor can read it', () => {
		expect(enumIconsOf(lineCapType)).toHaveLength(LINE_CAPS.length)
		expect(enumIconsOf(lineJoinType)).toHaveLength(LINE_JOINS.length)
		const call = parse('(style (path.line [0 0] [1 1]) {cap: "round"})')
		const paint = viewOf(call, env).slots.find(s => s.key === 'arg1')!
		const slot = viewOf(paint.ast, paint.env, paint.expected).slots.find(s => s.key === 'field:cap')!
		expect(viewOf(slot.ast, slot.env, slot.expected).editor).toMatchObject({
			kind: 'enum',
			value: 'round',
			icons: enumIconsOf(lineCapType),
		})
	})

	it('has what is passed by name, and takes what it was given in order', () => {
		const given = parse('{c = (style (path.circle [0 0] 10) {fill: "#ff0000" stroke: "#000000" width: 2 cap: "round"})}')
		expect(print(withPaint(given, env, row, { width: 3 }))).toBe(
			'[c = (style (path.circle [0 0] 10) {fill: "#ff0000" stroke: "#000000" width: 3 cap: "round"})]'
		)
	})

	it('is let go of, once there is nothing to it', () => {
		const once = withPaint(root, env, row, { fill: '#ff0000' })
		expect(print(withPaint(once, env, row, { fill: 'none' }))).toBe('[c = (path.circle [0 0] 10)]')
	})

	it('keeps what a color refers to, that is not being changed', () => {
		const refers = parse('{k = "#00ff00" c = (style (path.circle [0 0] 1) {fill: k stroke: "none" width: 0})}')
		expect(print(withPaint(refers, env, row, { width: 3 }))).toContain('(style (path.circle [0 0] 1) {fill: k width: 3})')
	})

	it('has handles as what it is the style of has', () => {
		const painted = withPaint(root, env, row, { fill: '#ff0000' })
		const handle = gripAt(painted, env, row)!.handles[0]!
		expect(print(changed(painted, env, row, handle.to([30, 0], [30, 0])).ast!)).toContain('(path.circle [0 0] 30)')
		expect(print(changed(painted, env, row, gripAt(painted, env, row)!.move!([1, 2])).ast!)).toContain('(path.circle [1 2] 10)')
	})

	it('is nothing a path knows about', () => {
		const styled = evaluate(parse('(style (path.rect [0 0] [1 1]) {fill: "#ff0000" stroke: "none" width: 0})'), env).value
		expect(isPath(styled)).toBe(false)
		expect(iconOfPath(styled)).toMatch(/^paint:#ff0000\|none\|M/)
	})

	it('is looked past, to inspect what is in it', () => {
		const painted = withPaint(root, env, row, { fill: '#ff0000' })
		expect(paintedRow(painted, env, row)).toBe('binding:c/arg0')
		expect(paintedRow(root, env, row)).toBe('binding:c')
	})

	it('is what things in it can still be snapped to, and refer to', () => {
		const painted = withPaint(root, env, row, { fill: '#ff0000' }) as LetAST
		const points = snapPointsOf(painted, env, sceneOf(painted, env))
		const center = points.find(p => p.target !== null)!
		expect(center.target).toBe('binding:c/arg0/arg0')
		const next = drawnFrom(painted, env, 'x', 'rect', center, [20, 20], false)
		expect(print(bound(next).at(-1)![1])).toBe('(path.rect /c/path:/center: [20 20])')
		expect(gripAt(next, env, 'binding:x')!.handles[4]!.at).toEqual([0, 0])
	})

	it('comes along when it is evaluated', () => {
		const painted = '(style (path.rect [0 0] [1 1]) {fill: "#ff0000" stroke: "none" width: 0})'
		expect(print(toAst(evaluate(parse(painted), env).value, env))).toBe(
			'(style (path.d "M 0,0 L 1,0 L 1,1 L 0,1 Z") {fill: "#ff0000" width: 0})'
		)
	})
})

describe('rowsWithin', () => {
	const scene = sceneOf(
		parse('{a = (path.rect [0 0] [10 10]) b = (path.rect [20 20] [10 10]) p = ^point [50 50]}'),
		env
	)

	it('has what it touches, whichever way it was drawn', () => {
		expect(rowsWithin(scene, [5, 5], [25, 25])).toEqual(['binding:a', 'binding:b'])
		expect(rowsWithin(scene, [25, 25], [5, 5])).toEqual(['binding:a', 'binding:b'])
		expect(rowsWithin(scene, [12, 12], [18, 18])).toEqual([])
		expect(rowsWithin(scene, [49, 49], [51, 51])).toEqual(['binding:p'])
	})

	it('has what is only a line when it touches the line, and not inside of it, where it is filled', () => {
		const around = sceneOf(
			parse('{line = (style (path.rect [0 0] [100 100]) {stroke: "#000000"}) fill = (style (path.rect [200 0] [100 100]) {fill: "#000000"})}'),
			env
		)
		expect(rowsWithin(around, [40, 40], [60, 60])).toEqual([])
		expect(rowsWithin(around, [90, 40], [110, 60])).toEqual(['binding:line'])
		expect(rowsWithin(around, [-10, -10], [110, 110])).toEqual(['binding:line'])
		expect(rowsWithin(around, [240, 40], [260, 60])).toEqual(['binding:fill'])
	})
})

describe('grips', () => {
	const row = 'binding:c'
	/** What taking the handle at `index` to `to` makes of the program. */
	const pulled = (src: string, index: number, to: Vec, from: Vec = to, at = row) => {
		const root = parse(src)
		const handle = gripAt(root, env, at)!.handles[index]!
		const { ast, problem } = changed(root, env, at, handle.to(to, from))
		return ast === null ? problem : print(ast)
	}
	const kinds = (src: string) => gripAt(parse(src), env, row)!.handles.map(h => h.kind)

	it('are where the arguments say', () => {
		expect(gripAt(parse('{r = 10 c = (path.circle [100 100] r)}'), env, row)!.handles.map(h => h.at)).toEqual([
			[110, 100],
			[100, 100],
		])
		expect(gripAt(parse('{c = 1}'), env, row)).toBeNull()
	})

	it('go back to what the arguments come from', () => {
		const source = '{r = 10 c = (path.circle [100 100] r)}'
		expect(pulled(source, 0, [130, 100])).toBe('[r = 30 c = (path.circle [100 100] r)]')
		expect(pulled(source, 1, [5, 6])).toBe('[r = 10 c = (path.circle [5 6] r)]')
	})

	it('stop at a pin', () => {
		expect(pulled('{r = @10 c = (path.circle [100 100] r)}', 0, [130, 100])).toBe('locked')
	})

	it('pull an ellipse one way at a time', () => {
		const source = '{c = (path.ellipse [0 0] [10 20])}'
		expect(kinds(source)).toEqual(['arrow', 'arrow', 'direction', 'translate'])
		expect(pulled(source, 0, [30, 99])).toBe('[c = (path.ellipse [0 0] [30 20])]')
		expect(pulled(source, 1, [99, 40])).toBe('[c = (path.ellipse [0 0] [10 40])]')
	})

	it('resize a rect by a corner, the opposite one staying where it is', () => {
		const source = '{c = (path.rect [0 0] [10 10])}'
		expect(pulled(source, 4, [-5, -6])).toBe('[c = (path.rect [-5 -6] [15 16])]')
		expect(pulled(source, 5, [20, -6])).toBe('[c = (path.rect [0 -6] [20 16])]')
		expect(pulled(source, 6, [-5, 20])).toBe('[c = (path.rect [-5 0] [15 20])]')
		expect(pulled(source, 7, [20, 30])).toBe('[c = (path.rect [0 0] [20 30])]')
	})

	it('resize a rect about its center, when asked to', () => {
		const root = parse('{c = (path.rect [0 0] [10 10])}')
		const symmetric = (index: number, to: Vec) => {
			const handle = gripAt(root, env, row)!.handles[index]!
			return print(changed(root, env, row, handle.to(to, to, { symmetric: true })).ast!)
		}
		expect(symmetric(2, [12, 99])).toBe('[c = (path.rect [-2 0] [14 10])]')
		expect(symmetric(0, [-2, 99])).toBe('[c = (path.rect [-2 0] [14 10])]')
		expect(symmetric(3, [99, 15])).toBe('[c = (path.rect [0 -5] [10 20])]')
		expect(symmetric(7, [12, 15])).toBe('[c = (path.rect [-2 -5] [14 20])]')
	})

	it('take a rect by the middle of each side, the far side staying where it is', () => {
		const source = '{c = (path.rect [0 0] [10 10])}'
		expect(gripAt(parse(source), env, row)!.handles.slice(0, 4).map(h => [h.kind, h.at])).toEqual([
			['offset', [0, 5]],
			['offset', [5, 0]],
			['offset', [10, 5]],
			['offset', [5, 10]],
		])
		expect(pulled(source, 0, [-5, 99])).toBe('[c = (path.rect [-5 0] [15 10])]')
		expect(pulled(source, 1, [99, -5])).toBe('[c = (path.rect [0 -5] [10 15])]')
		expect(pulled(source, 2, [20, 99])).toBe('[c = (path.rect [0 0] [20 10])]')
		expect(pulled(source, 3, [99, 20])).toBe('[c = (path.rect [0 0] [10 20])]')
	})

	it('take a point of as many as there are', () => {
		const source = '{c = (path.polyline [0 0] [1 1] [2 2])}'
		expect(kinds(source)).toEqual(['point', 'point', 'point', 'offset', 'offset'])
		expect(pulled(source, 2, [5, 5])).toBe('[c = (path.polyline [0 0] [1 1] [5 5])]')
	})

	it('take an edge as the two points it is between, moved alike', () => {
		const polyline = '{c = (path.polyline [0 0] [10 0] [10 10])}'
		const edges = gripAt(parse(polyline), env, row)!.handles.filter(h => h.between)
		expect(edges.map(h => h.between)).toEqual([['arg0', 'arg1'], ['arg1', 'arg2']])
		expect(pulled(polyline, 4, [5, 3], [5, 0])).toBe('[c = (path.polyline [0 0] [10 3] [10 13])]')
		const polygon = '{c = (path.polygon [0 0] [10 0] [10 10])}'
		expect(gripAt(parse(polygon), env, row)!.handles.filter(h => h.between).map(h => h.between)).toEqual([
			['arg0', 'arg1'],
			['arg1', 'arg2'],
			['arg2', 'arg0'],
		])
		expect(pulled(polygon, 5, [2, 5], [5, 5])).toBe('[c = (path.polygon [-3 0] [10 0] [7 10])]')
	})

	it('have a whole number of sides, of at least three, on an ngon', () => {
		const [, , sides] = viewOf(parse('(path.ngon [0 0] 10 6)'), env).slots
		expect(sides!.numberOptions).toEqual({ min: 3, step: 1 })
	})

	it('count the sides of an ngon by how far round', () => {
		const source = '{c = (path.ngon [0 0] 10 6)}'
		expect(kinds(source)).toEqual(['point', 'dia', 'direction', 'translate'])
		expect(pulled(source, 1, [0, 50])).toBe('[c = (path.ngon [0 0] 10 4)]')
	})

	it('turn the ends of an arc by the short way', () => {
		const source = '{c = (path.arc [0 0] 10 170 200)}'
		expect(pulled(source, 2, [-10, -1])).toMatch(/\(path\.arc \[0 0\] 10 170 18\d\.\d+\)/)
	})

	it('take a curve by where it goes through, where what pulls it is in the same place', () => {
		const source = '{c = (path.cubic [0 0] [0 0] [5 5] [9 0])}'
		const { handles } = gripAt(parse(source), env, row)!
		const atStart = handles.flatMap((h, i) => (h.at![0] === 0 ? [i] : []))
		// The last of them is what is found first.
		expect(pulled(source, atStart.at(-1)!, [1, 1])).toBe('[c = (path.cubic [1 1] [0 0] [5 5] [9 0])]')
	})

	it('take a square by a corner or side, as one size', () => {
		const source = '{c = (path.square [0 0] 10)}'
		expect(pulled(source, 0, [20, 99])).toBe('[c = (path.square [0 0] 20)]')
		expect(pulled(source, 1, [99, 30])).toBe('[c = (path.square [0 0] 30)]')
		expect(pulled(source, 2, [-5, -2])).toBe('[c = (path.square [-5 -5] 15)]')
		expect(pulled(source, 3, [20, 40])).toBe('[c = (path.square [0 0] 40)]')
		const root = parse(source)
		expect(print(changed(root, env, row, gripAt(root, env, row)!.move!([3, 4])).ast!)).toBe('[c = (path.square [3 4] 10)]')
	})

	it('show what controls a curve', () => {
		const grip = gripAt(parse('{c = (path.cubic [0 0] [1 0] [2 0] [3 0])}'), env, row)!
		expect(grip.handles).toHaveLength(4)
		expect(grip.guides).toHaveLength(2)
	})

	it('take a point that is all there is', () => {
		expect(pulled('{c = ^point [1 2]}', 0, [5, 6])).toBe('[c = ^point [5 6]]')
		expect(pulled('{d = ^point [1 2] c = d}', 0, [5, 6])).toBe('[c = d d = ^point [5 6]]')
	})

	describe('a path as its data', () => {
		const data = (src: string) => print(toAst(evaluate(parse(src), env).value, env))

		it('is what a path is written as', () => {
			expect(data('(path.rect [0 0] [10 10])')).toBe('(path.d "M 0,0 L 10,0 L 10,10 L 0,10 Z")')
		})

		it('comes to the same path', () => {
			const again = evaluate(parse(data('(path.ellipse [0 0] [10 20])')), env).value
			expect(print(toAst(again, env))).toBe(data('(path.ellipse [0 0] [10 20])'))
		})

		it('is taken by its vertices', () => {
			const source = '{c = (path.d "M 0,0 L 10,0")}'
			// And what is between them, for the tool that goes by those.
			expect(kinds(source)).toEqual(['point', 'point', 'offset'])
			expect(pulled(source, 1, [5, 5])).toBe('[c = (path.d "M 0,0 L 5,5")]')
		})

		it('is moved as a whole', () => {
			const root = parse('{c = (path.d "M 0,0 L 10,0")}')
			const { ast } = changed(root, env, row, gripAt(root, env, row)!.move!([1, 2]))
			expect(print(ast!)).toBe('[c = (path.d "M 1,2 L 11,2")]')
		})

		it('moves an arc by where it goes, leaving its radii', () => {
			const root = parse(`{c = ${data('(path.ellipse [0 0] [10 20])')}}`)
			const { ast } = changed(root, env, row, gripAt(root, env, row)!.move!([1, 2]))
			expect(print(ast!)).toBe('[c = (path.d "M 11,2 A 10,20 0 0 1 -9,2 A 10,20 0 0 1 11,2 Z")]')
		})

		describe('with a curve', () => {
			const source = '{c = (path.d "M 0,0 C 1,0 2,0 3,0")}'

			it('is taken by what controls it too, with lines to them', () => {
				const grip = gripAt(parse(source), env, row)!
				expect(grip.handles.filter(h => !h.segment).map(h => h.at)).toEqual([[0, 0], [1, 0], [2, 0], [3, 0]])
				expect(grip.guides).toHaveLength(2)
			})

			it('takes the controls along with a vertex', () => {
				expect(pulled(source, 3, [13, 0])).toBe('[c = (path.d "M 0,0 C 1,0 12,0 13,0")]')
				expect(pulled(source, 0, [10, 0])).toBe('[c = (path.d "M 10,0 C 11,0 2,0 3,0")]')
			})

			it('moves a control on its own', () => {
				expect(pulled(source, 1, [5, 5])).toBe('[c = (path.d "M 0,0 C 5,5 2,0 3,0")]')
			})
		})

		it('is the last rung, from a circle on', () => {
			const ladder = expandLadder(parse('(path.circle [0 0] 5)'), env).map(print)
			expect(ladder.at(-1)).toBe('(path.ellipse [0 0] [5 5])')
			expect(data(ladder.at(-1)!)).toMatch(/^\(path\.d "M 5,0 A/)
		})
	})

	describe('a path through its anchors', () => {
		const source = '{c = (path.anchors [[0 0] {at: [10 0] in: [5 0] out: [15 0]} (+ [20 0] [0 0])])}'
		const data = (src: string) => print(toAst(evaluate(parse(src), env).value, env))

		it('goes straight through a place, and curves toward handles', () => {
			expect(data('(path.anchors [[0 0] [10 0] [10 10]] closed: true)')).toBe('(path.d "M 0,0 L 10,0 L 10,10 Z")')
			expect(data('(path.anchors [[0 0] {at: [10 0] in: [5 0]}])')).toBe('(path.d "M 0,0 C 0,0 5,0 10,0")')
		})

		it('has its data as its next rung', () => {
			expect(expandLadder(parse('(path.anchors [[0 0] [10 0]])'), env).map(print).at(-1)).toBe(
				'(path.d "M 0,0 L 10,0")'
			)
		})

		it('is taken by each place, with its handles, which have lines to them', () => {
			const grip = gripAt(parse(source), env, row)!
			expect(grip.handles.map(h => h.at)).toEqual([[0, 0], [5, 0], [15, 0], [10, 0], [20, 0]])
			expect(grip.handles.map(h => h.control ?? false)).toEqual([false, true, true, false, false])
			expect(grip.guides).toHaveLength(2)
		})

		it('moves a place with its handles, and only that anchor', () => {
			expect(pulled(source, 3, [10, 5])).toBe(
				'[c = (path.anchors [[0 0] {at: [10 5] in: [5 5] out: [15 5]} (+ [20 0] [0 0])])]'
			)
			expect(pulled(source, 0, [1, 2])).toBe(
				'[c = (path.anchors [[1 2] {at: [10 0] in: [5 0] out: [15 0]} (+ [20 0] [0 0])])]'
			)
		})

		it('keeps a handle going the other way from the one across from it, which is moved', () => {
			expect(pulled(source, 2, [10, 10])).toBe(
				'[c = (path.anchors [[0 0] {at: [10 0] in: [10 -5] out: [10 10]} (+ [20 0] [0 0])])]'
			)
		})

		it('is moved as a whole', () => {
			const root = parse('{c = (path.anchors [[0 0] {at: [10 0] out: [15 0]}])}')
			const { ast } = changed(root, env, row, gripAt(root, env, row)!.move!([1, 2]))
			expect(print(ast!)).toBe('[c = (path.anchors [[1 2] {at: [11 2] out: [16 2]}])]')
		})
	})

	describe('a transformed path', () => {
		it('is taken by its matrix, as written out', () => {
			const source = '{c = (path.transform (path.circle [0 0] 1) [1 0 0 1 10 20])}'
			expect(kinds(source)).toEqual(['path', 'point', 'point', 'point', 'translate'])
			expect(pulled(source, 4, [30, 40])).toBe(
				'[c = (path.transform (path.circle [0 0] 1) [1 0 0 1 30 40])]'
			)
			expect(pulled(source, 3, [170, 180])).toBe(
				'[c = (path.transform (path.circle [0 0] 1) [2 0 0 2 10 20])]'
			)
		})

		it('is turned by a ring, from where it was taken', () => {
			const next = pulled('{c = (path.transform (path.circle [0 0] 1) [1 0 0 1 0 0])}', 0, [0, 40], [40, 0])!
			const [, a, b] = /\[(\S+) (\S+) /.exec(next.slice(next.indexOf('1)')))!
			expect(Number(a)).toBeCloseTo(0)
			expect(Number(b)).toBeCloseTo(1)
		})

		it('is taken by the call that makes the matrix', () => {
			expect(pulled('{c = (path.transform (path.circle [0 0] 1) (mat2d.translate [1 2]))}', 0, [5, 6])).toBe(
				'[c = (path.transform (path.circle [0 0] 1) (mat2d.translate [5 6]))]'
			)
			expect(pulled('{c = (path.transform (path.circle [0 0] 1) (mat2d.scale [1 1]))}', 0, [160, 99])).toBe(
				'[c = (path.transform (path.circle [0 0] 1) (mat2d.scale [2 1]))]'
			)
			expect(pulled('{c = (path.transform (path.circle [0 0] 1) (mat2d.rotate 0))}', 0, [0, 80])).toBe(
				'[c = (path.transform (path.circle [0 0] 1) (mat2d.rotate 90))]'
			)
		})

		it('says where what is inside it is', () => {
			const root = parse('[c = (path.transform (path.circle [0 0] 1) [2 0 0 2 10 20])]')
			expect(gripAt(root, env, 'binding:c/arg0')!.transform).toEqual([2, 0, 0, 2, 10, 20])
			expect(gripAt(root, env, 'binding:c')!.transform).toEqual([1, 0, 0, 1, 0, 0])
		})
	})
})

describe('what cannot be worked out', () => {
	const row = 'binding:c'
	const held = (src: string) => gripAt(parse(src), env, row)!

	it('has a handle where the default is, rather than failing', () => {
		expect(held('{c = (path.circle [/nope/x 5] 1)}').handles.at(-1)!.at).toEqual([0, 0])
		expect(held('{c = (path.circle /nope/center: 1)}').handles.at(-1)!.at).toEqual([0, 0])
		expect(held('{c = (path.circle [0 0] ../nope)}').handles[0]!.at).toEqual([0, 0])
		expect(held('{c = (path.rect "x" [1 1])}').handles).toHaveLength(8)
		expect(held('{c = (path.polyline [../nope: 0] [1 1])}').handles.filter(h => !h.between)).toHaveLength(2)
	})

	it('can be drawn, snapped to and moved all the same', () => {
		const root = parse('{c = (path.circle [(+ ../../../gone/origin:/0 1) ../../gone/origin:/1] 10)}')
		expect(sceneOf(root, env)).toHaveLength(1)
		expect(snapPointsOf(root, env, sceneOf(root, env)).length).toBeGreaterThan(0)
		expect(gripAt(root, env, row)!.move!([1, 2])).toHaveLength(1)
	})
})

describe('moving the whole', () => {
	const move = (src: string, row = 'binding:c') => {
		const root = parse(src)
		const { ast, problem } = changed(root, env, row, gripAt(root, env, row)!.move!([10, 20]))
		return ast === null ? problem : print(ast)
	}

	it('moves what goes along, and not what is the shape\'s size', () => {
		expect(move('{r = 10 c = (path.circle [100 100] r)}')).toBe('[r = 10 c = (path.circle [110 120] r)]')
	})

	it('moves every point that makes a shape', () => {
		expect(move('{c = (path.rect [0 0] [10 10])}')).toBe('[c = (path.rect [10 20] [10 10])]')
		expect(move('{c = (path.polygon [0 0] [1 1])}')).toBe('[c = (path.polygon [10 20] [11 21])]')
	})

	it('goes back through what it refers to', () => {
		expect(move('{p = [1 2] c = (path.circle p 5)}')).toBe('[p = [11 22] c = (path.circle p 5)]')
		expect(move('{a = (path.circle [0 0] 1) c = a}')).toBe('[c = a a = (path.circle [10 20] 1)]')
	})

	it('says why it cannot, at a pin', () => {
		expect(move('{p = @[1 2] c = (path.circle p 5)}')).toBe('locked')
	})

	it('moves the matrix of a transformed path, or if that cannot, what is inside', () => {
		expect(move('{c = (path.transform (path.circle [0 0] 1) (mat2d.translate [1 2]))}')).toBe(
			'[c = (path.transform (path.circle [0 0] 1) (mat2d.translate [11 22]))]'
		)
		expect(move('{c = (path.transform (path.circle [0 0] 1) (mat2d.scale [2 2]))}')).toBe(
			'[c = (path.transform (path.circle [5 10] 1) (mat2d.scale [2 2]))]'
		)
	})

	it('starts from where it began, not from where it has got to', () => {
		const root = parse('{c = (path.circle [0 0] 1)}')
		const { move: by } = gripAt(root, env, 'binding:c')!
		const once = changed(root, env, 'binding:c', by!([5, 5])).ast!
		expect(print(changed(once, env, 'binding:c', by!([7, 7])).ast!)).toBe('[c = (path.circle [7 7] 1)]')
	})
})

describe('whether a shape has an inside to take hold of', () => {
	const shape = (paint?: Paint): Shape => ({
		row: 'binding:a',
		draw: 'path',
		value: null,
		...(paint === undefined ? {} : { paint }),
	})

	it('has none, with nothing to paint it', () => {
		expect(hasInside(shape())).toBe(false)
		expect(hasInside(shape(NO_PAINT))).toBe(false)
	})

	it('has one, with a fill', () => {
		expect(hasInside(shape({ ...NO_PAINT, fill: '#000000' }))).toBe(true)
	})

	it('has none, with only a line, for what is seen through it to be reached', () => {
		expect(hasInside(shape({ ...NO_PAINT, stroke: '#000000' }))).toBe(false)
	})
})

describe('how what is put together is drawn', () => {
	const RECT = '(path.rect [0 0] [10 10])'
	const CIRCLE = '(path.circle [5 5] 5)'
	const painted = (back: string, front: string): string => {
		const root = parse(`{a = ${back} b = ${front}}`) as LetAST
		const env = withGraphics(buildPrelude())
		return print(withPaintOfRows(root, env, ['binding:b', 'binding:a'], parse('it')))
	}

	it('has a fill in front go with a line behind it', () => {
		expect(
			painted(`(style ${RECT} {stroke: "red" width: 3})`, `(style ${CIRCLE} {fill: "blue"})`)
		).toBe(print(parse('(style it {fill: "blue" stroke: "red" width: 3})')))
	})

	it('goes by the one in front, whichever was selected first', () => {
		expect(
			painted(`(style ${RECT} {fill: "red" width: 3})`, `(style ${CIRCLE} {fill: "blue" width: 5})`)
		).toBe(print(parse('(style it {fill: "blue" width: 5})')))
	})

	it('takes what is only as it would be anyway as saying nothing', () => {
		expect(painted(`(style ${RECT} {fill: "red"})`, `(style ${CIRCLE} {fill: "none"})`)).toBe(
			print(parse('(style it {fill: "red"})'))
		)
	})

	it('reads what a style is given in order', () => {
		expect(painted(`(style ${RECT} {fill: "red"})`, CIRCLE)).toBe(print(parse('(style it {fill: "red"})')))
	})

	it('adds no style where neither has one', () => {
		expect(painted(RECT, CIRCLE)).toBe('it')
	})
})

describe('where a pen goes next', () => {
	const drawn = (...places: readonly (readonly [number, number])[]) => places.map(at => ({ at: at as [number, number] }))

	it('lines up across and down with where it last was', () => {
		expect(penGuided(drawn([0, 0]), [100, 3], 5, false)).toEqual({ at: [100, 0], lines: [[[0, 0], [100, 0]]], lined: [{ axis: 1, anchor: 0 }] })
		expect(penGuided(drawn([0, 0]), [3, 100], 5, false)).toEqual({ at: [0, 100], lines: [[[0, 0], [0, 100]]], lined: [{ axis: 0, anchor: 0 }] })
	})

	it('is free of that where it is not near', () => {
		expect(penGuided(drawn([0, 0]), [100, 50], 5, false)).toBeNull()
		expect(penGuided([], [100, 50], 5, false)).toBeNull()
	})

	it('comes to a corner, in line with two of what it has drawn', () => {
		const { at, lines, lined } = penGuided(drawn([0, 0], [100, 0], [100, 80]), [3, 78], 5, false)!
		expect(at).toEqual([0, 80])
		expect(lines).toEqual([[[0, 0], [0, 80]], [[100, 80], [0, 80]]])
		expect(lined).toEqual([{ axis: 0, anchor: 0 }, { axis: 1, anchor: 2 }])
	})

	it('comes right to what it has drawn, with nothing to show of a line', () => {
		expect(penGuided(drawn([0, 0], [100, 40], [200, 90]), [102, 42], 5, false)).toEqual({ at: [100, 40], lines: [], lined: [{ axis: 0, anchor: 1 }, { axis: 1, anchor: 1 }] })
	})

	it('goes by even angles from where it last was, held even', () => {
		expect(penGuided(drawn([0, 0]), [100, 20], 5, true)!.at).toEqual([expect.closeTo(Math.hypot(100, 20)), expect.closeTo(0)])
		const [x, y] = penGuided(drawn([0, 0]), [100, 90], 5, true)!.at
		expect(x).toBeCloseTo(y)
	})

	it('stops where that crosses in line with what it has drawn', () => {
		const { at, lines, lined } = penGuided(drawn([100, 50], [0, 0]), [102, 10], 5, true)!
		expect(at[0]).toBeCloseTo(100)
		expect(at[1]).toBeCloseTo(0)
		expect(lines).toHaveLength(2)
		// Level with the last, which it refers to for that, and upright from the first.
		expect(lined).toEqual([{ axis: 1, anchor: 1 }, { axis: 0, anchor: 0 }])
	})

	it('refers to the last for being level with it or upright from it, held even, so that it stays so', () => {
		expect(penGuided(drawn([0, 0]), [100, 3], 0, true)!.lined).toEqual([{ axis: 1, anchor: 0 }])
		expect(penGuided(drawn([0, 0]), [3, 100], 0, true)!.lined).toEqual([{ axis: 0, anchor: 0 }])
		// At 45 degrees, there is nothing of it that is the same.
		expect(penGuided(drawn([0, 0]), [100, 95], 0, true)!.lined).toEqual([])
		// Each edge of a zigzag drawn so goes on being level or upright, as the one before it moves.
		const anchors = [{ at: [0, 0] as Vec }, { at: [100, 0] as Vec, lined: [{ axis: 1 as const, anchor: 0 }] }, { at: [100, 50] as Vec, lined: [{ axis: 0 as const, anchor: 1 }] }]
		const { ast } = penned(parse('[]') as LetAST, env, anchors, false)
		const moved = parse(print(ast).replace('[0 0]', '[0 20]'))
		const places = gripAt(moved, env, 'binding:polyline1')!.handles.filter(h => typeof h.place === 'number').map(h => h.at)
		expect(places).toEqual([[0, 20], [100, 20], [100, 50]])
	})

	it('refers to what it lined up with, for that, so that it stays lined up with it', () => {
		const { ast } = penned(parse('[]') as LetAST, env, [{ at: [0, 0] }, { at: [100, 0] }, { at: [100, 50], lined: [{ axis: 0, anchor: 1 }] }], false)
		const [, written] = bound(ast).at(-1)!
		expect(print(written)).toMatch(/^\(path\.polyline \[0 0\] \[100 0\] \[\S+ 50\]\)$/)
		const moved = parse(print(ast).replace('[100 0]', '[130 0]'))
		expect(gripAt(moved, env, 'binding:polyline1')!.handles.find(h => h.place === 2)!.at).toEqual([130, 50])
	})
})

describe('what is lined up with where a handle goes by, being dragged', () => {
	it('refers to that place for it, as much as to a place it is put on', () => {
		const root = parse('[l = (line.fromPoints [0 0] [100 30])]') as LetAST
		const start = placeOnRow(root, env, 'binding:l', [0, 0])!
		const snap = nearestSnap(axesThrough([0, 0], [100, 2], start), [100, 2], 5)!
		expect(snap.at).toEqual([100, 0])
		const next = linked(root, env, 'binding:l', 1, snap)!
		expect(print(next)).toMatch(/\(line\.fromPoints \[0 0\] \[100 \S+\]\)/)
		const moved = parse(print(next).replace('[0 0]', '[0 40]'))
		expect(gripAt(moved, env, 'binding:l')!.handles.find(h => h.place === 1)!.at).toEqual([100, 40])
	})
})

describe('where going across from one place meets going down from another', () => {
	it('is a place, referring to both, so that a point dragged there stays there as they move', () => {
		const src = (last: string) =>
			parse(`[g = (path.polygon [-75.6 119.4] [../points:/0/0 -154.4] [113.3 ../points:/1/1] [../points:/2/0 -320.1] [326 ../points:/3/1] ${last})]`) as LetAST
		const root = src('[301.5 93.2]')
		const of = (at: Vec) => ({ at, code: placeOnRow(root, env, 'binding:g', at) })
		const crossing = axesCrossing(of([-75.6, 119.4]), of([326, -320.1]))
		expect(crossing.at).toEqual([326, 119.4])
		expect(crossing.crossed).toHaveLength(2)
		const next = linked(src('[326 119.4]'), env, 'binding:g', 5, crossing)!
		expect(print(next)).toContain('[326 ../points:/3/1] [../points:/4/0 ../points:/0/1])')
	})
})

describe('a point lined up with itself', () => {
	it('does not refer to itself, which would be a circular reference', () => {
		const root = parse('[p = (path.polyline [54.5 15.5] [150 15.5] [150 100])]') as LetAST
		const self = placeOnRow(root, env, 'binding:p', [54.5, 15.5])
		const snap = nearestSnap(axesThrough([54.5, 15.5], [54.5, 60], self), [55, 60], 5)!
		expect(linked(parse('[p = (path.polyline [54.5 60] [150 15.5] [150 100])]') as LetAST, env, 'binding:p', 0, snap)).toBeNull()
	})
})

describe('what is lined up with, across or down, while drawing', () => {
	const root = parse('{a = ^point [0 0] b = ^point [100 -50] c = (path.line [300 300] [400 300])}') as LetAST
	const points = snapPointsOf(root, env, sceneOf(root, env), new Set(['binding:c']))

	it('is the place nearest each way, and where going down from one meets going across from the other', () => {
		const lined = alignmentsNear(points, [102, 3], 5)
		expect(lined.map(({ label }) => label)).toEqual(['vertical', 'horizontal', 'intersection'])
		const crossing = nearestSnap([...points, ...lined], [102, 3], 5)!
		expect(crossing.at).toEqual([100, 0])
		// Put there, it refers to both, for each of what it is lined up by.
		const next = linked(parse('{a = ^point [0 0] b = ^point [100 -50] c = (path.line [100 0] [400 300])}') as LetAST, env, 'binding:c', 0, crossing)!
		// A point cast as one is not gone into, and its numbers are its first and last.
		expect(print(next)).toContain('c = (path.line [(first b) (last a)] [400 300])')
	})

	it('is nothing, away from everything, and only a place where it is near both ways', () => {
		expect(alignmentsNear(points, [200, 200], 5)).toEqual([])
		expect(alignmentsNear(points, [1, 1], 5)).toEqual([])
	})

	describe('with what a shape is about before a place on its edge', () => {
		const shapes = parse('{r = (path.rect [0 0] [100 40]) g = (path.ngon [300 300] 50 5) c = (path.line [900 900] [950 900])}') as LetAST
		const all = snapPointsOf(shapes, env, sceneOf(shapes, env), new Set(['binding:c']))
		const labels = (lined: readonly SnapPoint[]) => lined.map(({ label }) => label)

		it('is the center of a shape at once, and not a corner of it', () => {
			// Level with the center of the rect, far to its right, and with that of the polygon, far above it.
			expect(labels(alignmentsNear(all, [500, 20.5], 3))).toEqual(['horizontal'])
			expect(labels(alignmentsNear(all, [300.5, -400], 3))).toEqual(['vertical'])
			// Level with a corner of the rect, it is lined up with nothing: every corner there is being too much.
			expect(alignmentsNear(all, [500, 40.5], 3)).toEqual([])
			expect(alignmentsNear(all, [100.5, 700], 3)).toEqual([])
		})

		it('is a corner too once it has been gone over, and from then on', () => {
			const [corner, ...more] = acquirableAt(all, [100.5, 40.5], 3)
			expect([corner!.at, more]).toEqual([[100, 40], []])
			expect(labels(alignmentsNear(all, [500, 40.5], 3, [corner!]))).toEqual(['horizontal'])
			expect(labels(alignmentsNear(all, [100.5, 700], 3, [corner!]))).toEqual(['vertical'])
			// The other corners, which were not, are still not.
			expect(alignmentsNear(all, [500, 0.5], 3, [corner!])).toEqual([])
		})

		it('is every place there is, when all of them are asked for', () => {
			expect(labels(alignmentsNear(all, [500, 40.5], 3, [], true))).toEqual(['horizontal'])
		})

		it('has a center be nothing to go over, as it is gone by already, nor a line that goes on anyway', () => {
			expect(acquirableAt(all, [50.5, 20.5], 3)).toEqual([])
			const circle = parse('{o = (path.circle [0 0] 50) c = (path.line [900 900] [950 900])}') as LetAST
			const axes = snapPointsOf(circle, env, sceneOf(circle, env), new Set(['binding:c']))
			expect(acquirableAt(axes, [20, 0.5], 3)).toEqual([])
			// Nor where an edge would go, which is not where it is.
			expect(acquirableAt(all, [130, 0.5], 3)).toEqual([])
		})
	})

	describe('what has been gone over', () => {
		const place = (x: number): SnapPoint => ({ at: [x, 0], target: null, label: 'corner' })
		const edge = (x: number): SnapPoint => ({ at: [x, 0], to: [x, 10], target: null, label: 'edge' })

		it('is the last few of it, the oldest let go of, each of them once', () => {
			const five = [place(0), edge(1), place(2), edge(3), place(4)].reduce<readonly SnapPoint[]>(withOneAcquired, [])
			expect(five.map(({ at }) => at[0])).toEqual([1, 2, 3, 4])
			// Gone over again, it is the latest, and there is no more of it than there was.
			expect(withOneAcquired(five, edge(2)).map(({ at }) => at[0])).toEqual([2, 3, 4, 2])
			expect(withOneAcquired(five, place(2)).map(({ at }) => at[0])).toEqual([1, 3, 4, 2])
		})

		it('is as it was, with nothing gone over, or with the latest gone over still', () => {
			const some = [place(0), edge(1)]
			expect(withOneAcquired(some, null)).toBe(some)
			expect(withOneAcquired(some, edge(1))).toBe(some)
		})
	})
})

describe('how a pen closes', () => {
	const first = { at: [0, 0] as [number, number], out: [10, 0] as [number, number] }

	it('goes through the same both ways, as anywhere a pen is pulled', () => {
		expect(closingPulled(first, [0, 20])).toEqual({ at: [0, 0], out: [0, 20], into: [0, -20] })
	})

	it('can be broken, only saying how it comes back', () => {
		expect(closingPulled(first, [0, 20], { broken: true })).toEqual({ at: [0, 0], out: [10, 0], into: [0, -20] })
	})

	it('can stay in line with how it goes out, however long that is', () => {
		const { out } = closingPulled(first, [0, 20], { uneven: true })
		expect(out![0]).toBeCloseTo(0)
		expect(out![1]).toBeCloseTo(10)
	})

	it('goes by even angles', () => {
		const { into } = closingPulled(first, [20, 1], { even: true })
		expect(into![1]).toBeCloseTo(0)
	})

	it('is written as a curve that comes back as it says', () => {
		const anchors = [closingPulled(first, [0, 20], { broken: true }), { at: [50, 0] as [number, number] }, { at: [50, 50] as [number, number] }]
		expect(dOfAnchors(anchors, true)).toBe('M 0,0 C 10,0 50,0 50,0 L 50,50 C 50,50 0,-20 0,0 Z')
	})
})

describe('lining up with a place', () => {
	const near = (at: Vec) => nearestSnap(axesThrough([10, 20], at), at, 5)

	it('goes straight across, or straight down, within reach', () => {
		expect(near([100, 23])).toMatchObject({ at: [100, 20], label: 'horizontal', line: [[10, 20], [100, 20]] })
		expect(near([8, 200])).toMatchObject({ at: [10, 200], label: 'vertical', line: [[10, 20], [10, 200]] })
	})

	it('is nothing out of reach of either', () => {
		expect(near([100, 100])).toBeNull()
	})
})

describe('the handles of a guide', () => {
	const root = parse('[p = ^point [1 2] l = (line.fromPoints [0 0] [0 10]) f = (rect.new [0 0] [10 10]) c = (path.circle [0 0] 5)]')
	const rowsOf = (rows: readonly string[], isReachable = (_: string) => true) =>
		withGuideHandles(null, root, env, sceneOf(root, env), rows, isReachable)?.rowOf ?? []

	it('are there with nothing selected, only as what it is itself, and of no other shape', () => {
		// What a line or a frame is made from is there once it is selected, as it is for any shape.
		expect(new Set(rowsOf([]))).toEqual(new Set(['binding:p']))
		const reflected = parse('[r = (vec2.reflect [1 2] (line.vertical [0 0]))]')
		const held = withGuideHandles(null, reflected, env, sceneOf(reflected, env), [], () => true)!
		expect(held.grip.handles.map(({ name, place }) => [name, place])).toEqual([['image', 'self']])
	})

	it('are there only as it is directly in the sketch shown', () => {
		expect(isDirectlyIn('binding:p', null)).toBe(true)
		expect(isDirectlyIn('binding:g/arg0/binding:p', null)).toBe(false)
		expect(isDirectlyIn('binding:g/arg0/binding:p', 'binding:g')).toBe(true)
		expect(isDirectlyIn('binding:h/arg0/binding:p', 'binding:g')).toBe(false)
	})

	it('leave out what is selected, which has its own, and what cannot be reached', () => {
		expect(rowsOf(['binding:p'])).not.toContain('binding:p')
		expect(rowsOf([], row => row !== 'binding:l')).not.toContain('binding:l')
	})

	it('have no button, which is for when it is selected', () => {
		const held = withGuideHandles(null, root, env, sceneOf(root, env), [], () => true)!
		expect(held.grip.handles.some(({ kind }) => kind === 'button')).toBe(false)
	})

	it('go after those of what is selected, which stay where they are', () => {
		const own = gripOfRows(root, env, ['binding:c'])!
		const both = withGuideHandles(own, root, env, sceneOf(root, env), ['binding:c'], () => true)!
		expect(both.rowOf.slice(0, own.rowOf.length)).toEqual(own.rowOf)
		expect(both.grip.handles.length).toBeGreaterThan(own.grip.handles.length)
	})
})

describe('what is between two points', () => {
	const root = parse('[l = (vec2.lerp a b 0.25) a = ^point [0 0] b = ^point [100 0]]')
	const grip = gripAt(root, env, 'binding:l')!

	it('has a handle where it is, that says how far along', () => {
		expect(grip.handles[0]!.at).toEqual([25, 0])
		const [{ value }] = grip.handles[0]!.to([60, 40], [25, 0]) as [{ value: number }]
		expect(value).toBeCloseTo(0.6)
	})

	it('goes on past either of the two, as far as it is taken', () => {
		const ratioAt = (x: number) => (grip.handles[0]!.to([x, 0], [25, 0])[0] as { value: number }).value
		expect(ratioAt(-50)).toBe(-0.5)
		expect(ratioAt(500)).toBe(5)
		expect(evaluate(parse('(vec2.lerp [0 0] [100 0] 1.5)'), env).value).toEqual([150, 0])
	})

	it('moves as both of them do, wherever they are written', () => {
		const moved = changed(root, env, 'binding:l', grip.move!([10, 5])).ast!
		expect(print(moved)).toContain('a = ^point [10 5]')
		expect(print(moved)).toContain('b = ^point [110 5]')
		expect(print(moved)).toContain('(vec2.lerp a b 0.25)')
	})
})

describe('a shape with a corner that is the image of another', () => {
	it('moves as a whole, with the line it is across going along', () => {
		const root = parse('[k = (path.polygon [0 -100] [-60 0] [0 100] (vec2.reflect ../points:/1 (line.fromPoints [0 -120] [0 120])))]')
		const moved = changed(root, env, 'binding:k', gripAt(root, env, 'binding:k')!.move!([10, 5])).ast!
		expect(print(moved)).toContain('(path.polygon [10 -95] [-50 5] [10 105] (vec2.reflect ../points:/1 (line.fromPoints [10 -115] [10 125])))')
	})
})

describe('a path moved by a matrix', () => {
	it('has the places of what is inside to line up with, where the matrix has them', () => {
		const root = parse('[t = (style (path.transform (path.rect [0 0] [100 60]) (mat2d.trs [200 100] 90)) {stroke: "red"})]')
		const points = snapPointsOf(root, env, sceneOf(root, env)).filter(point => point.to === undefined)
		const at = (label: string) => points.find(point => point.label === label)!.at.map(n => Math.round(n))
		expect(at('center')).toEqual([170, 150])
		expect(at('top left')).toEqual([200, 100])
		expect(at('bottom right')).toEqual([140, 200])
	})
})

describe('a path moved by a matrix that is pinned', () => {
	const src = (pin: string) =>
		`[t = (style (path.transform c = (path.circle [100 100] 50) ${pin}(mat2d.trs [60 40] 90)) {stroke: "#a17ec0" width: 9})]`

	it('is moved by the path inside, by as much as comes to that where the matrix has it', () => {
		const root = parse(src('@'))
		const next = print(changed(root, env, 'binding:t', gripAt(root, env, 'binding:t')!.move!([10, 0])).ast!)
		expect(next).toContain('@(mat2d.trs [60 40] 90)')
		expect(next).toContain('(path.circle [100 90] 50)')
	})

	it('is moved by the matrix, where that is not', () => {
		const root = parse(src(''))
		const next = print(changed(root, env, 'binding:t', gripAt(root, env, 'binding:t')!.move!([10, 0])).ast!)
		expect(next).toContain('(mat2d.trs [70 40] 90)')
		expect(next).toContain('(path.circle [100 100] 50)')
	})
})

describe('what is offset from a point', () => {
	const root = parse('[n = (vec2.offset p [10 0]) p = ^point [100 100]]')
	const grip = gripAt(root, env, 'binding:n')!
	const [from, to] = grip.handles

	it('has a handle where it has got to, which takes where it is from along, as far from it', () => {
		expect(to!.at).toEqual([110, 100])
		const next = changed(root, env, 'binding:n', to!.to([130, 140], [110, 100])).ast!
		expect(print(next)).toContain('p = ^point [120 140]')
		expect(print(next)).toContain('(vec2.offset p [10 0])')
	})

	it('says how far with OPT, from that handle', () => {
		const next = changed(root, env, 'binding:n', to!.to([130, 140], [110, 100], { symmetric: true })).ast!
		expect(print(next)).toContain('(vec2.offset p [30 40])')
	})

	it('has where it is from as a place of its own, lined up with where it has got to', () => {
		expect(from!.at).toEqual([100, 100])
		expect(from!.crosshair).toBe(true)
		expect(to!.linesUpWith).toEqual([100, 100])
	})

	it('moves as where it is from does, and goes as far from it', () => {
		const next = changed(root, env, 'binding:n', grip.move!([5, 5])).ast!
		expect(print(next)).toContain('p = ^point [105 105]')
		expect(print(next)).toContain('(vec2.offset p [10 0])')
	})

	it('was nudged, in what was written before', () => {
		expect(writtenAsNow('{n = (vec2.nudge p [10 0])}')).toBe('{n = (vec2.offset p [10 0])}')
	})

	it('says how far, where what it is from is pinned, which stays', () => {
		const pinned = parse('[p = ^point [100 100] n = (vec2.offset @p [10 0])]')
		const held = gripAt(pinned, env, 'binding:n')!
		const moved = print(changed(pinned, env, 'binding:n', held.move!([5, 5])).ast!)
		expect(moved).toContain('p = ^point [100 100]')
		expect(moved).toContain('(vec2.offset @p [15 5])')
		const pulled = print(changed(pinned, env, 'binding:n', held.handles[1]!.to([130, 140], [110, 100])).ast!)
		expect(pulled).toContain('p = ^point [100 100]')
		expect(pulled).toContain('(vec2.offset @p [30 40])')
	})
})

describe('what is across a line from a point', () => {
	const root = parse('[i = (vec2.reflect p (line.fromPoints [50 0] [50 100])) p = ^point [10 20]]')
	const grip = gripAt(root, env, 'binding:i')!

	it('is as far from the line on the other side, straight across', () => {
		expect(evaluate(parse('(vec2.reflect [10 20] (line.fromPoints [50 0] [50 100]))'), env).value).toEqual([90, 20])
		const [x, y] = evaluate(parse('(vec2.reflect [0 10] (line.at [0 0] 45))'), env).value as Vec
		expect(x).toBeCloseTo(10)
		expect(y).toBeCloseTo(0)
	})

	it('has a handle at the point and one at its image, each lined up with the other', () => {
		const [at, image] = grip.handles
		expect([at!.at, image!.at]).toEqual([[10, 20], [90, 20]])
		expect([at!.linesUpWith, image!.linesUpWith]).toEqual([[90, 20], [10, 20]])
	})

	it('is taken by its image, which takes the point along across the line, wherever it is written', () => {
		const next = changed(root, env, 'binding:i', grip.handles[1]!.to([80, 40], [90, 20])).ast!
		expect(print(next)).toContain('p = ^point [20 40]')
		expect(print(next)).toContain('(vec2.reflect p (line.fromPoints [50 0] [50 100]))')
	})

	it('is a place to refer to, as are the ends of the line written in it, from where they are written', () => {
		const snaps = snapPointsOf(root, env, sceneOf(root, env).filter(({ row }) => row === 'binding:i'))
		const placeOf = (label: string | undefined, at: Vec) => snaps.find(snap => snap.label === (label ?? '') && Math.hypot(snap.at[0] - at[0], snap.at[1] - at[1]) < 1e-6)!
		expect(placeOf('image', [90, 20]).target).toBe('binding:i')
		const end = placeOf(undefined, [50, 0])
		expect(end.target).toBeNull()
		expect([...end.code!.parts.values()]).toEqual(['binding:i/arg1/arg0'])
		const through = parse('[i = (vec2.reflect p (line.fromPoints [50 0] [50 100])) p = ^point [10 20] c = (path.line [200 200] [300 300])]')
		const put = (snap: SnapPoint) => print(bound(linked(through, env, 'binding:c', 0, snap) as LetAST).find(([name]) => name === 'c')![1])
		expect(put(placeOf('image', [90, 20]))).toBe('(path.line i [300 300])')
		expect(put(end)).toBe('(path.line /i/line:/from: [300 300])')
	})

	it('comes back to the point it is of, as a place it is asked to be', () => {
		const node = bound(root as LetAST).find(([name]) => name === 'i')![1]
		expect(print(solve(root, env, node, [70, 0]).ast!)).toContain('p = ^point [30 0]')
	})
})

describe('what comes to a point', () => {
	it('is between two points, which are its handles, with an arrow from one to the other to pull it along', () => {
		const root = parse('[p = (vec2.lerp [0 0] [10 0] 0.5)]')
		expect(sceneOf(root, env)).toMatchObject([{ draw: 'point', value: [5, 0] }])
		const grip = gripAt(root, env, 'binding:p')!
		expect(grip.handles).toMatchObject([
			// Where it is, it looks like the point it is, whatever taking it there does.
			{ kind: 'arrow', at: [5, 0], angle: 0, crosshair: true },
			{ kind: 'point', at: [0, 0], place: 0 },
			{ kind: 'point', at: [10, 0], place: 1 },
		])
		// The line it goes along, and a head at the end it goes toward.
		expect(grip.guides).toHaveLength(2)
	})

	it('is a point to take all of it by, where what makes it has no handle there', () => {
		const root = parse('[p = (vec2.reflect [10 0] (line.fromPoints [0 -10] [0 10]))]')
		const handles = gripAt(root, env, 'binding:p')!.handles
		expect(handles.filter(({ at }) => at !== undefined && Math.hypot(at[0] + 10, at[1]) < 1e-9).map(({ kind }) => kind)).toContain('translate')
	})

	it('has the handles of what it is cast from, which moving them goes through', () => {
		const root = parse('[p = ^point (vec2.lerp a [10 0] 0.5) a = ^point [0 0]]')
		const grip = gripAt(root, env, 'binding:p')!
		expect(grip.handles.map(({ kind }) => kind)).toEqual(['arrow', 'point', 'point'])
		const moved = changed(root, env, 'binding:p', grip.handles[0]!.to([15, 0], [5, 0])).ast!
		expect(print(moved)).toContain('p = ^point (vec2.lerp a [10 0] 1.5)')
		// What is cast from what has no handles of its own is a point, all of it.
		expect(gripAt(parse('[p = ^point [5 0]]'), env, 'binding:p')!.handles).toMatchObject([{ kind: 'translate', place: 'self' }])
	})

	it.each(['^point [5 0]', '(vec2.offset [0 0] [5 0])'])(
		'looks like one where it is, as %s',
		code => {
			const root = parse(`[p = ${code}]`)
			expect(sceneOf(root, env)).toMatchObject([{ draw: 'point', value: [5, 0] }])
			// Where it is taken from, if anywhere, is a place of its own as well.
			expect(gripAt(root, env, 'binding:p')!.handles).toContainEqual(expect.objectContaining({ kind: 'translate', at: [5, 0] }))
		}
	)
})

describe('a percentage, where it is read', () => {
	const root = parse('[l = (vec2.lerp [0 0] [10 0] 0.25)]')

	it('says what it is shown as, and goes on being what it is', () => {
		expect(readoutOf(root, env, 'binding:l', [{ route: [2], value: 0.25 }])).toEqual(['Ratio 25%'])
		expect(dimensionAt(root, env, 'binding:l', { route: [2] })).toMatchObject({
			value: 0.25,
			options: { scale: 100, suffix: '%' },
		})
	})
})

describe('what turns a line at an angle', () => {
	it('turns, and is not an arrow along the line', () => {
		const root = parse('[l = (line.at [0 0] 30)]')
		const handle = gripAt(root, env, 'binding:l')!.handles.find(({ kind }) => kind === 'direction')!
		expect(handle.rotates).toBe(true)
		expect(print(changed(root, env, 'binding:l', handle.to([0, 100], [0, 0])).ast!)).toContain('(line.at [0 0] 90)')
	})
})

describe('what there is for colors', () => {
	const value = (source: string) => evaluate(parse(source), env).value

	it('goes between two, by the way that is said', () => {
		expect(value('(color.lerp "#000000" "#ffffff" 0.5 "srgb")')).toBe('#808080')
		expect(value('(color.mix "#000000" "#ffffff" 0.5 space: "srgb")')).toBe('#808080')
		// By how it looks, unless it is said otherwise.
		expect(value('(color.lerp "#000000" "#ffffff" 0.5)')).not.toBe('#808080')
		expect(value('(color.lerp "#000000" "#ffffff" 0)')).toBe('#000000')
	})

	it('goes along as many as there are', () => {
		const ramp = (at: number) => value(`(color.ramp ["#ff0000" "#00ff00" "#0000ff"] ${at} "srgb")`)
		expect(ramp(0)).toBe('#ff0000')
		expect(ramp(0.5)).toBe('#00ff00')
		expect(ramp(1)).toBe('#0000ff')
		expect(ramp(0.25)).toBe('#808000')
		expect(value('(color.ramp ["#ff0000"] 0.5)')).toBe('#ff0000')
		expect(value('(color.ramp [] 0.5)')).toBe('#000000')
	})

	it('goes from what a color has, as a relative color does', () => {
		expect(value('(color.from "#ff0000")')).toBe('#ff0000')
		expect(value('(color.from "#ff0000" alpha: -0.5)')).toBe('#ff000080')
		expect(value('(color.from "#808080" lightness: 1)')).toBe('#ffffff')
		expect(value('(color.from "#808080" lightness: -1)')).toBe('#000000')
		expect(value('(color.chromaOf (color.from "#808080" chroma: -1))')).toBeCloseTo(0)
	})

	it('has its hue on the other side, and is as light', () => {
		const [hue, other] = [value('(color.hueOf "#3366cc")') as number, value('(color.hueOf (color.complement "#3366cc"))') as number]
		// As far as it can be shown: what cannot be is brought in, which moves it a little.
		expect(Math.abs(Math.abs(hue - other) - 180)).toBeLessThan(10)
	})

	it('says what it has', () => {
		expect(value('(color.lightnessOf "#ffffff")')).toBeCloseTo(1)
		expect(value('(color.lightnessOf "#000000")')).toBeCloseTo(0)
		expect(value('(color.alphaOf "#ff000080")')).toBeCloseTo(0.5, 1)
		expect(value('(color.lightnessOf (color.oklch 0.5 0 0))')).toBeCloseTo(0.5, 1)
		expect(value('(color.alphaOf (color.oklch 0.5 0.1 30 0.5))')).toBeCloseTo(0.5, 1)
	})
})

describe('a place pulled from a row onto what is drawn', () => {
	it('refers to the place it is let go on, and not to itself', () => {
		const root = parse('[a = (path.circle [0 0] 5) b = (path.circle [30 40] 6)]')
		const centerOf = (row: string) =>
			snapPointsOf(root, env, sceneOf(root, env).filter(shape => shape.row === row)).find(point => point.label === 'center')!
		expect(print(referredOnto(root, env, 'binding:a/arg0', centerOf('binding:b'))!)).toContain('a = (path.circle /b/center: 5)')
		expect(referredOnto(root, env, 'binding:a/arg0', centerOf('binding:a'))).toBeNull()
	})
})

describe('what is moved, by what it is put on', () => {
	const root = parse(
		'[c1 = (path.circle [(+ (+ /c2/center:/0 /c2/radius:) ../../radius:) 217.6] 48.3) c2 = (path.circle [99.3 110.4] 48.3)]'
	)
	const moved = (row: string, by: Vec) => print(changed(root, env, row, gripAt(root, env, row)!.move!(by)).ast!)

	it('moves that only the ways it goes by it, and changes the shape of neither', () => {
		expect(moved('binding:c1', [10, 20])).toBe(
			'[c1 = (path.circle [(+ (+ /c2/center:/0 /c2/radius:) ../../radius:) 237.6] 48.3) c2 = (path.circle [109.3 110.4] 48.3)]'
		)
		expect(moved('binding:c1', [10.37, 20])).toContain('c2 = (path.circle [109.67 110.4] 48.3)')
	})

	it('moves the center it is put by, when its own is dragged', () => {
		const center = gripAt(root, env, 'binding:c1')!.handles.find(h => h.name === 'center')!
		const next = changed(root, env, 'binding:c1', center.to([205.9, 237.6], center.at!)).ast!
		expect(print(next)).toContain('c2 = (path.circle [109.3 110.4] 48.3)')
		expect(print(next)).toContain('237.6] 48.3)')
	})
})

describe('a side pulled, of what is written to be about its middle', () => {
	const centered =
		'[r = (path.rect [(- ../../../../a/origin:/0 (/ ../../../size:/0 2)) (- ../../../../a/origin:/1 (/ ../../../size:/1 2))] [173.5 176.9]) a = (axes @[0 0])]'
	const pulled = (src: string, symmetric: boolean) => {
		const root = parse(src)
		const right = gripAt(root, env, 'binding:r')!.handles.find(({ name }) => name === 'right')!
		const next = changed(root, env, 'binding:r', right.to([right.at![0] + 20, 0], right.at!, { symmetric })).ast!
		return { root, next, changed: numbersChanged(root, next) }
	}

	it('changes fewer numbers going about its middle, which is what it is written to do', () => {
		const [aside, about] = [pulled(centered, false), pulled(centered, true)]
		// Keeping the left side where it was could only be by changing the 2 that halves it.
		expect(print(aside.next)).toContain('2.')
		expect(print(about.next)).toContain('(/ ../../../size:/0 2)) (- ../../../../a/origin:/1 (/ ../../../size:/1 2))] [213.5 176.9])')
		expect(about.changed).toBeLessThan(aside.changed)
	})

	it('changes fewer numbers keeping the other side, where it is written as where it starts', () => {
		const plain = '[r = (path.rect [0 0] [10 10])]'
		expect(pulled(plain, false).changed).toBeLessThan(pulled(plain, true).changed)
	})

	it('counts only the numbers that differ, and all of them where more than numbers do', () => {
		expect(numbersChanged(parse('[1 2 3]'), parse('[1 5 3]'))).toBe(1)
		expect(numbersChanged(parse('[1 2 3]'), parse('[1 2 3]'))).toBe(0)
		expect(numbersChanged(parse('[1 2]'), parse('(+ 1 2)'))).toBe(2)
	})
})
