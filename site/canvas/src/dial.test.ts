import { Subject } from 'rxjs'
import type { MultiSelectRange } from 'tweeq/stores/multiSelect'
import { describe, expect, it, vi } from 'vitest'

import { type DialTarget, feelFor, feelForBoolean, feelForOptions, turning } from './dial'

const range = (r: Partial<MultiSelectRange>): MultiSelectRange => ({
	min: Number.MIN_SAFE_INTEGER,
	max: Number.MAX_SAFE_INTEGER,
	clampMin: true,
	clampMax: true,
	precision: 4,
	angle: false,
	...r,
})

describe('how a number feels on the knob', () => {
	it('stops at both ends of a range it is kept within, a third of a turn apart, and clicks at its steps', () => {
		const feel = feelFor(range({ min: 0, max: 10, step: 1 }))
		expect(feel.profile.bounded).toBe(true)
		expect(feel.profile.maxAngle - feel.profile.minAngle).toBeCloseTo((2 * Math.PI) / 3, 6)
		expect(feel.toValue({ angle: 0, index: 3 })).toBe(3)
		expect(feel.fromValue(10)).toBeCloseTo(feel.profile.maxAngle, 6)
	})

	it('holds at its clicks lightly, whatever it is', () => {
		for (const r of [range({ min: 0, max: 10, step: 1 }), range({ step: 0.1 }), range({ min: 1, step: 1 }), range({ min: 0, max: 360, angle: true, step: 15 })]) {
			const { profile } = feelFor(r)
			expect(profile.strength).toBeGreaterThan(0)
			expect(profile.strength).toBeLessThanOrEqual(0.2)
			expect(profile.clickAmp).toBeLessThanOrEqual(0.1)
		}
	})

	it('is smooth where the steps would be too fine to tell apart', () => {
		const feel = feelFor(range({ min: 0, max: 1000, step: 1 }))
		expect(feel.profile.bounded).toBe(true)
		expect(feel.profile.strength).toBe(0)
	})

	it('goes round an angle kept within one turn, as a hue, and what it comes to stays within it', () => {
		const feel = feelFor(range({ min: 0, max: 360, precision: 0, angle: true }))
		expect(feel.profile.bounded).toBe(false)
		const at = (degrees: number) => feel.toValue({ angle: (degrees * Math.PI) / 180, index: 0 })
		expect(at(90)).toBe(90)
		expect(at(370)).toBe(10)
		expect(at(-30)).toBe(330)
		expect(at(720)).toBe(0)
	})

	it('is smooth where a third of a turn would have the clicks too close together', () => {
		const feel = feelFor(range({ min: 0, max: 100, step: 1 }))
		expect(feel.profile.strength).toBe(0)
		expect(feelFor(range({ min: 1, max: 10, step: 1 })).profile.strength).toBeGreaterThan(0)
	})

	it('turns an angle a degree for a degree, without end', () => {
		const feel = feelFor(range({ angle: true }))
		expect(feel.profile.bounded).toBe(false)
		expect(feel.fromValue(90)).toBeCloseTo(Math.PI / 2, 6)
		expect(feel.toValue({ angle: Math.PI, index: 0 })).toBe(180)
	})

	it('goes on without end otherwise, a click a step, and the value comes out clean', () => {
		const feel = feelFor(range({ step: 0.1 }))
		expect(feel.profile.bounded).toBe(false)
		expect(feel.profile.period).toBeCloseTo((2 * Math.PI) / 24, 6)
		expect(feel.toValue({ angle: 0, index: 3 })).toBe(0.3)
		expect(feel.toValue({ angle: 0, index: -12 })).toBe(-1.2)
	})

	it('stops at the one end a number is kept to, as the fewest columns of a grid, clicking at whole steps', () => {
		const feel = feelFor(range({ min: 1, step: 1 }))
		expect(feel.profile.bounded).toBe(true)
		expect(feel.profile.minAngle).toBeCloseTo(feel.fromValue(1), 6)
		expect(feel.profile.maxAngle).toBeGreaterThan(feel.fromValue(1000))
		// A whole step is a detent, so the wall is where one of them is.
		expect(feel.profile.minAngle / feel.profile.period).toBeCloseTo(1, 6)
		expect(feel.toValue({ angle: 0, index: 5 })).toBe(5)
		expect(feel.toValue({ angle: 0, index: 0 })).toBe(1)
	})

	it('stops only at the top of a number kept below it', () => {
		const feel = feelFor(range({ max: 0, step: 1 }))
		expect(feel.profile.bounded).toBe(true)
		expect(feel.profile.maxAngle).toBeCloseTo(0, 6)
		expect(feel.profile.minAngle).toBeLessThan(feel.fromValue(-1000))
	})

	it('turns a number with no step smoothly, a unit for a degree, without rounding it to a whole one', () => {
		const feel = feelFor(range({}))
		expect(feel.profile.bounded).toBe(false)
		expect(feel.profile.strength).toBe(0)
		expect(feel.fromValue(-1498.25)).toBeCloseTo((-1498.25 * Math.PI) / 180, 6)
		expect(feel.toValue({ angle: (12.5 * Math.PI) / 180, index: 0 })).toBe(12.5)
	})

	it('goes past a range that is only shown, as far apart as if it stopped there', () => {
		const feel = feelFor(range({ min: 0, max: 100, clampMax: false }))
		expect(feel.fromValue(100)).toBeCloseTo((2 * Math.PI) / 3, 6)
		// It stops at 0, which it is kept to, and not at 100.
		expect(feel.profile.minAngle).toBeCloseTo(0, 6)
		expect(feel.profile.maxAngle).toBeGreaterThan(feel.fromValue(1000))
		const free = feelFor(range({ min: 0, max: 100, clampMin: false, clampMax: false }))
		expect(free.profile.bounded).toBe(false)
	})
})

