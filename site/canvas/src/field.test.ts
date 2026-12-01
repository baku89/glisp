import { buildPrelude, evaluate, infer, parse as expression, print } from '@glisp/lang'
import { describe, expect, it } from 'vitest'

import { FIELD_ICON, type PathValue, withGraphics } from './graphics'
import { parse } from './program.testing'
import { sceneOf } from './scene'

const env = withGraphics(buildPrelude())
const valueOf = (source: string) => evaluate(expression(source), env)
const curvesOf = (source: string) => (valueOf(source).value as PathValue).path.curves
const RIGHT = '(=> [p: point]: point (+ p [10 0]))'

describe('a field', () => {
	it('is a type a program can say, which a function of a point that gives a point fits', () => {
		const type = valueOf('Field').value as { fits(value: unknown): boolean; meta: Map<string, never> }
		expect(type.fits(valueOf(RIGHT).value)).toBe(true)
		expect(type.fits([0, 0])).toBe(false)
		expect(evaluate(type.meta.get('icon')!, env).value).toBe(FIELD_ICON)
	})

	it('takes a function that is of any two numbers, with nothing to say against it', () => {
		const { value, diagnostics } = valueOf('(distort [[0 0] [5 5]] (=> [p: vec2] (vec2.scale p 2)))')
		expect(value).toEqual([[0, 0], [10, 10]])
		expect(diagnostics).toEqual([])
	})

	it('can be named, and said to be one', () => {
		const scene = sceneOf(parse(`[f = ^Field ${RIGHT} a = (distort ^PointCloud [[0 0] [1 2]] f)]`), env)
		expect(scene.map(({ draw }) => draw)).toEqual(['point', 'point'])
	})
})

describe('a point cloud distorted by a field', () => {
	it('has each place where the field has it go, and is a point cloud still', () => {
		const source = `(distort ^PointCloud [[0 0] [1 2]] ${RIGHT})`
		expect(valueOf(source).value).toEqual([[10, 0], [11, 2]])
		expect(evaluate(infer(expression(source), env)!.meta!.get('summary')!, env).value).toBe('Point Cloud')
	})

	it('stays where it is with no field said, or one that gives no place', () => {
		expect(valueOf('(distort [[0 0] [1 2]])').value).toEqual([[0, 0], [1, 2]])
		expect(valueOf('(distort [[0 0] [1 2]] (=> [p: point] "nowhere"))').value).toEqual([[0, 0], [1, 2]])
	})
})

describe('a path distorted by a field', () => {
	it('has each vertex where the field has it go', () => {
		const [curve] = curvesOf(`(distort (path.polyline [0 0] [10 0] [10 10]) ${RIGHT})`)
		const points = curve!.vertices.map(({ point }) => [...point])
		expect(points[0]).toEqual([10, 0])
		expect(points.at(-1)).toEqual([20, 10])
	})

	it('bends a straight line where the field does, with vertices added to follow it', () => {
		const bent = '(=> [p: point]: point [(p 0) (+ (p 1) (* 0.01 (p 0) (p 0)))])'
		const [curve] = curvesOf(`(distort (path.line [0 0] [100 0]) ${bent})`)
		const end = curve!.vertices.at(-1)!
		expect([...end.point]).toEqual([100, 100])
		expect(end.command).toBe('C')
	})

	it('is the same path with no field said', () => {
		const [curve] = curvesOf('(distort (path.polyline [0 0] [10 0] [10 10]))')
		expect(curve!.vertices.map(({ point }) => [...point])).toEqual([[0, 0], [10, 0], [10, 10]])
	})

	it('is drawn as a path', () => {
		const scene = sceneOf(parse(`[a = (distort (path.circle [0 0] 10) ${RIGHT})]`), env)
		expect(scene.map(({ draw }) => draw)).toEqual(['path'])
	})
})

describe('a path copied to a point cloud', () => {
	it('is one path, with a copy at each place, moved by it', () => {
		const curves = curvesOf('(path.copyTo (path.rect [-1 -1] [1 1]) [[10 0] [0 20] [5 5]])')
		expect(curves).toHaveLength(3)
		expect([...curves[1]!.vertices[0]!.point]).toEqual([-1, 19])
	})

	it('is nothing for no places', () => {
		expect(curvesOf('(path.copyTo (path.rect [-1 -1] [1 1]) [])')).toHaveLength(0)
	})

	it('goes to where what is scattered is', () => {
		const source = '[a = (path.copyTo (path.circle [0 0] 2) (path.scatter (path.circle [100 50] 30) 7))]'
		const [drawn] = sceneOf(parse(source), env)
		expect(drawn!.draw).toBe('path')
		expect(print(parse(source))).toBe(source)
	})
})

