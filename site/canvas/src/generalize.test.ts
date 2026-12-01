import { buildPrelude, type Env, evaluate, type LetAST, print } from '@glisp/lang'
import { describe, expect, it } from 'vitest'

import { withGraphics } from './graphics'
import { parse } from './program.testing'
import { generalizedRows, partiallyAppliedAt } from './rows'
import { sceneOf } from './scene'

const env: Env = withGraphics(buildPrelude())

const sketch = `{main = [
  circle1 = (style (path.circle [(+ /circle3/path:/center:/0 /circle3/path:/radius:) -414.5] 36.3) fill: "#8600ff" width: 9)
  circle3 = (style (path.circle [375.3 -511.5] 36.3) fill: "#8600ff" width: 9)
  circle2 = (style (path.circle [247.4 -394.8] 36.3) fill: "#8600ff" width: 9)
]}`
const rows = ['binding:circle1', 'binding:circle3', 'binding:circle2']

describe('generalizedRows', () => {
	it('has circles that differ in where they are be calls to one function of that', () => {
		const { ast, name } = generalizedRows(parse(sketch) as LetAST, env, rows)!
		expect(name).toBe('myCircle')
		expect(print(ast).replace(/\s+/g, ' ')).toBe(
			'[myCircleRadius = 36.3 myCircle = (=> [center: point] (style (path.circle center myCircleRadius) fill: "#8600ff" width: 9)) circle1 = (myCircle [(+ /circle3/center:/0 myCircleRadius) -414.5]) circle3 = (myCircle [375.3 -511.5]) circle2 = (myCircle [247.4 -394.8])]'
		)
	})

	it('draws what was drawn', () => {
		const root = parse(sketch) as LetAST
		const { ast } = generalizedRows(root, env, rows)!
		expect(evaluate(ast, env).diagnostics.length).toBe(evaluate(root, env).diagnostics.length)
		expect(JSON.stringify(sceneOf(ast, env).map(({ row, path }) => [row, path]))).toBe(
			JSON.stringify(sceneOf(root, env).map(({ row, path }) => [row, path]))
		)
	})

	it('has one row alone be a call to a function of no parameters, which draws what it drew', () => {
		const root = parse(`{main = [
			rivet1 = ^{open: true} (style (path.fuse line = (path.polyline [-67 /axes1/origin:/1] [-32 ../points:/0/1] [../points:/1/0 71] [(negate ../../points:/2/0) ../points:/2/1] [../points:/3/0 ../points:/1/1] [(negate ../../points:/0/0) /axes1/origin:/1]) arc = (path.arcThrough ../line/points:/0 [/axes1/origin:/0 -38] ../line/points:/5)) {fill: "#ffdcdc" width: 7})
			axes1 = (axes @[0 0])
		]}`) as LetAST
		const { ast, name } = generalizedRows(root, env, ['binding:rivet1'])!
		expect(name).toBe('myFuse')
		const source = print(ast).replace(/\s+/g, ' ')
		expect(source).toContain('myFuse = (=> [] (style (path.fuse line = (path.polyline [-67 /axes1/origin:/1] [-32 ../points:/0/1] ')
		expect(source).toContain(' rivet1 = ^{open: true} (myFuse) axes1 = ')
		expect(evaluate(ast, env).diagnostics).toEqual([])
		expect(JSON.stringify(sceneOf(ast, env).map(({ row, path }) => [row, path]))).toBe(
			JSON.stringify(sceneOf(root, env).map(({ row, path }) => [row, path]))
		)
	})

	it('is nothing for one row that another goes into by a path, or for rows with nothing in common', () => {
		expect(generalizedRows(parse(sketch) as LetAST, env, ['binding:circle3'])).toBeNull()
		expect(generalizedRows(parse('[a = (path.circle [0 0] 1) b = (path.rect [0 0] [1 1])]') as LetAST, env, ['binding:a', 'binding:b'])).toBeNull()
	})
})

describe('partiallyAppliedAt', () => {
	const applied = (src: string, paths: readonly string[]): string | null => {
		const result = partiallyAppliedAt(parse(src) as LetAST, env, paths)
		return result === null ? null : print(result.ast)
	}

	it('is a function of the arguments chosen, named for what the call is known as', () => {
		expect(applied('[a = (+ 1 2 3)]', ['binding:a/arg0'])).toBe('[myAdd = #(+ % 2 3) a = (myAdd 1)]')
		expect(applied('[a = (+ 1 2 3)]', ['binding:a/arg2', 'binding:a/arg0'])).toBe('[myAdd = (=> [x: number y: number] (+ x 2 y)) a = (myAdd 1 3)]')
		expect(applied('[c = (path.circle [0 0] 10)]', ['binding:c/arg1'])).toBe('[myCircle = #(path.circle [0 0] %) c = (myCircle 10)]')
	})

	it('goes into a call that is itself given to another', () => {
		expect(applied('[c = (path.circle [0 0] (+ 1 2))]', ['binding:c/arg1/arg0'])).toBe('[myAdd = #(+ % 2) c = (path.circle [0 0] (myAdd 1))]')
	})

	it('is nothing for what are not arguments of one call', () => {
		expect(applied('[a = (+ 1 2 3) b = (+ 4 5)]', ['binding:a/arg0', 'binding:b/arg0'])).toBeNull()
		expect(applied('[a = (+ 1 2 3)]', ['binding:a'])).toBeNull()
	})
})
