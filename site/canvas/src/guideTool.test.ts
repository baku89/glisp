import { buildPrelude, type LetAST, print } from '@glisp/lang'
import { describe, expect, it } from 'vitest'

import { withGraphics } from './graphics'
import { guideDimensions, guideDrawn, guideOf } from './guideTool'
import { bound, parse } from './program.testing'
import { changed, dimensionChanges, sceneOf } from './scene'

const env = withGraphics(buildPrelude())
const at = (x: number, y: number) => ({ at: [x, y] as [number, number], snap: null })
const last = (ast: LetAST) => print(bound(ast).at(-1)![1])

describe('the guide tool', () => {
	const empty = parse('{main = []}') as LetAST

	it('puts down a point for a click', () => {
		const { ast, row, kind } = guideDrawn(empty, env, at(10, 20), null)
		expect(kind).toBe('point')
		expect(row).toBe('binding:point1')
		expect(last(ast)).toBe('^point [10 20]')
		expect(sceneOf(ast, env).find(shape => shape.row === row)?.draw).toBe('point')
	})

	it('draws a line through where a drag began and ended', () => {
		const { ast, kind } = guideDrawn(empty, env, at(0, 0), at(30, 40))
		expect(kind).toBe('line')
		expect(last(ast)).toBe('(line.fromPoints [0 0] [30 40])')
	})

	it('is the horizontal or the vertical line, for a drag that is near enough level or upright', () => {
		expect(last(guideDrawn(empty, env, at(5, 5), at(100, 8)).ast)).toBe('(line.horizontal [5 5])')
		expect(last(guideDrawn(empty, env, at(5, 5), at(-100, 2)).ast)).toBe('(line.horizontal [5 5])')
		expect(last(guideDrawn(empty, env, at(5, 5), at(7, -90)).ast)).toBe('(line.vertical [5 5])')
	})

	it('goes by 45 degrees with SHIFT', () => {
		expect(guideOf(at(0, 0), at(100, 30), true).kind).toBe('horizontal')
		const { kind, to } = guideOf(at(0, 0), at(100, 80), true)
		expect(kind).toBe('line')
		expect(to![0]).toBeCloseTo(to![1])
	})

	it('refers to what its ends snapped to', () => {
		const root = parse('{main = [o = (path.circle [50 50] 10) r = (path.rect [100 0] [20 20])]}') as LetAST
		const center = { at: [50, 50] as [number, number], target: 'binding:o/arg0', label: 'o center' }
		const corner = { at: [100, 0] as [number, number], target: 'binding:r/arg0', label: 'r origin' }
		const line = guideDrawn(root, env, { at: center.at, snap: center }, { at: corner.at, snap: corner })
		expect(last(line.ast)).toMatch(/^\(line\.fromPoints \S*o\S* \S*r\S*\)$/)
		const level = guideDrawn(root, env, { at: center.at, snap: center }, at(200, 51))
		expect(last(level.ast)).toMatch(/^\(line\.horizontal \S*o\S*\)$/)
		const point = guideDrawn(root, env, { at: center.at, snap: center }, null)
		expect(last(point.ast)).toMatch(/^\^point \S*o\S*$/)
	})

	it('writes only numbers, if asked to', () => {
		const root = parse('{main = [o = (path.circle [50 50] 10)]}') as LetAST
		const center = { at: [50, 50] as [number, number], target: 'binding:o/arg0', label: 'o center' }
		expect(last(guideDrawn(root, env, { at: center.at, snap: center }, null, { valueOnly: true }).ast)).toBe('^point [50 50]')
	})
})

describe('a guide dragged out of a ruler', () => {
	it('is level out of the top one and upright out of the side one, wherever it goes', () => {
		const empty = parse('{main = []}') as LetAST
		expect(last(guideDrawn(empty, env, at(5, 5), null, { axis: 'horizontal' }).ast)).toBe('(line.horizontal [5 5])')
		expect(last(guideDrawn(empty, env, at(5, 5), at(100, 100), { axis: 'vertical' }).ast)).toBe('(line.vertical [5 5])')
	})
})

describe('the numbers of a guide just put down', () => {
	const empty = parse('{main = []}') as LetAST
	const said = (from: ReturnType<typeof at>, to: ReturnType<typeof at> | null, how = {}) => {
		const { ast, row, kind } = guideDrawn(empty, env, from, to, how)
		const { dimensions, first } = guideDimensions(ast, env, row, kind)
		return { ast, row, dimensions, first, labels: dimensions.map(({ label, value }) => `${label} ${value}`) }
	}

	it('are where a point is', () => {
		expect(said(at(10, 20), null).labels).toEqual(['X 10', 'Y 20'])
	})

	it('are how far down a level line is, and how far across an upright one', () => {
		expect(said(at(10, 20), at(90, 21)).labels).toEqual(['Y 20'])
		expect(said(at(10, 20), at(11, 90)).labels).toEqual(['X 10'])
		expect(said(at(10, 20), null, { axis: 'horizontal' }).labels).toEqual(['Y 20'])
		expect(said(at(10, 20), null, { axis: 'vertical' }).labels).toEqual(['X 10'])
	})

	it('are both places of a line through two, at the one it was dragged to', () => {
		const { labels, first } = said(at(0, 0), at(30, 40))
		expect(labels).toEqual(['X 0', 'Y 0', 'X 30', 'Y 40'])
		expect(first).toBe(2)
	})

	it('are none for what refers to what it snapped to', () => {
		const root = parse('{main = [o = (path.circle [50 50] 10)]}') as LetAST
		const center = { at: [50, 50] as [number, number], target: 'binding:o/arg0', label: 'o center' }
		const { ast, row, kind } = guideDrawn(root, env, { at: center.at, snap: center }, at(90, 51))
		expect(guideDimensions(ast, env, row, kind).dimensions).toEqual([])
	})

	it('are typed in, each putting the guide where it says', () => {
		const level = said(at(10, 20), at(90, 21))
		const lower = changed(level.ast, env, level.row, dimensionChanges(level.ast, env, level.row, level.dimensions[0]!, 75)).ast as LetAST
		expect(last(lower)).toBe('(line.horizontal [10 75])')
		const point = said(at(10, 20), null)
		const across = changed(point.ast, env, point.row, dimensionChanges(point.ast, env, point.row, point.dimensions[0]!, 33)).ast as LetAST
		expect(last(across)).toBe('^point [33 20]')
	})
})
