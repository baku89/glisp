import { describe, expect, it } from 'vitest'

import { pinchFactor } from './pinch'

describe('a pinch, as a wheel says it', () => {
	it('zooms in for fingers going apart, and out by as much for them coming together', () => {
		expect(pinchFactor(0)).toBe(1)
		expect(pinchFactor(-10)).toBeGreaterThan(1)
		expect(pinchFactor(-10) * pinchFactor(10)).toBeCloseTo(1)
	})

	it('zooms by as much as it does over the canvas itself', () => {
		expect(pinchFactor(-10)).toBeCloseTo(1.003 ** 20)
	})

	it('comes to the same in one go as in several', () => {
		expect(pinchFactor(-4) * pinchFactor(-6)).toBeCloseTo(pinchFactor(-10))
	})
})
