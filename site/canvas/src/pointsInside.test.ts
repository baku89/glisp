import { buildPrelude, type Env, print } from '@glisp/lang'
import { describe, expect, it } from 'vitest'

import { withGraphics } from './graphics'
import { parse } from './program.testing'
import { changed, gripAt, placePartOf, pointsWithin, rowsOfPointsIn, sceneOf } from './scene'
import type { Handle } from './graphics'

const partOf = (handle: Handle): string | undefined => handle.vertex ?? placePartOf(handle)

const env: Env = withGraphics(buildPrelude())

const FUSE = `(path.fuse line = (path.polyline [-50 /main/axes1/origin:/1] [0 40] [(negate ../../points:/0/0) ../points:/0/1]) arc = (path.arcThrough ../line/points:/2 [0 -30] ../line/points:/0))`
const root = parse(`{main = [
	moved = (style (path.transform fuse1 = ${FUSE} (mat2d.translate [100 0])) {stroke: "#000000" width: 9})
	g = [inner = (path.polyline [300 0] [310 10])]
	plain = (path.polyline [500 0] [510 10])
	axes1 = (axes @[0 0])
]}`)

describe('the rows whose points are those of what is drawn', () => {
	it('is the row itself, if it has points', () => {
		expect(rowsOfPointsIn(root, env, 'binding:plain')).toEqual(['binding:plain'])
	})

	it('is what it is made from, however far in, past a style, a move and a fuse', () => {
		const rows = rowsOfPointsIn(root, env, 'binding:moved')
		expect(rows).toHaveLength(2)
		expect(rows.every(row => row.startsWith('binding:moved/'))).toBe(true)
		expect(rows.map(row => gripAt(root, env, row)!.handles.filter(handle => handle.at !== undefined && partOf(handle) !== undefined).length)).toEqual([3, 3])
	})

	it('is what a group holds, as the scene has each of those as a row', () => {
		const inGroup = sceneOf(root, env).map(({ row }) => row).find(row => row.startsWith('binding:g/'))!
		expect(rowsOfPointsIn(root, env, inGroup)).toEqual([inGroup])
	})

	it('has its points found where they are drawn, and moved from there', () => {
		const rows = rowsOfPointsIn(root, env, 'binding:moved')
		// The apex of the polyline is at [0 40], drawn 100 to the right.
		const found = pointsWithin(root, env, rows, [95, 35], [105, 45])
		expect(found).toHaveLength(1)
		expect(found[0]!.points).toHaveLength(1)
		const { row } = found[0]!
		const handle = gripAt(root, env, row)!.handles.find(handle => partOf(handle) === found[0]!.points[0])!
		const next = changed(root, env, row, handle.to([0, 60], handle.at!)).ast!
		expect(print(next)).toContain('[0 60]')
	})
})
