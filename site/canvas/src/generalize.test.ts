import { buildPrelude, type Env, evaluate, type LetAST, print } from '@glisp/lang'
import { describe, expect, it } from 'vitest'

import { withGraphics } from './graphics'
import { parse } from './program.testing'
import { generalizedRows } from './rows'
import { sceneOf } from './scene'

const env: Env = withGraphics(buildPrelude())

const sketch = `{main = [
  circle1 = (style (path.circle [(+ /main/circle3/path:/center:/0 /main/circle3/path:/radius:) -414.5] 36.3) fill: "#8600ff" width: 9)
  circle3 = (style (path.circle [375.3 -511.5] 36.3) fill: "#8600ff" width: 9)
  circle2 = (style (path.circle [247.4 -394.8] 36.3) fill: "#8600ff" width: 9)
]}`
const rows = ['binding:circle1', 'binding:circle3', 'binding:circle2']

describe('generalizedRows', () => {
	it('has circles that differ in where they are be calls to one function of that', () => {
		const { ast, name } = generalizedRows(parse(sketch) as LetAST, env, rows)!
		expect(name).toBe('myCircle')
		expect(print(ast).replace(/\s+/g, ' ')).toBe(
			'{myCircleRadius = 36.3 myCircle = (=> [center: point] (style (path.circle center myCircleRadius) fill: "#8600ff" width: 9)) main = [circle1 = (myCircle [(+ /main/circle3/center:/0 myCircleRadius) -414.5]) circle3 = (myCircle [375.3 -511.5]) circle2 = (myCircle [247.4 -394.8])]}'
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
			rivet1 = ^{open: true} (style (path.fuse line = (path.polyline [-67 ../../../../axes1/origin:/1] [-32 ../points:/0/1] [../points:/1/0 71] [(negate ../../points:/2/0) ../points:/2/1] [../points:/3/0 ../points:/1/1] [(negate ../../points:/0/0) /main/axes1/origin:/1]) arc = (path.arcThrough ../line/points:/0 [/main/axes1/origin:/0 -38] ../line/points:/5)) {fill: "#ffdcdc" width: 7})
			axes1 = (axes @[0 0])
		]}`) as LetAST
		const { ast, name } = generalizedRows(root, env, ['binding:rivet1'])!
		expect(name).toBe('myFuse')
		const source = print(ast).replace(/\s+/g, ' ')
		expect(source).toContain('myFuse = (=> [] (style (path.fuse line = (path.polyline [-67 /main/axes1/origin:/1] [-32 ../points:/0/1] ')
		expect(source).toContain('main = [rivet1 = ^{open: true} (myFuse) axes1 = ')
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
