import { buildPrelude, evaluate, parse as expression } from '@glisp/lang'
import { describe, expect, it } from 'vitest'

import { withGraphics } from './graphics'
import { parse } from './program.testing'
import { sceneOf } from './scene'

const env = withGraphics(buildPrelude())
const places = (source: string) => evaluate(expression(source), env).value as [number, number][]
const CIRCLE = '(path.circle [100 50] 30)'

describe('places scattered in a path', () => {
	it('are as many as asked for, all inside it', () => {
		const all = places(`(path.scatter ${CIRCLE} 50)`)
		expect(all).toHaveLength(50)
		expect(all.every(([x, y]) => Math.hypot(x - 100, y - 50) <= 30)).toBe(true)
	})

	it('are the same for the same seed, and others for another', () => {
		expect(places(`(path.scatter ${CIRCLE} 10 seed: 3)`)).toEqual(places(`(path.scatter ${CIRCLE} 10 seed: 3)`))
		expect(places(`(path.scatter ${CIRCLE} 10 seed: 3)`)).not.toEqual(places(`(path.scatter ${CIRCLE} 10 seed: 4)`))
	})

	it('keep the ones there were when more are asked for', () => {
		expect(places(`(path.scatter ${CIRCLE} 30)`).slice(0, 10)).toEqual(places(`(path.scatter ${CIRCLE} 10)`))
	})

	it('are further from each other once pushed apart, and still inside', () => {
		const nearest = (all: [number, number][]) =>
			Math.min(...all.flatMap(([x, y], i) => all.slice(i + 1).map(([u, v]) => Math.hypot(x - u, y - v))))
		const relaxed = places(`(path.scatter ${CIRCLE} 100 relax: 20)`)
		expect(relaxed).toHaveLength(100)
		expect(relaxed.every(([x, y]) => Math.hypot(x - 100, y - 50) <= 30)).toBe(true)
		expect(nearest(relaxed)).toBeGreaterThan(nearest(places(`(path.scatter ${CIRCLE} 100)`)) * 3)
	})

	it('are none in a path with nothing inside it, rather than going on looking', () => {
		expect(places('(path.scatter (path.line [0 0] [10 0]) 10)')).toEqual([])
	})

	it('are drawn as points, all of one row, and are what a spray takes', () => {
		const scene = sceneOf(parse(`[a = (path.scatter ${CIRCLE} 5)]`), env)
		expect(scene.map(({ row, draw }) => [row, draw])).toEqual(Array.from({ length: 5 }, () => ['binding:a', 'point']))
		expect(sceneOf(parse(`[a = (spray (path.scatter ${CIRCLE} 5) 1)]`), env)).toHaveLength(5)
	})
})

describe('scattering, among what can be added', () => {
	it('is there, as what gives several places is drawn as much as what gives one', async () => {
		const { addablesIn, matching } = await import('./quickAdd')
		const all = addablesIn(parse('{a = 1}') as never, env)
		expect(matching(all, 'scatter').map(({ name }) => name)).toContain('path.scatter')
	})
})

describe('scattering in what is drawn with a style', () => {
	it('is added beside it when that is asked for, made of the path that is drawn, which stays as it is', async () => {
		const { print } = await import('@glisp/lang')
		const { withAdded } = await import('./quickAdd')
		const { paintedRow } = await import('./scene')
		const root = parse('[a = (style (path.circle [0 0] 10) {stroke: "#ff0000" width: 2})]')
		const added = withAdded(root as never, env, 'path.scatter', [0, 0], [paintedRow(root, env, 'binding:a')])!
		expect(print(added.ast)).toBe('[scatter1 = (path.scatter /a/path: 20) a = (style (path.circle [0 0] 10) {stroke: "#ff0000" width: 2})]')
		expect(sceneOf(added.ast, env).map(({ draw }) => draw).sort()).toEqual([...Array.from({ length: 20 }, () => 'point'), 'path'].sort())
	})

	it('goes around it as anything does, which is let out of its style, as places are nothing a style takes', async () => {
		const { print } = await import('@glisp/lang')
		const { filtersFor, wrappedAt } = await import('@glisp/tweeq/filters')
		const { paintedRow, valueOfRow, withoutUnfitStyle } = await import('./scene')
		const root = parse('[a = (style (path.circle [0 0] 10) {stroke: "#ff0000" width: 2})]')
		const wrap = (name: string) => {
			const filter = filtersFor([valueOfRow(root, env, 'binding:a')], env).find(other => other.name === name)!
			const around = wrappedAt(root, env, paintedRow(root, env, 'binding:a'), filter, 'a')!
			return withoutUnfitStyle(root, around, env, 'binding:a')
		}
		expect(print(wrap('path.scatter'))).toBe('[a = (path.scatter a = (path.circle [0 0] 10) 20)]')
		expect(sceneOf(wrap('path.scatter'), env).map(({ draw }) => draw)).toEqual(Array.from({ length: 20 }, () => 'point'))
		// What gives a path goes on being drawn as it was.
		expect(print(wrap('path.offset'))).toContain('(style (path.offset a = (path.circle [0 0] 10)')
	})
})

