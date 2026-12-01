import { buildPrelude, check, evaluate, infer, type LetAST, parse as read, print, solve } from '@glisp/lang'
import { callOf, functionsIn } from '@glisp/tweeq/filters'
import { describe, expect, it } from 'vitest'

import { matrixOfPoints, type Taken, withGraphics } from './graphics'
import { parse } from './program.testing'
import { changed, gripAt, linked, rowsOfHandle, sceneOf, snapPointsOf } from './scene'

const env = withGraphics(buildPrelude())
const valueOf = (source: string) => evaluate(parse(source), env).value

describe('the matrix that takes places to others', () => {
	const at = (m: readonly number[], [x, y]: readonly [number, number]) => [m[0]! * x + m[2]! * y + m[4]!, m[1]! * x + m[3]! * y + m[5]!]
	const takes = (pairs: readonly Taken[]) => {
		const m = matrixOfPoints(pairs)
		for (const [from, to] of pairs) {
			const [x, y] = at(m, from)
			expect(x).toBeCloseTo(to[0])
			expect(y).toBeCloseTo(to[1])
		}
		return m
	}

	it('does nothing, with none', () => {
		expect(matrixOfPoints([])).toEqual([1, 0, 0, 1, 0, 0])
	})

	it('only moves, with one', () => {
		expect(takes([[[5, 5], [20, 30]]])).toEqual([1, 0, 0, 1, 15, 25])
	})

	it('moves, turns and scales as much each way, with two', () => {
		expect(takes([[[0, 0], [10, 10]], [[1, 0], [10, 12]]])).toEqual([0, 2, -2, 0, 10, 10])
		const other = takes([[[3, 4], [50, -20]], [[-2, 7], [8, 31]]])
		// Neither sheared nor flipped.
		expect(other[0]).toBe(other[3])
		expect(other[1]).toBe(-other[2]!)
		expect(takes([[[5, 5], [5, 5]], [[20, -3], [20, -3]]])).toEqual([1, 0, 0, 1, 0, 0])
	})

	it('scales each way by itself and shears, with three', () => {
		expect(takes([[[0, 0], [10, 10]], [[1, 0], [13, 10]], [[0, 1], [11, 12]]])).toEqual([3, 0, 1, 2, 10, 10])
		// Flipped, which two cannot say.
		expect(takes([[[0, 0], [0, 0]], [[1, 0], [1, 0]], [[0, 1], [0, -1]]])).toEqual([1, 0, 0, -1, 0, 0])
		takes([[[3, 4], [50, -20]], [[-2, 7], [8, 31]], [[9, 9], [-4, 0]]])
	})

	it('goes by one fewer, where they say nothing of the rest', () => {
		// Two that are one place only move.
		expect(matrixOfPoints([[[5, 5], [20, 30]], [[5, 5], [40, 50]]])).toEqual([1, 0, 0, 1, 15, 25])
		// Three in a line are as the first two.
		expect(matrixOfPoints([[[0, 0], [10, 10]], [[1, 0], [10, 12]], [[2, 0], [99, 99]]])).toEqual([0, 2, -2, 0, 10, 10])
	})

	it('is `mat2d.fromPoints`, of as many as are said, which starts as doing nothing', () => {
		expect(valueOf('(mat2d.fromPoints [[5 5] [20 30]])')).toEqual([1, 0, 0, 1, 15, 25])
		expect(valueOf('(mat2d.fromPoints [[0 0] [10 10]] [[1 0] [10 12]])')).toEqual([0, 2, -2, 0, 10, 10])
		expect(valueOf('(mat2d.fromPoints [[0 0] [10 10]] [[1 0] [13 10]] [[0 1] [11 12]])')).toEqual([3, 0, 1, 2, 10, 10])
		// What a place starts as, said, is a place that stays: it is not what goes unsaid.
		expect(valueOf('(mat2d.fromPoints [[0 0] [10 10]] [[100 0] [100 0]])')).not.toEqual([1, 0, 0, 1, 10, 10])
		expect(valueOf('(mat2d.fromPoints [[0 0] [10 10]] c: [[1 0] [10 12]])')).toEqual([0, 2, -2, 0, 10, 10])
		const filter = functionsIn(env).find(({ name }) => name === 'mat2d.fromPoints')!
		expect(print(callOf(filter, [], env))).toBe('(mat2d.fromPoints [[0 0] [0 0]])')
	})

	it('is not a call, with a place that has nowhere to go', () => {
		const { diagnostics } = evaluate(parse('(mat2d.fromPoints [[0 0] [10 10]] [1 0])'), env)
		expect(diagnostics.some(({ level }) => level === 'error')).toBe(true)
	})
})

