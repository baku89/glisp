import { buildPrelude, check, infer, type Env, evaluate, type LetAST, print, type VecAST, type AST } from '@glisp/lang'
import { bounds } from 'pave/path/metrics'
import { bound, parse } from './program.testing'
import { describe, expect, it } from 'vitest'

import { type PathValue, withGraphics } from './graphics'
import { filtersFor, functionsOfProgram, wrappedAt } from '@glisp/tweeq/filters'
import { withIcons } from '@glisp/tweeq/icons'
import { addablesIn, areGuides, nodesOnWire, concerning, fillersAt, matching, nodeOf, nodesIn, withAdded, withFilled, withNumberTyped } from './quickAdd'
import { boundsOfRows } from './rows'
import { boundsOfRows as boxOfRows, drawsAt, graphPaperOf, gripAt, rowsWithin, sceneOf } from './scene'

const env: Env = withGraphics(buildPrelude())
const EMPTY = parse('{a = 1}') as LetAST
const all = addablesIn(EMPTY, env)
const names = (query: string) => matching(all, query).map(({ name }) => name)

describe('what goes on a wire', () => {
	it('is a vector, whatever the wire carries', () => {
		for (const source of ['1', '"a"', '(path.circle [0 0] 10)']) {
			const type = infer(parse(source), env)!
			expect(nodesOnWire(EMPTY as never, env, type).map(({ name }) => name), source).toContain('value:vector')
		}
	})
})

describe('a value to add as a node', () => {
	it('has the icon of its type, as its row has', () => {
		// As the application reads a program, with the icons a host gives what it has.
		const values = nodesIn(EMPTY as never, withGraphics(withIcons(buildPrelude()))).filter(({ group }) => group === 'Values')
		const icons = Object.fromEntries(values.map(({ name, icon }) => [name, icon]))
		for (const name of ['value:number', 'value:vector', 'value:text', 'value:boolean', 'value:point']) expect(icons[name], name).toBeTruthy()
		expect(icons['value:number']).not.toBe(icons['value:text'])
	})
})

describe('a node for a function that is written as a symbol', () => {
	const nodes = nodesIn(EMPTY as never, env)

	it('is called what the function is called, and found by what else it is known as', () => {
		expect(nodes.find(({ name }) => name === '+')).toMatchObject({ label: 'Add', aliases: expect.arrayContaining(['add', 'plus', 'sum']) })
		for (const query of ['+', 'add', 'plus', 'sum']) {
			expect(matching(nodes, query).map(({ name }) => name)).toContain('+')
		}
	})
})

describe('what is of the canvas, by what else it is known as', () => {
	it.each([
		['grid', 'graphPaper'],
		['dots', 'graphPaper'],
		['background', 'solid'],
		['background', 'graphPaper'],
	])('%s finds %s', (query, name) => {
		expect(matching(all, query).map(found => found.name)).toContain(name)
	})
})