describe('a point cloud', () => {
	it('is what scattering gives, with an icon of its own', async () => {
		const { infer } = await import('@glisp/lang')
		const { POINT_CLOUD_ICON } = await import('./graphics')
		const { iconOfFunction } = await import('./functionIcons')
		const type = infer(expression(`(path.scatter ${CIRCLE} 5)`), env)!
		expect(evaluate(type.meta!.get('icon')!, env).value).toBe(POINT_CLOUD_ICON)
		expect(evaluate(type.meta!.get('summary')!, env).value).toBe('Point Cloud')
		expect(iconOfFunction('path.scatter')).toBe(POINT_CLOUD_ICON)
	})

	it('is a type a program can say, of any places in a row', () => {
		const type = evaluate(expression('PointCloud'), env).value as { fits(value: unknown): boolean }
		expect(type.fits([[0, 0], [1, 2]])).toBe(true)
		expect(type.fits([1, 2])).toBe(false)
		const scene = sceneOf(parse('[f = (=> [n: number]: PointCloud [[0 0] [n 10]]) a = (f 3)]'), env)
		expect(scene.map(({ draw }) => draw)).toEqual(['point', 'point'])
	})
})

describe('a place of a point cloud, to snap to', () => {
	const SOURCE = `[point1 = ^point [500 500] cloud = (path.scatter ${CIRCLE} 5)]`

	it('is each of them, where it is drawn, said by which of them it is', async () => {
		const { print } = await import('@glisp/lang')
		const { gripAt, pulledOnto, snapPointsOf, valueOfRow } = await import('./scene')
		const root = parse(SOURCE)
		const all = places(`(path.scatter ${CIRCLE} 5)`)
		const snaps = snapPointsOf(root, env, sceneOf(root, env)).filter(({ label }) => label === 'point')
		expect(snaps.map(({ at }) => at)).toEqual(all)
		// A point let go on the third of them goes on being where that is.
		const handle = gripAt(root, env, 'binding:point1')!.handles.find(({ place }) => place === 'self')!
		const next = pulledOnto(root, root, env, 'binding:point1', handle, snaps[2]!)!
		expect(print(next)).toMatch(/point1 = .*\(\S*cloud 2\)/)
		expect(valueOfRow(next, env, 'binding:point1')).toEqual(all[2])
		const more = parse(print(next).replace('seed: 0', '').replace(`${CIRCLE} 5`, `${CIRCLE} 5 seed: 9`))
		expect(valueOfRow(more, env, 'binding:point1')).toEqual(places(`(path.scatter ${CIRCLE} 5 seed: 9)`)[2])
	})

	it('is not there for a point by itself more than once', async () => {
		const { snapPointsOf } = await import('./scene')
		const root = parse('[point1 = ^point [500 500]]')
		expect(snapPointsOf(root, env, sceneOf(root, env)).filter(({ at }) => at[0] === 500)).toHaveLength(1)
	})
})