describe('what is moved by a matrix from places', () => {
	const held = (matrix: string) => {
		const root = parse(`[p = ^point [300 300] t = (path.transform (path.circle [0 0] 10) ${matrix})]`)
		const grip = gripAt(root, env, 'binding:t')!
		return { root, grip, after: (changes: Parameters<typeof changed>[3]) => print(changed(root, env, 'binding:t', changes).ast!) }
	}
	const two = held('(mat2d.fromPoints [[0 0] [50 50]] [[100 0] [50 150]])')

	it('has a handle at each place, and at where each goes', () => {
		expect(two.grip.handles.map(({ name, at, place }) => [name, at, place])).toEqual([
			['from a', [0, 0], '0/0'],
			['to a', [50, 50], '0/1'],
			['from b', [100, 0], '1/0'],
			['to b', [50, 150], '1/1'],
		])
		expect(held('(mat2d.fromPoints [[0 0] [50 50]])').grip.handles.map(({ name }) => name)).toEqual(['from a', 'to a'])
		expect(held('(mat2d.fromPoints [[0 0] [50 50]] [[100 0] [50 150]] [[0 100] [0 0]])').grip.handles).toHaveLength(6)
	})

	it('has each of them say its own place', () => {
		expect(two.after(two.grip.handles[2]!.to([200, 0], [100, 0]))).toContain('(mat2d.fromPoints [[0 0] [50 50]] [[200 0] [50 150]])')
		expect(two.after(two.grip.handles[3]!.to([150, 50], [50, 150]))).toContain('(mat2d.fromPoints [[0 0] [50 50]] [[100 0] [150 50]])')
	})

	it('has one of them put on a point refer to it, and go where it goes', () => {
		const handle = two.grip.handles[3]!
		expect(rowsOfHandle(two.root, env, 'binding:t', handle)).toEqual(['binding:t/arg1/arg1/1'])
		const snap = snapPointsOf(two.root, env, sceneOf(two.root, env).filter(({ row }) => row === 'binding:p'))[0]!
		const moved = changed(two.root, env, 'binding:t', handle.to([300, 300], [50, 150])).ast!
		const next = linked(moved, env, 'binding:t', handle.place as '1/1', snap)!
		expect(print(next)).toMatch(/\(mat2d\.fromPoints \[\[0 0\] \[50 50\]\] \[\[100 0\] [^\[\]]*p[^\[\]]*\]\)/)
	})

	it('refers to it all the same, where the place is said by its name, as what can go unsaid is', () => {
		const named = held('(mat2d.fromPoints [[0 0] [50 50]] b: [[100 0] [50 150]])')
		const handle = named.grip.handles[3]!
		expect(rowsOfHandle(named.root, env, 'binding:t', handle)).toEqual(['binding:t/arg1/kw:b/1'])
		const snap = snapPointsOf(named.root, env, sceneOf(named.root, env).filter(({ row }) => row === 'binding:p'))[0]!
		const moved = changed(named.root, env, 'binding:t', handle.to([300, 300], [50, 150])).ast!
		const next = linked(moved, env, 'binding:t', handle.place as '1/1', snap)!
		expect(print(next)).toMatch(/b: \[\[100 0\] [^\[\]]*p[^\[\]]*\]\)/)
	})

	it('moves by where they go to, and what they are taken from stays', () => {
		expect(two.after(two.grip.move!([5, -5]))).toContain('(mat2d.fromPoints [[0 0] [55 45]] [[100 0] [55 145]])')
		const one = held('(mat2d.fromPoints [[0 0] [50 50]])')
		expect(one.after(one.grip.move!([5, -5]))).toContain('(mat2d.fromPoints [[0 0] [55 45]])')
	})

	it('is scaled as much each way and turned by where two go to', () => {
		expect(two.grip.box!.even).toBe(true)
		expect(two.after(two.grip.box!.scaled(2, 2, [50, 50]))).toContain('(mat2d.fromPoints [[0 0] [50 50]] [[100 0] [50 250]])')
		expect(two.after(two.grip.box!.turned!(90, [50, 50]))).toContain('(mat2d.fromPoints [[0 0] [50 50]] [[100 0] [-50 50]])')
	})

	it('is scaled each way by itself by where three go to', () => {
		const three = held('(mat2d.fromPoints [[0 0] [0 0]] [[100 0] [100 0]] [[0 100] [0 100]])')
		expect(three.grip.box!.even).toBe(false)
		expect(three.after(three.grip.box!.scaled(2, 3, [0, 0]))).toContain('(mat2d.fromPoints [[0 0] [0 0]] [[100 0] [200 0]] [[0 100] [0 300]])')
	})
})

describe('matrices multiplied', () => {
	const A = '(mat2d.translate [10 0])'
	const B = '(mat2d.scale [2 2])'

	it('are their product, the last applied first, and not component by component', () => {
		expect(valueOf(`(* ${A} ${B})`)).toEqual([2, 0, 0, 2, 10, 0])
		expect(valueOf(`(* ${B} ${A})`)).toEqual([2, 0, 0, 2, 20, 0])
		expect(valueOf(`(* ${A} ${B})`)).toEqual(valueOf(`(mat2d.mul ${A} ${B})`))
		expect(valueOf('(* [1 0 0 1 5 5])')).toEqual([1, 0, 0, 1, 5, 5])
	})

	it('are a matrix, to what checks the program', () => {
		expect(infer(parse(`(* ${A} ${B})`), env)?.typeName).toBe(infer(parse(`(mat2d.mul ${A} ${B})`), env)?.typeName)
		expect(infer(parse(`(* ${A} ${B})`), env)?.members?.mul).toBeDefined()
		expect(check(parse(`(* ${A} ${B})`), env)).toEqual([])
	})

	it('leave numbers and other vectors as they were', () => {
		expect(valueOf('(* 2 3)')).toBe(6)
		expect(valueOf('(* [1 2] [3 4])')).toEqual([3, 8])
		expect(infer(parse('(* [1 2] [3 4])'), env)?.typeName).toBe('[number number]')
	})

	it('work backward to the one that is asked to change', () => {
		const root = read('{m = [1 0 0 1 10 0] r = (* m [2 0 0 2 0 0])}') as LetAST
		const node = root.bindings.find(([name]) => name === 'r')![1]
		const { ast } = solve(root, env, node, [2, 0, 0, 2, 30, 0])
		expect(ast && print(ast)).toBe('{m = [1 0 0 1 10 0] r = (* m [2 0 0 2 20 0])}')
	})
})