describe('an artboard, added by name', () => {
	it('is there to add, among what is of the canvas', () => {
		expect(all.find(({ name }) => name === 'artboard')).toMatchObject({ label: 'Artboard', group: 'Canvas', alone: true })
	})

	it('goes around where it was asked for, as large as the tool has it at first', () => {
		const added = withAdded(parse('[]') as VecAST, env, 'artboard', [100, 50])!
		expect(added.whole).toBe(true)
		expect(evaluate(added.ast, env).diagnostics).toEqual([])
		const [board] = sceneOf(added.ast, env).filter(({ draw }) => draw === 'artboard')
		expect(board?.row).toBe(added.row)
		const [[left, top], [right, bottom]] = bounds(board!.value as PathValue['path'])
		expect([(left + right) / 2, (top + bottom) / 2].map(Math.round)).toEqual([100, 50])
	})

	it('takes in what is on the canvas, as one drawn does', () => {
		const added = withAdded(parse('[c = (path.circle [0 0] 10)]') as VecAST, env, 'artboard', [0, 0])!
		expect(print(added.ast)).toMatch(/\(artboard .*c = /s)
	})
})

describe('what can be added', () => {
	it('is all that can be seen, by group, with shapes first', () => {
		expect(all[0]!.group).toBe('Shapes')
		expect(new Set(matching(all, '').map(({ group }) => group))).toEqual(new Set(['Shapes', 'Guides', 'Canvas']))
		const groups = all.map(({ group }) => group)
		// Each is together, not coming back to one it has left.
		expect(groups.filter((group, i) => group !== groups[i - 1]).length).toBe(new Set(groups).size)
		for (const name of ['path.circle', 'path.offset', 'style']) {
			expect(all.map(item => item.name)).toContain(name)
		}
	})

	it('is only what gives something drawn', () => {
		for (const name of ['sin', 'color.rgb', 'map', 'vec2.scale']) {
			expect(all.map(item => item.name)).not.toContain(name)
		}
	})

	it('finds what gives a point, a line, a ray or a rect by its type, as a guide', () => {
		const guides = all.filter(item => item.group === 'Guides' && item.alone).map(({ name }) => name)
		expect(guides).toEqual(expect.arrayContaining(['line.project', 'ray.along', 'path.bounds', 'rect.new', 'line.intersection']))
	})

	it('has a matrix as a guide, which starts where it is asked for and is drawn there', () => {
		const guides = all.filter(item => item.group === 'Guides' && item.alone).map(({ name }) => name)
		expect(guides).toEqual(expect.arrayContaining(['mat2d.trs', 'mat2d.fromPoints', 'mat2d.rotate', 'mat2d.mul']))
		const { ast, row } = withAdded(parse('[]') as LetAST, env, 'mat2d.trs', [200, 300])!
		expect(print(ast)).toContain('matrix1 = (mat2d.trs [200 300])')
		expect(sceneOf(ast, env).filter(shape => shape.row === row).map(({ draw, value }) => [draw, value])).toEqual([['matrix', [200, 300]]])
		expect(gripAt(ast, env, row)!.handles.length).toBeGreaterThan(0)
	})

	it('finds what the program has that gives several things drawn, as a shape of its own', () => {
		const root = parse('[f = (=> [a: point b: point] [(style (path.line a b) {stroke: "red"}) (path.circle a 5)]) ]') as LetAST
		expect(addablesIn(root, env).find(item => item.name === 'f')).toMatchObject({ group: 'Project' })
		// From one place to another further across, for it to be seen.
		expect(print(withAdded(root, env, 'f', [10, 20])!.ast)).toContain('f1 = (f [10 20] [110 20])')
	})

	it('puts down a guide nothing says how to put down through where it is asked for', () => {
		const { ast } = withAdded(parse('[]') as LetAST, env, 'line.project', [200, 300])!
		expect(print(ast)).toContain('project1 = (line.project (line.horizontal [200 300]) [200 300])')
	})

	it('finds what the program has that gives a line, as a guide of its own', () => {
		const root = parse('[f = (=> [p: point]: line (line.horizontal p)) ]') as LetAST
		expect(addablesIn(root, env).find(item => item.name === 'f')).toMatchObject({ group: 'Project', alone: true })
	})

	it('has each in a group of its own kind', () => {
		const group = (name: string) => all.find(item => item.name === name)!.group
		expect(group('path.star')).toBe('Shapes')
		expect(group('path.offset')).toBe('Path')
	})

	it('adds any of them, with the program still able to go on', () => {
		for (const { name } of all) {
			const added = withAdded(EMPTY, env, name, [100, 100])
			expect(added, name).not.toBeNull()
			expect(() => evaluate(added!.ast, env), name).not.toThrow()
			expect(() => check(added!.ast, env), name).not.toThrow()
		}
	})
})

describe('what has to do with what is selected', () => {
	const root = parse(
		'[a = ^point [0 0] c = (path.circle [0 0] 5) s = (style (path.circle [0 0] 5) fill: "red") l = (line.horizontal [0 0])]'
	) as LetAST
	const every = addablesIn(root, env)
	const of = (...selected: string[]) => concerning(root, env, every, selected).map(({ name }) => name)

	it('is all of it, with nothing selected', () => {
		expect(of()).toEqual(every.map(({ name }) => name))
	})

	it('is what takes a point or gives one, for a point, and not an offset of a path', () => {
		expect(of('binding:a')).toEqual(expect.arrayContaining(['path.circle', 'path.circleThrough', 'point', 'vec2.lerp', 'line.fromPoints']))
		for (const name of ['path.offset', 'path.unite', 'path.bounds', 'style']) expect(of('binding:a')).not.toContain(name)
	})

	it('is what takes a path or gives one, for a path, and not what is made of points alone', () => {
		expect(of('binding:c')).toEqual(expect.arrayContaining(['path.offset', 'path.star', 'path.bounds', 'style']))
		for (const name of ['point', 'vec2.lerp', 'line.fromPoints', 'rect']) expect(of('binding:c')).not.toContain(name)
	})

	it('goes by the path of what is drawn with a style', () => {
		expect(of('binding:s')).toEqual(of('binding:c'))
	})

	it('is what has to do with any one of several', () => {
		expect(of('binding:a', 'binding:c')).toEqual(expect.arrayContaining(['path.offset', 'vec2.lerp']))
		expect(of('binding:l')).toContain('line.intersection')
		expect(of('binding:l')).not.toContain('path.offset')
	})

	it('has what is of the canvas, whatever is selected', () => {
		for (const name of ['solid', 'graphPaper', 'axes']) expect(of('binding:a')).toContain(name)
	})
})

describe('searching for it', () => {
	it('lists only what is drawn, with nothing asked', () => {
		const listed = matching(all, '').map(({ name }) => name)
		expect(listed).toContain('path.circle')
		for (const quiet of ['path.offset', 'path.d', 'style']) expect(listed).not.toContain(quiet)
		expect(matching(all, '   ')).toEqual(matching(all, ''))
	})

	it('finds all the rest, when asked', () => {
		for (const name of ['path.offset', 'path.d', 'style']) expect(names(name)).toContain(name)
	})

	it('has what is listed before what is not, of those alike', () => {
		expect(names('round')[0]).toBe('path.roundRect')
	})

	it('has nothing that is not drawn, whatever is asked', () => {
		expect(names('sin')).not.toContain('sin')
		expect(names('color.rgb')).toEqual([])
	})

	it('has what begins with it first', () => {
		expect(names('circ')[0]).toBe('path.circle')
		expect(names('Star')[0]).toBe('path.star')
	})

	it('finds by what is written, and by letters in order', () => {
		expect(names('path.off')).toContain('path.offset')
		expect(names('prrect')).toContain('path.roundRect')
	})

	it('has nothing for what is nothing', () => {
		expect(names('zzzzzz')).toEqual([])
	})

	it('finds by what else it is known as', () => {
		expect(names('fillet')).toContain('path.roundCorners')
		expect(names('union')[0]).toBe('path.unite')
		expect(names('Bevel')).toContain('path.chamfer')
		// Any word of it does, as its label's do.
		expect(names('stroke to')).toContain('path.offsetStroke')
	})

	it('finds what is written in the program by what it says it is known as', () => {
		const root = parse('{ blob = ^{aliases: ["splat"]} (=> [r: number]: path (path.circle [0 0] r)) }') as LetAST
		expect(matching(addablesIn(root, env), 'splat').map(({ name }) => name)).toEqual(['blob'])
	})
})

describe('adding it', () => {
	const added = (name: string, at: [number, number] = [200, 300]) => withAdded(EMPTY, env, name, at)!
	const value = (name: string) => {
		const { ast, row } = added(name)
		return evaluate(parse(row.replace('binding:', '')), { ast, parent: env, bindings: new Map(bound(ast).map(([n, v]) => [n, { ast: v, env }])) }).value
	}

	it('names it for what it is, and selects that', () => {
		expect(added('path.circle').row).toBe('binding:circle1')
		expect(print(added('path.circle').ast)).toContain('circle1 = (path.circle [200 300] 50)')
		expect(withAdded(parse('{circle1 = 1}') as LetAST, env, 'path.circle', [0, 0])!.row).toBe('binding:circle2')
	})

	it('goes in front of what is there', () => {
		const next = withAdded(parse('[a = (path.circle [0 0] 5)]') as LetAST, env, 'path.rect', [0, 0])!
		expect(print(next.ast)).toMatch(/^\[rect1 = /)
	})

	it.each(['path.circle', 'path.ellipse', 'path.rect', 'path.square', 'path.roundRect', 'path.superellipse', 'path.line', 'path.ngon', 'path.star', 'path.capsule'])(
		'puts %s around the place, big enough to see',
		name => {
			const [[left, top], [right, bottom]] = bounds((value(name) as PathValue).path)
			expect(right - left).toBeGreaterThan(50)
			expect((left + right) / 2).toBeCloseTo(200, -1)
			if (name !== 'path.line') expect(bottom - top).toBeGreaterThan(30)
			expect((top + bottom) / 2).toBeCloseTo(300, -1)
		}
	)

	it('gives what has no place what it would be at first', () => {
		expect(print(added('path.offset').ast)).toContain('offset1 = (path.offset path.empty 10)')
	})

	it.each([
		['point', 'point1 = ^point [200 300]', 'point'],
		['vec2.lerp', 'lerp1 = (vec2.lerp [150 300] [250 300] 0.5)', 'point'],
		['vec2.midpoint', 'midpoint1 = (vec2.midpoint [150 300] [250 300])', 'point'],
		['vec2.offset', 'offset1 = (vec2.offset [200 300] [50 0])', 'point'],
		['vec2.reflect', 'reflect1 = (vec2.reflect [200 300] (line.fromPoints [250 250] [250 350]))', 'point'],
		['line.fromPoints', 'line1 = (line.fromPoints [200 250] [200 350])', 'line'],
		['line.at', 'line1 = (line.at [200 300] 90)', 'line'],
		['line.horizontal', 'line1 = (line.horizontal [200 300])', 'line'],
		['line.vertical', 'line1 = (line.vertical [200 300])', 'line'],
		['ray.fromPoints', 'ray1 = (ray.fromPoints [200 300] [300 300])', 'ray'],
		['ray.at', 'ray1 = (ray.at [200 300] 0)', 'ray'],
		['rect', 'rect1 = (rect [150 250] [100 100])', 'frame'],
		['line.intersection', 'intersection1 = (line.intersection (line.horizontal [200 300]) (line.vertical [200 300]))', 'point'],
	])('adds %s as a guide where it is asked for', (name, written, draw) => {
		const { ast, row } = added(name)
		expect(print(ast)).toContain(written)
		expect(sceneOf(ast, env).filter(shape => shape.row === row).map(shape => shape.draw)).toEqual([draw])
	})

	it('has guides and the canvas be rows of their own, not taking what is selected', () => {
		const alone = all.filter(item => item.alone).map(({ name }) => name)
		expect(alone).toEqual(expect.arrayContaining(['point', 'line.fromPoints', 'line.at', 'ray.fromPoints', 'ray.at', 'rect', 'solid', 'graphPaper', 'axes']))
		expect(alone).not.toContain('path.circle')
	})

	describe('from what is selected', () => {
		const points = parse('[a = ^point [0 0] b = ^point [10 20] c = (path.circle [0 0] 5)]') as LetAST
		const from = (name: string, selected: readonly string[]) =>
			print(withAdded(points, env, name, [200, 300], selected)!.ast)

		it('goes through two points, by referring to them', () => {
			expect(from('line.fromPoints', ['binding:a', 'binding:b'])).toContain('line1 = (line.fromPoints a b)')
			expect(from('line.fromPoints', ['binding:b', 'binding:a'])).toContain('line1 = (line.fromPoints b a)')
		})

		it('has a circle go through three points by referring to them, which stay where they are', () => {
			const three = parse('[point1 = ^point [1710 1970] point3 = ^point [-3730 3900] point2 = ^point [10 -1560]]') as LetAST
			const rows = ['binding:point1', 'binding:point3', 'binding:point2']
			expect(areGuides(three, env, rows)).toBe(true)
			expect(areGuides(points, env, ['binding:a', 'binding:c'])).toBe(false)
			const { ast, row } = withAdded(three, env, 'path.circleThrough', [0, 0], rows)!
			const code = print(ast)
			expect(code).toContain('circleThrough1 = (path.circleThrough point1 point3 point2)')
			for (const point of ['point1 = ^point [1710 1970]', 'point3 = ^point [-3730 3900]', 'point2 = ^point [10 -1560]']) {
				expect(code).toContain(point)
			}
			expect(sceneOf(ast, env).filter(shape => shape.row === row).map(shape => shape.draw)).toEqual(['path'])
		})

		it('goes between two points, by referring to them', () => {
			expect(from('vec2.lerp', ['binding:a', 'binding:b'])).toContain('lerp1 = (vec2.lerp a b 0.5)')
			expect(from('vec2.lerp', ['binding:a'])).toContain('lerp1 = (vec2.lerp a [200 300] 0.5)')
			const { ast, row } = withAdded(points, env, 'vec2.lerp', [200, 300], ['binding:a', 'binding:b'])!
			expect(sceneOf(ast, env).find(shape => shape.row === row)).toMatchObject({ draw: 'point', value: [5, 10] })
		})

		it('goes halfway between two points, by referring to them', () => {
			expect(from('vec2.midpoint', ['binding:a', 'binding:b'])).toContain('midpoint1 = (vec2.midpoint a b)')
			expect(from('vec2.midpoint', ['binding:a'])).toContain('midpoint1 = (vec2.midpoint a [200 300])')
			const { ast, row } = withAdded(points, env, 'vec2.midpoint', [200, 300], ['binding:a', 'binding:b'])!
			expect(sceneOf(ast, env).find(shape => shape.row === row)).toMatchObject({ draw: 'point', value: [5, 10] })
		})

		it('offsets a point, by referring to it', () => {
			expect(from('vec2.offset', ['binding:b'])).toContain('offset1 = (vec2.offset b [50 0])')
			const { ast, row } = withAdded(points, env, 'vec2.offset', [200, 300], ['binding:b'])!
			expect(sceneOf(ast, env).find(shape => shape.row === row)).toMatchObject({ draw: 'point', value: [60, 20] })
		})

		it('is where two lines cross, by referring to them', () => {
			const lines = parse('[a = (line.horizontal [0 10]) b = (line.vertical [20 0])]') as LetAST
			const { ast, row } = withAdded(lines, env, 'line.intersection', [200, 300], ['binding:a', 'binding:b'])!
			expect(print(ast)).toContain('intersection1 = (line.intersection a b)')
			expect(sceneOf(ast, env).find(shape => shape.row === row)).toMatchObject({ draw: 'point', value: [20, 10] })
			expect(print(withAdded(lines, env, 'line.intersection', [200, 300], ['binding:a'])!.ast)).toContain(
				'intersection1 = (line.intersection a (line.vertical [200 300]))'
			)
		})

		it('goes on past the ends of a straight path, by referring to it', () => {
			const paths = parse('[l = (path.line [0 0] [100 0])]') as LetAST
			expect(print(withAdded(paths, env, 'line.along', [200, 300], ['binding:l'])!.ast)).toContain('along1 = (line.along l)')
		})

		it('keeps the points as they are', () => {
			const written = from('line.fromPoints', ['binding:a', 'binding:b'])
			expect(written).toContain('a = ^point [0 0]')
			expect(written).toContain('b = ^point [10 20]')
		})

		it('goes on from one point to where it is asked for', () => {
			expect(from('line.fromPoints', ['binding:a'])).toContain('line1 = (line.fromPoints a [200 300])')
			expect(from('line.at', ['binding:a'])).toContain('line1 = (line.at a 90)')
			expect(from('rect', ['binding:a'])).toContain('rect1 = (rect a [100 100])')
		})

		it('has no more of them than there is a place for', () => {
			expect(from('line.at', ['binding:b', 'binding:a'])).toContain('line1 = (line.at b 90)')
		})

		it('puts a point onto the point selected, by referring to it', () => {
			expect(from('point', ['binding:b'])).toContain('point1 = ^point b')
			expect(from('point', ['binding:b', 'binding:a'])).toContain('point1 = ^point b')
			expect(from('point', ['binding:c'])).toContain('point1 = ^point [200 300]')
			const { ast, row } = withAdded(points, env, 'point', [200, 300], ['binding:b'])!
			expect(sceneOf(ast, env).find(shape => shape.row === row)).toMatchObject({ draw: 'point', value: [10, 20] })
		})

		it('puts a point onto a place that is part of a shape, by referring to it', () => {
			expect(from('point', ['binding:c/arg0'])).toContain('point1 = ^point /c/center:')
			const shapes = parse('[p = (path.polyline [0 0] [30 40] [50 0]) r = (path.rect [0 0] [10 20])]') as LetAST
			const { ast, row } = withAdded(shapes, env, 'point', [200, 300], ['binding:p/arg1'])!
			expect(sceneOf(ast, env).find(shape => shape.row === row)).toMatchObject({ draw: 'point', value: [30, 40] })
			expect(print(withAdded(shapes, env, 'point', [200, 300], ['binding:r/arg1'])!.ast)).toContain('point1 = ^point [200 300]')
		})

		it('leaves out what is not a point', () => {
			expect(from('line.fromPoints', ['binding:c'])).toContain('(line.fromPoints [200 250] [200 350])')
			expect(from('line.fromPoints', ['binding:c', 'binding:a'])).toContain('(line.fromPoints a [200 300])')
		})

		it('comes to the line through them, and follows when one moves', () => {
			const { ast } = withAdded(points, env, 'line.fromPoints', [200, 300], ['binding:a', 'binding:b'])!
			expect(sceneOf(ast, env).find(({ row }) => row === 'binding:line1')!.value).toEqual([[0, 0], [10, 20]])
			const moved = parse(print(ast).replace('[10 20]', '[30 0]'))
			expect(sceneOf(moved, env).find(({ row }) => row === 'binding:line1')!.value).toEqual([[0, 0], [30, 0]])
		})
	})

	describe('with what is selected being what it takes, and one more for what it gives', () => {
		const drawn = parse('[l = (line.vertical [50 0]) arc = (path.arcThrough [0 0] [50 -30] [90 0]) a = ^point [0 0] b = ^point [10 20] c = ^point [3 3]]') as LetAST
		const startOf = (ast: AST): unknown => gripAt(ast, env, 'binding:arc')!.handles.find(h => h.place === 0)!.at

		it('has a point be the image of another across a line, whichever order they are selected in', () => {
			for (const selected of [
				['binding:arc/arg2', 'binding:l', 'binding:arc/arg0'],
				['binding:l', 'binding:arc/arg2', 'binding:arc/arg0'],
				['binding:arc/arg2', 'binding:arc/arg0', 'binding:l'],
			]) {
				const added = withAdded(drawn, env, 'vec2.reflect', [200, 300], selected)!
				expect(added, selected.join()).toMatchObject({ row: 'binding:arc/arg0', into: true })
				expect(print(added.ast)).not.toContain('reflect1')
				const [x, y] = startOf(added.ast) as [number, number]
				expect([x, y + 1]).toEqual([10, expect.closeTo(1)])
				// And it goes on being that, as what it goes by moves.
				expect((startOf(parse(print(added.ast).replace('[90 0]', '[70 0]'))) as number[])[0]).toBeCloseTo(30)
			}
		})

		it('has a point be the image of another across the line halfway between them, with only the two selected, which stay where they are', () => {
			const two = parse('[a = ^point [100 100] b = ^point [300 120]]') as LetAST
			const added = withAdded(two, env, 'vec2.reflect', [200, 300], ['binding:a', 'binding:b'])!
			expect(print(added.ast)).toContain('b = (vec2.reflect a (line.fromPoints [210 10] [190 210]))')
			expect(sceneOf(added.ast, env).find(({ row }) => row === 'binding:b')!.value).toEqual([300, 120])
		})

		it('has a corner worked out from a rect be the image of another, by what only it goes by, the rect staying as it is', () => {
			const rect = parse('[r = (path.rect [100 -80] [200 50])]') as LetAST
			const cornersOf = (ast: AST) =>
				Object.fromEntries(gripAt(ast, env, 'binding:r')!.handles.filter(({ corner }) => corner).map(({ name, at }) => [name, at]))
			const added = withAdded(rect, env, 'vec2.reflect', [0, 0], ['binding:r/@top right', 'binding:r/@bottom right'])!
			expect(added).toMatchObject({ row: 'binding:r/@bottom right', into: true })
			// Its height goes by the image of its top right corner, and nothing else changes.
			expect(print(added.ast)).toMatch(/r = \(path\.rect \[100 -80\] \[200 \(- \(last \(vec2\.reflect /)
			expect(cornersOf(added.ast)).toEqual(cornersOf(rect))
			// Across the x axis, it is as far below it as it is above.
			const across = parse(print(added.ast).replace(/\(line\.fromPoints [^)]*\]\)/, '(line.horizontal [0 0])'))
			expect(cornersOf(across)['bottom right']).toEqual([300, 80])
		})

		it('says nothing of a corner worked out that what it is worked out from cannot have be that', () => {
			const rect = parse('[r = (path.rect [100 -80] [200 50]) l = (line.at [0 0] 30)]') as LetAST
			// A rect cannot be turned, for its right side to be the image of itself across a line that is.
			expect(withAdded(rect, env, 'vec2.reflect', [0, 0], ['binding:r/@top right', 'binding:l', 'binding:r/@bottom right'])).toBeNull()
		})

		it('has a point be offset from another as far as it is now, with only the two selected', () => {
			const two = parse('[a = ^point [100 100] b = ^point [130 140]]') as LetAST
			const added = withAdded(two, env, 'vec2.offset', [0, 0], ['binding:a', 'binding:b'])!
			expect(added).toMatchObject({ row: 'binding:b', into: true })
			expect(print(added.ast)).toContain('b = (vec2.offset a [30 40])')
		})

		it('has a corner of a shape be the image of another across the line through two more, whichever order they are selected in', () => {
			const kite = parse('[k = (path.polygon [0 -100] [-60 0] [0 100] [61 0])]') as LetAST
			const at = (i: number) => `binding:k/arg${i}`
			for (const order of [[0, 2, 1, 3], [1, 0, 2, 3], [2, 1, 0, 3]]) {
				const added = withAdded(kite, env, 'vec2.reflect', [0, 0], order.map(at))!
				expect(added, order.join()).toMatchObject({ row: at(3), into: true })
				// Through the top and the bottom, in the order they were selected.
				expect(print(added.ast), order.join()).toMatch(/\(vec2\.reflect \.\.\/points:\/1 \(line\.fromPoints \.\.\/\.\.\/points:\/[02] \.\.\/\.\.\/points:\/[02]\)\)/)
				// It is across the line through the top and the bottom, as far as the left is from it.
				expect(gripAt(added.ast, env, 'binding:k')!.handles.find(({ place }) => place === 3)!.at).toEqual([60, 0])
			}
		})

		it('has a point wrapped in a reflection stay where it was, as the image of one put apart across the line halfway', () => {
			const one = parse('[p = ^point [10 20]]') as LetAST
			const next = withFilled(one, env, 'binding:p/arg0', { name: 'vec2.reflect', label: 'Reflect', group: 'Point' }, [0, 0])!
			expect(print(next)).toContain('(vec2.reflect [-90 20] (line.fromPoints [-40 -30] [-40 70]))')
			expect(sceneOf(next, env).find(({ row }) => row === 'binding:p')!.value).toEqual([10, 20])
		})

		it('has a point be halfway between two others', () => {
			const added = withAdded(drawn, env, 'vec2.midpoint', [200, 300], ['binding:a', 'binding:b', 'binding:c'])!
			expect(print(added.ast)).toContain('c = (vec2.midpoint a b)')
		})

		it('adds a row of its own, with only what it takes selected', () => {
			const added = withAdded(drawn, env, 'vec2.reflect', [200, 300], ['binding:l', 'binding:a'])!
			expect(print(added.ast)).toContain('reflect1 = (vec2.reflect a l)')
		})
	})

	it('lists the guides and the canvas with nothing asked', () => {
		const listed = matching(all, '').map(({ name }) => name)
		for (const name of ['point', 'vec2.lerp', 'line.fromPoints', 'line.at', 'rect', 'solid', 'graphPaper', 'axes']) expect(listed).toContain(name)
	})

	it('has a solid come in at the back, and a graph paper in front of it', () => {
		const start = parse('[a = (path.circle [0 0] 5)]') as LetAST
		const behind = withAdded(start, env, 'solid', [0, 0])!
		expect(print(behind.ast)).toMatch(/^\[a = .*solid1 = \(solid /)
		expect(behind.row).toBe('binding:solid1')
		const both = withAdded(behind.ast, env, 'graphPaper', [0, 0])!
		expect(print(both.ast)).toMatch(/^\[a = .*graphPaper1 = \(graphPaper "dots"\) solid1 = /)
		expect(both.row).toBe('binding:graphPaper1')
	})

	it('adds another solid or graph paper, as it would anything else', () => {
		const start = parse('[g = (graphPaper "lines") b = (solid "#000")]') as LetAST
		expect(withAdded(start, env, 'graphPaper', [0, 0])).toMatchObject({ row: 'binding:graphPaper1' })
		expect(withAdded(start, env, 'solid', [0, 0])).toMatchObject({ row: 'binding:solid1' })
		expect(print(withAdded(start, env, 'graphPaper', [0, 0])!.ast)).toContain('g = (graphPaper "lines")')
	})

	it('has a program say something else by that name, which goes first', () => {
		const own = parse('{graphPaper = (=> [at: point]: path (path.circle at 5))}') as LetAST
		expect(print(withAdded(own, env, 'graphPaper', [1, 2])!.ast)).toContain('(graphPaper [1 2])')
	})

	it('is nothing for what is not there', () => {
		expect(withAdded(EMPTY, env, 'path.nope', [0, 0])).toBeNull()
	})
})

describe('a line as a guide', () => {
	const root = parse('[l = (line.fromPoints [0 0] [0 10]) c = (path.circle [100 0] 10)]') as LetAST
	const scene = sceneOf(root, env)

	it('is what is drawn of it, and nothing of its parts', () => {
		expect(scene.filter(({ row }) => row === 'binding:l').map(({ draw }) => draw)).toEqual(['line'])
		expect(drawsAt(root, env, 'binding:l')).toBe(true)
		expect(drawsAt(root, env, 'binding:l/arg0')).toBe(false)
	})

	it('is within what it goes through, and no other', () => {
		expect(rowsWithin(scene, [-5, 50], [5, 60])).toEqual(['binding:l'])
		expect(rowsWithin(scene, [5, 50], [15, 60])).toEqual([])
	})

	it('has no size for anything to fit around', () => {
		expect(boundsOfRows(root, env)).toEqual([[90, -10], [110, 10]])
		expect(boxOfRows(scene, ['binding:l'])).toBeNull()
	})
})

describe('what goes in a value of what there is', () => {
	const fillers = (src: string, path: string) =>
		fillersAt(parse(src) as LetAST, env, path).map(({ name }) => name)

	it('has what a prelude writes in Glisp, such as going from degrees to radians', () => {
		const here = fillers('[c = (path.circle [0 0] 10)]', 'binding:c/arg1')
		for (const name of ['to-rad', 'to-deg', 'to-turn', 'turn', 'lerp', 'sin']) expect(here).toContain(name)
	})

	it('has all there is for a color, where one goes', () => {
		const here = fillers('[b = (solid "#ffffff")]', 'binding:b/arg0')
		for (const name of ['color.lerp', 'color.mix', 'color.ramp', 'color.from', 'color.oklch', 'color.invert', 'color.complement']) {
			expect(here).toContain(name)
		}
	})

	it('starts each with what works it out', () => {
		const next = withFilled(parse('[c = (path.circle [0 0] 10)]') as LetAST, env, 'binding:c/arg1', { name: 'to-rad', label: 'to-rad', group: 'Math' }, [0, 0])
		expect(print(next!)).toContain('(path.circle [0 0] (to-rad 10))')
		expect(evaluate(parse('(to-rad 180)'), env).value).toBeCloseTo(Math.PI)
		expect(evaluate(parse('(to-deg pi)'), env).value).toBeCloseTo(180)
	})
})

describe('what a program has of its own', () => {
	const PROGRAM = parse(`{
		flower = (=> [c: vec2 r: number]: path (path.circle c r))
		twice = (=> [n: number]: number (* n 2))
		a = 1
	}`) as LetAST
	const own = addablesIn(PROGRAM, env)

	it('is listed first, if it gives something drawn', () => {
		const listed = matching(own, '')
		expect(listed[0]).toMatchObject({ name: 'flower', group: 'Project' })
		expect(own.map(({ name }) => name)).not.toContain('twice')
	})

	it('goes by what it comes to, if it does not say', () => {
		const unsaid = parse('{a = (=> [r: number]: _ (path.circle [0 0] r)) b = (=> [r: number]: _ r)}') as LetAST
		const listed = addablesIn(unsaid, env).map(({ name }) => name)
		expect(listed).toContain('a')
		expect(listed).not.toContain('b')
	})

	it('is not what is not a function', () => {
		expect(own.map(({ name }) => name)).not.toContain('a')
	})

	it('is called by its name, in what it starts as', () => {
		const { ast, row } = withAdded(PROGRAM, env, 'twice', [0, 0])!
		expect(row).toBe('binding:twice1')
		expect(print(ast)).toContain('twice1 = (twice 0)')
		expect(check(ast, env).filter(({ level }) => level === 'error')).toEqual([])
	})

	it('goes where it was asked for, if it says where it is', () => {
		const placed = parse('{p = (=> [at: vec2 r: number]: path (path.circle at r))}') as LetAST
		expect(print(withAdded(placed, env, 'p', [7, 8])!.ast)).toContain('p1 = (p [7 8] 0)')
	})

	it('goes before what it was given, by the same name', () => {
		const shadow = parse('{style = (=> [a: path]: path a)}') as LetAST
		const items = addablesIn(shadow, env).filter(({ name }) => name === 'style')
		expect(items).toHaveLength(1)
		expect(items[0]!.group).toBe('Project')
	})
})

describe('what goes where a value is selected', () => {
	const SRC = `{
		n = 5
		v = [1 2]
		f = (=> [x: number]: number (* x 2))
		g = (=> [p: path]: path p)
		h = (=> [a: string]: number 1)
		c = (path.circle [0 0] 10)
		s = (path.square v n)
	}`
	const root = parse(SRC) as LetAST
	const at = (path: string) => fillersAt(root, env, path)
	const names = (path: string) => at(path).map(({ name }) => name)

	it('is what gives a number, for a number', () => {
		const here = names('binding:c/arg1')
		for (const name of ['sin', '+', 'f', 'n']) expect(here).toContain(name)
		for (const name of ['path.circle', 'v', 'c', 'color.rgb', 'g']) expect(here).not.toContain(name)
	})

	it('is found by what else it is known as, a symbol by its word', () => {
		const found = (query: string) => matching(at('binding:c/arg1'), query).map(({ name }) => name)
		expect(found('mul')[0]).toBe('*')
		expect(found('multiply')).toContain('*')
		expect(found('plus')).toContain('+')
		expect(found('negate')[0]).toBe('negate')
	})

	it('is what gives a place, for a place', () => {
		const here = names('binding:c/arg0')
		for (const name of ['+', '-', 'v']) expect(here).toContain(name)
		for (const name of ['sin', 'n', 'path.circle']) expect(here).not.toContain(name)
	})

	it('has what is there to refer to first, then what takes what is there, then the rest', () => {
		const here = at('binding:c/arg1')
		expect(here[0]).toMatchObject({ name: 'n', group: 'Values', value: true })
		const groupOf = (of: string) => here.find(({ name }) => name === of)!.group
		expect(groupOf('sin')).toBe('Wrap')
		expect(groupOf('f')).toBe('Wrap')
		expect(groupOf('h')).toBe('Project')
		const groups = here.map(({ group }) => group)
		expect(groups.indexOf('Values')).toBeLessThan(groups.indexOf('Wrap'))
		expect(groups.indexOf('Wrap')).toBeLessThan(groups.indexOf('Project'))
	})

	it('has a wrap give what is wanted, and not only take what is there', () => {
		// A number can be made a string of, which is no use for a radius.
		expect(names('binding:c/arg1')).not.toContain('show')
	})

	it('wraps a place in what takes a place', () => {
		expect(at('binding:c/arg0').find(({ name }) => name === '+')!.group).toBe('Wrap')
	})

	it('goes by what it has, where nothing says what it wants', () => {
		const here = names('binding:n')
		expect(here).toContain('sin')
		expect(here).not.toContain('path.circle')
		expect(here).not.toContain('n')
	})

	it('leaves out what would come back to itself', () => {
		expect(names('binding:s/arg1')).not.toContain('n1')
		const self = parse('{a = 1 b = (+ a 1)}') as LetAST
		expect(fillersAt(self, env, 'binding:a').map(({ name }) => name)).not.toContain('b')
	})

	it('refers to what it is, and takes what was there', () => {
		const put = (path: string, name: string) => print(withFilled(root, env, path, at(path).find(item => item.name === name)!, [7, 8])!)
		expect(put('binding:c/arg1', 'n')).toContain('c = (path.circle [0 0] n)')
		expect(put('binding:c/arg1', 'sin')).toContain('c = (path.circle [0 0] (sin 10))')
		expect(put('binding:c/arg1', 'f')).toContain('c = (path.circle [0 0] (f 10))')
		expect(put('binding:c/arg1', 'h')).toContain('c = (path.circle [0 0] (h ""))')
		expect(put('binding:c/arg0', '+')).toContain('c = (path.circle (+ [0 0]) 10)')
	})

	it('leaves what is said of it as it was', () => {
		const pinned = parse('{n = 5 c = (path.circle [0 0] @10)}') as LetAST
		const here = fillersAt(pinned, env, 'binding:c/arg1').find(({ name }) => name === 'n')!
		expect(print(withFilled(pinned, env, 'binding:c/arg1', here, [0, 0])!)).toContain('(path.circle [0 0] @n)')
	})

	it('is nothing, for what is not there', () => {
		expect(at('binding:nope')).toEqual([])
	})

	it('has all that can be seen from there to refer to, the nearest first: what a block it is in names, and what a function it is in is given', () => {
		const nested = parse(`[
			k = 3
			c = {r = 5 q = [1 2] (path.circle [0 0] 10)}
			f = (=> [w: number t: string]: path (path.circle [0 0] 10))
			h = {k = (+ 1 2) k}
		]`) as LetAST
		const seen = (path: string) => fillersAt(nested, env, path).filter(({ value }) => value).map(({ name }) => name)
		expect(seen('binding:c/body/arg1').slice(0, 2)).toEqual(['r', 'k'])
		expect(seen('binding:c/body/arg0')).toEqual(['q'])
		// What a function is given is one of what it says it takes, and nothing else.
		expect(seen('binding:f/body/arg1').slice(0, 2)).toEqual(['w', 'k'])
		expect(seen('binding:f/body/arg1')).not.toContain('t')
		// What is named there is not what it refers to, nor what is named the same further out, which it hides.
		expect(seen('binding:c/binding:r')).not.toContain('r')
		expect(seen('binding:h/binding:k/arg0')).not.toContain('k')
		const put = withFilled(nested, env, 'binding:c/body/arg1', fillersAt(nested, env, 'binding:c/body/arg1')[0]!, [0, 0])!
		expect(print(put)).toContain('c = {r = 5 q = [1 2] (path.circle [0 0] r)}')
	})
})

describe('what is a function of the program', () => {
	const root = parse('{g = (=> [p: path d: number]: path (path.offset p d))}') as LetAST

	it('takes what a function given would, and is called by name', () => {
		const circle = evaluate(parse('(path.circle [0 0] 1)'), env).value
		const found = filtersFor([circle], env, functionsOfProgram(root, env)).find(({ name }) => name === 'g')!
		expect(found.label).toBe('g')
		const wrapped = wrappedAt(parse('{g = (=> [p: path d: number]: path (path.offset p d)) c = (path.circle [0 0] 1)}'), env, 'binding:c', found)!
		expect(print(wrapped)).toContain('c = (g (path.circle [0 0] 1) 0)')
	})

	it('is not what does not take it', () => {
		expect(filtersFor([5], env, functionsOfProgram(root, env)).map(({ name }) => name)).not.toContain('g')
	})
})

describe('what there is to refer to, nearest first', () => {
	const program = (field: string) =>
		parse(`[n = 5 p = ^{suffix: "%"} 20 g = ^Width 4 s = ^StrokeWidth 2 t = "#00f" c = ^color "#f00" a = (style (path.rect [0 0] [1 1]) {${field}})]`) as LetAST
	const named = (field: string, key: string): string[] => {
		const root = program(field)
		const all = fillersAt(root, env, `binding:a/arg1/field:${key}`).filter(({ value }) => value).map(({ name }) => name)
		return all.filter(name => 'npgstc'.includes(name))
	}

	it('is the width of a line, then a width, then a number, then what means something else', () => {
		expect(named('width: 3', 'width')).toEqual(['s', 'g', 'n', 'p'])
	})

	it('is a color before text that is not said to be one', () => {
		expect(named('fill: "#ff0000"', 'fill')).toEqual(['c', 't'])
	})
})

describe('what a node can be', () => {
	it('is a value, or anything that can be called, drawn or not', () => {
		const nodes = nodesIn(EMPTY, env)
		expect(nodes.slice(0, 4).map(({ label }) => label)).toEqual(['Number', 'Vector', 'Text', 'Boolean'])
		for (const name of ['sin', 'path.circle', 'vec2.scale']) expect(nodes.map(node => node.name)).toContain(name)
	})

	it('starts as the value, or as a call that is given what it needs', () => {
		expect(print(nodeOf(EMPTY, env, 'value:vector')!.ast)).toBe('[]')
		// What a canvas has by itself is there alone too: a place, and what moves things.
		expect(nodesIn(EMPTY, env).filter(({ group }) => group === 'Values').map(({ label }) => label)).toEqual(['Number', 'Vector', 'Text', 'Boolean', 'Point', 'Matrix', 'Press', 'Interval', 'Timer'])
		for (const [name, code] of [['value:point', '^point [0 0]'], ['value:matrix', '(mat2d.trs [0 0])']] as const) {
			const node = nodeOf(EMPTY, env, name)!
			expect(print(node.ast)).toBe(code)
			expect(check(node.ast, env).filter(({ level }) => level === 'error')).toEqual([])
		}
		const sin = nodeOf(EMPTY, env, 'sin')!
		expect(sin.stem).toBe('sin')
		expect(check(sin.ast, env).filter(({ level }) => level === 'error')).toEqual([])
		expect(nodeOf(EMPTY, env, 'no.such')).toBeNull()
	})
})

describe('a number typed where one is wanted', () => {
	const root = parse('[c = (path.circle [0 0] ()) a = (style (path.rect [0 0] [1 1]) {fill: "#f00"})]') as VecAST
	const typed = (path: string, source: string): string | null => {
		const next = withNumberTyped(root, env, path, source)
		return next === null ? null : print(next)
	}

	it('is written there as it was typed, in place of what is there', () => {
		expect(typed('binding:c/arg1', '10.5')).toBe('[c = (path.circle [0 0] 10.5) a = (style (path.rect [0 0] [1 1]) {fill: "#f00"})]')
		expect(typed('binding:c/arg1', ' 3 ')).toContain('(path.circle [0 0] 3)')
	})

	it('is nothing outside of what the type says a number is between', () => {
		expect(typed('binding:c/arg1', '-3')).toBeNull()
		expect(typed('binding:c/arg1', '0')).not.toBeNull()
	})

	it('is nothing while it is not a number, which is asked for by name', () => {
		for (const source of ['', 'pi', '10.', '"a"', 'true', '[1 2]']) expect(typed('binding:c/arg1', source)).toBeNull()
	})

	it('is nothing where something else is wanted', () => {
		expect(typed('binding:c/arg0', '10.5')).toBeNull()
		expect(typed('binding:a/arg1/field:fill', '10.5')).toBeNull()
	})
})