describe('a convex hull, of whatever has places', () => {
	const box = (source: string) => {
		const { path } = evaluate(expression(source), env).value as { path: Parameters<typeof import('pave/path/metrics').bounds>[0] }
		return path
	}
	const boxOf = async (source: string) => (await import('pave/path/metrics')).bounds(box(source))
	const R = '(path.rect [0 0] [10 10])'

	it('goes around a path, or several, as it did', async () => {
		expect(await boxOf(`(path.convexHull ${R})`)).toEqual([[0, 0], [10, 10]])
		expect(await boxOf(`(path.convexHull ${R} (path.rect [100 50] [10 10]))`)).toEqual([[0, 0], [110, 60]])
		expect(await boxOf(`(path.convexHull [${R} (path.rect [100 50] [10 10])])`)).toEqual([[0, 0], [110, 60]])
	})

	it('goes around places, each by itself or as a point cloud, and with paths', async () => {
		expect(await boxOf('(path.convexHull [0 0] [10 0] [5 20])')).toEqual([[0, 0], [10, 20]])
		expect(await boxOf('(path.convexHull [[0 0] [10 0] [5 20] [5 5]])')).toEqual([[0, 0], [10, 20]])
		expect(await boxOf(`(path.convexHull ${R} [50 5])`)).toEqual([[0, 0], [50, 10]])
		// What is inside the others is no corner of it.
		const { path } = evaluate(expression('(path.convexHull [[0 0] [10 0] [5 20] [5 5]])'), env).value as { path: { curves: { vertices: unknown[] }[] } }
		expect(path.curves).toHaveLength(1)
		expect(path.curves[0]!.vertices).toHaveLength(3)
	})

	it('goes around places scattered, with nothing wrong said of it', async () => {
		const { check } = await import('@glisp/lang')
		const source = `(path.convexHull (path.scatter ${CIRCLE} 200))`
		const [[left, top], [right, bottom]] = await boxOf(source)
		expect(left).toBeGreaterThanOrEqual(70)
		expect(right).toBeLessThanOrEqual(130)
		expect(top).toBeGreaterThanOrEqual(20)
		expect(bottom).toBeLessThanOrEqual(80)
		expect(right - left).toBeGreaterThan(50)
		for (const said of [source, '(path.convexHull [0 0] [10 0] [5 20])', `(path.convexHull ${R} [50 5])`, `(path.convexHull [${R} ${R}])`])
			expect(check(expression(said), env)).toEqual([])
	})
})

describe('what a hull goes around, pointed at', () => {
	it('is a point cloud, referred to where nothing was yet', async () => {
		const { check, print } = await import('@glisp/lang')
		const { referredOnto, valueOfRow } = await import('./scene')
		const root = parse(`[h = (path.convexHull ()) s = (path.scatter ${CIRCLE} 50)]`)
		const next = referredOnto(root, env, 'binding:h/arg0', { at: [0, 0], label: '', target: 'binding:s' })!
		expect(print(next)).toMatch(/h = \(path\.convexHull \S*s\)/)
		expect(check(next, env).filter(({ level }) => level === 'error')).toEqual([])
		const { path } = valueOfRow(next, env, 'binding:h') as { path: { curves: { vertices: unknown[] }[] } }
		expect(path.curves[0]!.vertices.length).toBeGreaterThan(2)
	})
})

describe('a hull added with something selected', () => {
	const root = parse(`[s = (path.scatter ${CIRCLE} 50) c = ${CIRCLE} d = (path.rect [0 0] [10 10])]`) as never

	it('goes around what is selected, which stays as it is', async () => {
		const { print } = await import('@glisp/lang')
		const { withAdded } = await import('./quickAdd')
		const hull = (selected: string[]) => print(withAdded(root, env, 'path.convexHull', [5, 5], selected)!.ast)
		expect(hull(['binding:c'])).toMatch(/convexHull1 = \(path\.convexHull \S*c\) s = .* c = \(path\.circle/)
		expect(hull(['binding:s'])).toMatch(/convexHull1 = \(path\.convexHull \S*s\) s = \(path\.scatter/)
		expect(hull(['binding:c', 'binding:d', 'binding:s'])).toMatch(/\(path\.convexHull \S*c \S*d \S*s\)/)
		expect(hull([])).toContain('convexHull1 = (path.convexHull)')
	})
})

describe('what is listed under places scattered', () => {
	it('is the path they are in, and not how many there are', async () => {
		const { rowsListedIn } = await import('./scene')
		const root = parse(`[s = (path.scatter c = ${CIRCLE} 20) h = (path.convexHull s)]`)
		expect(rowsListedIn(root, env, 'binding:s')).toEqual(['binding:s/arg0'])
	})
})
