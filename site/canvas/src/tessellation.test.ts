import { buildPrelude, check, evaluate, parse as expression } from '@glisp/lang'
import { area } from 'pave/path/metrics'
import { contains } from 'pave/path/queries'
import { describe, expect, it } from 'vitest'

import { type PathValue, withGraphics } from './graphics'
import { parse } from './program.testing'
import { addablesIn, matching } from './quickAdd'
import { rowsListedIn, sceneOf } from './scene'

const env = withGraphics(buildPrelude())
/** Each part of the one path that it comes to, as a path by itself. */
const paths = (source: string) => (evaluate(expression(source), env).value as PathValue).path.curves.map(curve => ({ curves: [curve] }))
const places = (source: string) => evaluate(expression(source), env).value as [number, number][]
const total = (source: string) => paths(source).reduce((sum, path) => sum + Math.abs(area(path)), 0)
const RECT = '(path.rect [0 0] [100 50])'
const CLOUD = `(path.scatter ${RECT} 30 relax: 5)`

describe('an outline divided between places', () => {
	it('is a part for each place, with that place in it, and all of the outline between them', () => {
		const cells = paths(`(path.voronoi ${RECT} ${CLOUD})`)
		const all = places(CLOUD)
		expect(cells).toHaveLength(30)
		cells.forEach((cell, i) => expect(contains(cell, all[i]! as never)).toBe(true))
		expect(total(`(path.voronoi ${RECT} ${CLOUD})`)).toBeCloseTo(5000, 3)
	})

	it('is nothing, of no places, and all of it, of one', () => {
		expect(paths(`(path.voronoi ${RECT} [])`)).toEqual([])
		expect(total(`(path.voronoi ${RECT} [[10 10]])`)).toBeCloseTo(5000)
	})

	it('is drawn as one path of all its cells, with the outline and the places listed under it', () => {
		const root = parse(`[v = (path.voronoi o = ${RECT} ${CLOUD})]`)
		const scene = sceneOf(root, env)
		expect(scene.map(({ row, draw }) => [row, draw])).toEqual([['binding:v', 'path']])
		expect((scene[0]!.value as { curves: unknown[] }).curves).toHaveLength(30)
		expect(rowsListedIn(root, env, 'binding:v')).toEqual(['binding:v/arg0', 'binding:v/arg1'])
		expect(check(root, env)).toEqual([])
	})
})

describe('places joined by triangles', () => {
	it('is a part for each triangle, all inside the outline', () => {
		const triangles = paths(`(path.delaunay ${RECT} ${CLOUD})`)
		expect(triangles.length).toBeGreaterThan(30)
		expect(triangles.every(({ curves }) => curves.length === 1 && curves[0]!.vertices.length === 3)).toBe(true)
		expect(total(`(path.delaunay ${RECT} ${CLOUD})`)).toBeLessThan(5000)
	})

	it('leaves out what bridges over where the outline is cut away', () => {
		const corners = '[[0 0] [100 0] [100 50] [50 50] [50 100] [0 100]]'
		expect(total(`(path.delaunay (path.polygon [0 0] [100 0] [100 50] [50 50] [50 100] [0 100]) ${corners})`)).toBeCloseTo(7500)
	})

	it('is nothing, of places in a line', () => {
		expect(paths(`(path.delaunay ${RECT} [[0 0] [10 10] [20 20]])`)).toEqual([])
	})
})

describe('dividing and joining, among what can be added', () => {
	it('are there', () => {
		const all = addablesIn(parse('{a = 1}') as never, env)
		expect(matching(all, 'voronoi').map(({ name }) => name)).toContain('path.voronoi')
		expect(matching(all, 'delaunay').map(({ name }) => name)).toContain('path.delaunay')
	})
})

describe('cells drawn with a style', () => {
	it('are drawn as it says, as any path is, with nothing wrong said of it', async () => {
		const { print } = await import('@glisp/lang')
		const { paintAt, withPaint } = await import('./scene')
		const { withPaintAdded } = await import('./toolAttributes')
		const root = parse(`[v = (path.voronoi ${RECT} ${CLOUD})]`)
		const next = withPaint(root, env, 'binding:v', { fill: '#ff0000' })
		expect(print(next)).toContain('v = (style (path.voronoi')
		expect(check(next, env)).toEqual([])
		const scene = sceneOf(next, env)
		expect(scene).toHaveLength(1)
		expect(scene[0]!.paint?.fill).toBe('#ff0000')
		expect((scene[0]!.value as { curves: unknown[] }).curves).toHaveLength(30)
		expect(paintAt(next, env, 'binding:v')?.fill).toBe('#ff0000')
		// What is added is drawn as the tools draw, as one path added is.
		const added = withPaintAdded(root as never, env, 'binding:v', { ...paintAt(next, env, 'binding:v')! })
		expect(print(added)).toContain('v = (style (path.voronoi')
	})

	it('are what is listed under it, past the style', () => {
		const root = parse(`[v = (style (path.voronoi o = ${RECT} ${CLOUD}) {fill: "#ff0000"})]`)
		expect(rowsListedIn(root, env, 'binding:v').map(row => row.replace('binding:v/', ''))).toEqual(['arg0/arg0', 'arg0/arg1'])
	})
})

describe('a gap between what is divided', () => {
	const box = (source: string) => (evaluate(expression(source), env).value as PathValue).path

	it('is between the cells, which offsetting all of them at once does not leave', () => {
		const apart = box(`(path.voronoi ${RECT} [[25 25] [75 25]] gap: 10)`)
		expect(apart.curves).toHaveLength(2)
		expect(total(`(path.voronoi ${RECT} [[25 25] [75 25]] gap: 10)`)).toBeCloseTo(2 * 40 * 40)
		expect(box(`(path.offset (path.voronoi ${RECT} [[25 25] [75 25]]) -5)`).curves).toHaveLength(1)
	})

	it('is between triangles too, and nothing is wrong said of either', () => {
		expect(total(`(path.delaunay ${RECT} ${CLOUD} gap: 2)`)).toBeLessThan(total(`(path.delaunay ${RECT} ${CLOUD})`))
		expect(check(expression(`(path.voronoi ${RECT} ${CLOUD} gap: 2)`), env)).toEqual([])
		expect(check(expression(`(path.voronoi ${RECT} ${CLOUD})`), env)).toEqual([])
	})
})
