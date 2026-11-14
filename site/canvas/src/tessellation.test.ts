import { buildPrelude, check, evaluate, parse as expression } from '@glisp/lang'
import { area } from 'pave/path/metrics'
import { contains } from 'pave/path/queries'
import { describe, expect, it } from 'vitest'

import { type PathValue, withGraphics } from './graphics'
import { parse } from './program.testing'
import { addablesIn, matching } from './quickAdd'
import { rowsListedIn, sceneOf } from './scene'

const env = withGraphics(buildPrelude())
const paths = (source: string) => (evaluate(expression(source), env).value as PathValue[]).map(({ path }) => path)
const places = (source: string) => evaluate(expression(source), env).value as [number, number][]
const total = (source: string) => paths(source).reduce((sum, path) => sum + Math.abs(area(path)), 0)
const RECT = '(path.rect [0 0] [100 50])'
const CLOUD = `(path.scatter ${RECT} 30 relax: 5)`

describe('an outline divided between places', () => {
	it('is a path for each place, with that place in it, and all of the outline between them', () => {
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

	it('is drawn as paths, all of one row, with the outline and the places listed under it', () => {
		const root = parse(`{main = [v = (path.voronoi o = ${RECT} ${CLOUD})]}`)
		expect(sceneOf(root, env).map(({ row, draw }) => [row, draw])).toEqual(Array.from({ length: 30 }, () => ['binding:v', 'path']))
		expect(rowsListedIn(root, env, 'binding:v')).toEqual(['binding:v/arg0', 'binding:v/arg1'])
		expect(check(root, env)).toEqual([])
	})
})

describe('places joined by triangles', () => {
	it('is a path for each triangle, all inside the outline', () => {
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