describe('distorting and copying, among what can be added', () => {
	it('are there', async () => {
		const { addablesIn, matching } = await import('./quickAdd')
		const all = addablesIn(parse('{a = 1}') as never, env)
		expect(matching(all, 'distort').map(({ name }) => name)).toContain('distort')
		expect(matching(all, 'copy').map(({ name }) => name)).toContain('path.copyTo')
		expect(matching(all, 'distort').map(({ name }) => name)).toContain('distort')
	})
})

describe('distorting, added to what is selected', () => {
	it('is written with a field that moves nothing, for what it does to be written in', async () => {
		const { withAdded } = await import('./quickAdd')
		const root = parse('[c = (path.circle [100 100] 50) s = (path.scatter (path.circle [100 50] 30) 5) d = (path.circle [0 0] 3)]')
		const added = (name: string, selected: string[]) => print(withAdded(root as never, env, name, [10, 10], selected)!.ast)
		expect(added('distort', ['binding:c'])).toContain('distort1 = (distort c Field.identity)')
		expect(added('distort', ['binding:s'])).toContain('distort1 = (distort s Field.identity)')
		// A path and a point cloud go where each fits, whichever was selected first.
		expect(added('path.copyTo', ['binding:s', 'binding:d'])).toContain('copyTo1 = (path.copyTo d s)')
	})
})

describe('a field made by a function', () => {
	const moved = (field: string, place = '[[12 34]]') => (valueOf(`(distort ${place} ${field})`).value as [number, number][])[0]!

	it('is a field, by what the function says it gives', () => {
		const type = valueOf('Field').value as { fits(value: unknown): boolean }
		for (const source of ['(Field.curlNoise 20 100)', '(Field.wave 5 40)', '(Field.twirl [0 0] 100 90)', '(Field.bulge [0 0] 100 0.5)']) {
			expect(type.fits(valueOf(source).value)).toBe(true)
			expect(evaluate(infer(expression(source), env)!.meta!.get('summary')!, env).value).toBe('Field')
			expect(valueOf(source).diagnostics).toEqual([])
		}
	})

	it('of a curl noise moves places, the same for the same seed and otherwise for another', () => {
		const [x, y] = moved('(Field.curlNoise 20 100)')
		expect(Math.hypot(x - 12, y - 34)).toBeGreaterThan(0.1)
		expect(Math.hypot(x - 12, y - 34)).toBeLessThan(50)
		expect(moved('(Field.curlNoise 20 100 seed: 3)')).toEqual(moved('(Field.curlNoise 20 100 seed: 3)'))
		expect(moved('(Field.curlNoise 20 100 seed: 3)')).not.toEqual(moved('(Field.curlNoise 20 100 seed: 4)'))
	})

	it('of a wave, a twirl or a bulge moves places as distorting a path by each does', () => {
		expect(moved('(Field.wave 5 40)', '[[10 0]]')[1]).toBeCloseTo(5)
		expect(moved('(Field.twirl [0 0] 10 90)', '[[20 0]]')).toEqual([20, 0])
		expect(moved('(Field.bulge [0 0] 10 1)', '[[5 0]]')[0]).toBeCloseTo(7.5)
	})

	it('distorts a path, which comes out as curves that follow it', () => {
		const [curve] = curvesOf('(distort (path.line [0 0] [300 0]) (Field.curlNoise 20 100))')
		expect(curve!.vertices.length).toBeGreaterThan(2)
		expect(curve!.vertices.every(({ point: [x, y] }) => Number.isFinite(x) && Number.isFinite(y))).toBe(true)
	})

	it('is among what can go where a field is wanted', async () => {
		const { fillersAt } = await import('./quickAdd')
		const root = parse('[a = (distort (path.circle [0 0] 10) (=> [p: point]: point p))]')
		expect(fillersAt(root as never, env, 'binding:a/arg1').map(({ name }) => name)).toEqual(
			expect.arrayContaining(['Field.identity', 'Field.curlNoise', 'Field.wave', 'Field.twirl', 'Field.bulge'])
		)
	})
})

describe('distorting a point cloud that is selected', () => {
	it('goes around it where it is, rather than beside it', async () => {
		const { areGuides, changesGuides } = await import('./quickAdd')
		const { filtersFor, wrappedAt } = await import('@glisp/tweeq/filters')
		const { valueOfRow } = await import('./scene')
		const root = parse('[s = (path.scatter (path.circle [100 50] 30) 5)]')
		// Places are there to go by, and are referred to by what is made of them: but not by what
		// makes other places of them, which they are what it is of.
		expect(areGuides(root as never, env, ['binding:s'])).toBe(true)
		const fnOf = (name: string) => filtersFor([valueOfRow(root, env, 'binding:s')], env).find(other => other.name === name)!.fn
		expect(changesGuides(fnOf('distort'))).toBe(true)
		expect(changesGuides(fnOf('path.convexHull'))).toBe(false)
		const filter = filtersFor([valueOfRow(root, env, 'binding:s')], env).find(({ name }) => name === 'distort')!
		expect(filter.more).toEqual([])
		const around = wrappedAt(root, env, 'binding:s', filter, 's')!
		expect(print(around)).toBe('[s = (distort s = (path.scatter (path.circle [100 50] 30) 5) Field.identity)]')
		expect(sceneOf(around as never, env).map(({ draw }) => draw)).toEqual(Array.from({ length: 5 }, () => 'point'))
	})
})

