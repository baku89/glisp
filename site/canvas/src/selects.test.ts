import { describe, expect, it } from 'vitest'

import { rowsWithin, selectKindOf, selects, SHAPE_ATTRIBUTES } from './scene'
import { ATTRIBUTES_OF_TOOL } from './toolAttributes'

describe('what selecting takes hold of', () => {
	it('is everything, as the tools are at first, or with nothing said', () => {
		for (const draw of ['path', 'frame', 'artboard', 'point', 'matrix', 'line', 'ray']) {
			expect(selects(SHAPE_ATTRIBUTES, draw)).toBe(true)
			expect(selects(undefined, draw)).toBe(true)
		}
	})

	it('is of three kinds, by how a thing is drawn: a shape, a guide, or an artboard', () => {
		expect(selectKindOf('path')).toBe('selectShapes')
		expect(selectKindOf('frame')).toBe('selectShapes')
		expect(selectKindOf('artboard')).toBe('selectArtboards')
		for (const draw of ['point', 'matrix', 'line', 'ray']) expect(selectKindOf(draw)).toBe('selectGuides')
	})

	it('leaves a kind that is set to be left, and still takes the others', () => {
		const noGuides = { ...SHAPE_ATTRIBUTES, selectGuides: false }
		expect(selects(noGuides, 'point')).toBe(false)
		expect(selects(noGuides, 'line')).toBe(false)
		expect(selects(noGuides, 'path')).toBe(true)
		expect(selects(noGuides, 'artboard')).toBe(true)
		expect(selects({ ...SHAPE_ATTRIBUTES, selectShapes: false }, 'path')).toBe(false)
		expect(selects({ ...SHAPE_ATTRIBUTES, selectArtboards: false }, 'artboard')).toBe(false)
	})

	it('has a box take only what is left in what it is given', () => {
		const scene = [
			{ row: 'binding:p', draw: 'point', value: [5, 5] },
			{ row: 'binding:q', draw: 'point', value: [50, 50] },
		] as never[]
		const noGuides = { ...SHAPE_ATTRIBUTES, selectGuides: false }
		const taken = (attributes: typeof SHAPE_ATTRIBUTES) =>
			rowsWithin((scene as { draw: string }[]).filter(({ draw }) => selects(attributes, draw)) as never[], [0, 0], [10, 10])
		expect(taken(SHAPE_ATTRIBUTES)).toEqual(['binding:p'])
		expect(taken(noGuides)).toEqual([])
	})

	it('is set from the options of the tools that select, a box to tick for each kind', () => {
		for (const tool of ['select', 'points']) {
			expect(ATTRIBUTES_OF_TOOL[tool]!.map(({ name }) => name)).toEqual(['selectShapes', 'selectGuides', 'selectCards', 'selectArtboards'])
			for (const { name } of ATTRIBUTES_OF_TOOL[tool]!) expect(typeof SHAPE_ATTRIBUTES[name]).toBe('boolean')
		}
	})
})