describe('how one of several feels on the knob', () => {
	it('clicks at each option, lightly, between walls, and comes to the option it is turned to', () => {
		const feel = feelForOptions(['sine', 'square', 'saw'])
		expect(feel.profile.bounded).toBe(true)
		expect(feel.profile.strength).toBeLessThanOrEqual(0.2)
		expect(feel.toValue({ angle: 0, index: 1 })).toBe('square')
		expect(feel.toValue({ angle: 0, index: 9 })).toBe('saw')
		expect(feel.fromValue('saw')).toBeCloseTo(feel.profile.maxAngle, 6)
	})

	it('has many options within a third of a turn, as far as they can be told apart', () => {
		const few = feelForOptions(['a', 'b'])
		expect(few.profile.maxAngle).toBeCloseTo(0.5, 6)
		const many = feelForOptions(Array.from({ length: 11 }, (_, i) => i))
		expect(many.profile.maxAngle).toBeCloseTo((2 * Math.PI) / 3, 6)
		const most = feelForOptions(Array.from({ length: 100 }, (_, i) => i))
		expect(most.profile.period).toBeCloseTo(0.1, 6)
	})
})

describe('how on or off feels on the knob', () => {
	it('falls into off or on, lightly, between walls', () => {
		const feel = feelForBoolean()
		expect(feel.profile.bounded).toBe(true)
		expect(feel.profile.strength).toBeLessThanOrEqual(0.2)
		expect(feel.toValue({ angle: 0, index: 0 })).toBe(false)
		expect(feel.toValue({ angle: 0, index: 1 })).toBe(true)
		expect(feel.fromValue(true)).toBeCloseTo(feel.profile.maxAngle, 6)
	})
})

/** A knob that says what the test tells it, and keeps what it was given to feel. */
class FakeDial {
	listeners = new Set<(s: any) => void>()
	sent: any[] = []
	wireProfile: any = null
	on(_event: 'state', fn: (s: any) => void) {
		this.listeners.add(fn)
		return () => this.listeners.delete(fn)
	}
	async setProfile(p: any) {
		this.sent.push(p)
	}
	turnTo(index: number) {
		const profileId = this.sent.at(-1).profileId
		for (const fn of this.listeners) fn({ angle: 0, rawAngle: 0, velocity: 0, press: 0, index, flags: 0, pressCount: 0, profileId })
	}
}

const target = (value: number, log: string[]): DialTarget<number> => ({
	feel: feelFor(range({ min: 0, max: 10, step: 1 })),
	value,
	write: v => log.push(`write ${v}`),
	confirm: () => log.push('confirm'),
})

describe('the knob turning the number selected', () => {
	it('writes nothing for being given a number, and what it is turned to once it is', () => {
		vi.useFakeTimers()
		const dial = new FakeDial()
		const targets = new Subject<DialTarget | null>()
		const log: string[] = []
		const sub = turning(dial, targets, 500).subscribe()
		targets.next(target(4, log))
		expect(dial.sent).toHaveLength(1)
		dial.turnTo(4)
		expect(log).toEqual([])
		dial.turnTo(5)
		dial.turnTo(6)
		expect(log).toEqual(['write 5', 'write 6'])
		vi.advanceTimersByTime(500)
		expect(log).toEqual(['write 5', 'write 6', 'confirm'])
		sub.unsubscribe()
		vi.useRealTimers()
	})

	it('has what was turned be one change as soon as another number is selected', () => {
		vi.useFakeTimers()
		const dial = new FakeDial()
		const targets = new Subject<DialTarget | null>()
		const a: string[] = []
		const b: string[] = []
		const sub = turning(dial, targets, 500).subscribe()
		targets.next(target(1, a))
		dial.turnTo(1)
		dial.turnTo(2)
		targets.next(target(7, b))
		expect(a).toEqual(['write 2', 'confirm'])
		expect(dial.sent.at(-1).initialAngle).toBeGreaterThan(0)
		dial.turnTo(7)
		dial.turnTo(8)
		targets.next(null)
		expect(b).toEqual(['write 8', 'confirm'])
		sub.unsubscribe()
		vi.useRealTimers()
	})
})
