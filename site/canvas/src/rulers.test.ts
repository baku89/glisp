import { describe, expect, it } from 'vitest'

import { RULER_THICKNESS, rulerAt, ticksOf } from './rulers'

describe('rulers', () => {
	it('number marks far enough apart to read, of 1, 2 or 5 of a power of ten', () => {
		expect(ticksOf(-10, 310, 1).map(({ label }) => label)).toEqual(['0', '100', '200', '300'])
	})

	it('go finer as it is seen closer', () => {
		expect(ticksOf(0, 10, 50).map(({ label }) => label)).toEqual(['0', '2', '4', '6', '8', '10'])
		expect(ticksOf(0, 1, 500).map(({ label }) => label)).toEqual(['0', '0.2', '0.4', '0.6', '0.8', '1'])
	})

	it('say nothing of a view that cannot be', () => {
		expect(ticksOf(0, 100, 0)).toEqual([])
	})

	it('are along the top and down the side, but for their corner', () => {
		const place = { left: 280, top: 40 }
		expect(rulerAt(500, 40 + RULER_THICKNESS / 2, place)).toBe('horizontal')
		expect(rulerAt(280 + RULER_THICKNESS / 2, 300, place)).toBe('vertical')
		expect(rulerAt(282, 42, place)).toBeNull()
		expect(rulerAt(500, 300, place)).toBeNull()
	})
})