describe('the field that moves nothing', () => {
	it('is a field itself, and nothing that makes one', () => {
		const type = valueOf('Field').value as { fits(value: unknown): boolean }
		const { value, diagnostics } = valueOf('Field.identity')
		expect(type.fits(value)).toBe(true)
		expect(diagnostics).toEqual([])
		expect(valueOf('(distort [[1 2]] Field.identity)').value).toEqual([[1, 2]])
		expect(valueOf('(distort [[1 2]] Field.identity)').diagnostics).toEqual([])
		expect(valueOf('(Field.identity [3 4])').value).toEqual([3, 4])
	})

	it('goes where a field is wanted, written as what it is of a field', async () => {
		const { check } = await import('@glisp/lang')
		const { fillersAt, withFilled } = await import('./quickAdd')
		const root = parse('[a = (distort (path.circle [0 0] 10) (Field.curlNoise 20 100))]')
		const filler = fillersAt(root as never, env, 'binding:a/arg1').find(({ name }) => name === 'Field.identity')!
		expect(filler.value).toBe(true)
		const filled = withFilled(root as never, env, 'binding:a/arg1', filler, [0, 0])!
		expect(print(filled)).toBe('[a = (distort (path.circle [0 0] 10) Field.identity)]')
		expect(check(filled, env).filter(({ level }) => level === 'error')).toEqual([])
	})
})

describe('a field to show', () => {
	it('is what a value moves a place by, where what it is of says it is a field', async () => {
		const { fieldOf } = await import('./graphics')
		const typed = (source: string) => fieldOf(valueOf(source).value, infer(expression(source), env))
		expect(typed('(Field.wave 5 40)')!([10, 0])[1]).toBeCloseTo(5)
		expect(typed('Field.identity')!([3, 4])).toEqual([3, 4])
		// A function that is not said to be one is not shown as one, nor is anything else.
		expect(typed('vec2.scale')).toBeNull()
		expect(typed('[1 2]')).toBeNull()
	})
})

describe('distorting, of a path or of a point cloud', () => {
	it('gives what it is given: a path of a path, and places of places', () => {
		const typeOf = (source: string) => infer(expression(source), env)!
		expect(typeOf('(distort (path.circle [0 0] 10) Field.identity)').typeName).toBe('path')
		const places = typeOf('(distort (path.scatter (path.circle [0 0] 10) 5) Field.identity)')
		expect(evaluate(places.meta!.get('summary')!, env).value).toBe('Point Cloud')
		const scene = sceneOf(parse('[a = (distort (path.scatter (path.circle [0 0] 10) 5) (Field.wave 5 40)) b = (distort (path.circle [0 0] 10) (Field.wave 5 40))]'), env)
		expect(scene.map(({ draw }) => draw)).toEqual(['path', 'point', 'point', 'point', 'point', 'point'])
	})
})

describe('distorting along the flow of a field', () => {
	const at = (rest: string) => (valueOf(`(distort ^PointCloud [[10 0]] (=> [p: point]: point [(- (p 0) (p 1)) (+ (p 1) (p 0))]) ${rest})`).value as [number, number][])[0]!

	it('is at once with nothing said, and nowhere for no amount', () => {
		expect(at('')).toEqual([10, 10])
		expect(at('amount: 0')).toEqual([10, 0])
	})

	it('goes around with the field in many steps, rather than straight off', () => {
		expect(Math.hypot(...at('amount: 1.5708'))).toBeGreaterThan(15)
		const [x, y] = at('amount: 1.5708 steps: 64')
		expect(Math.hypot(x, y)).toBeLessThan(11)
		expect(x).toBeLessThan(1)
	})

	it('takes an amount that is not whole, and moves smoothly through one that is', () => {
		const slope = (amount: number) => (at(`amount: ${amount + 1e-4} steps: 8`)[0] - at(`amount: ${amount - 1e-4} steps: 8`)[0]) / 2e-4
		expect(slope(0.999)).toBeCloseTo(slope(1.001), 1)
	})

	it('carries a path along as well', () => {
		const [curve] = curvesOf('(distort (path.line [0 0] [200 0]) (Field.curlNoise 20 100) amount: 4 steps: 16)')
		expect(curve!.vertices.length).toBeGreaterThan(2)
		expect(curve!.vertices.every(({ point: [x, y] }) => Number.isFinite(x) && Number.isFinite(y))).toBe(true)
	})
})
