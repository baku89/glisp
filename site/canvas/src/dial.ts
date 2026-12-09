/**
 * The Detent Dial, a knob that can be felt, turning the number that is selected: it stops where
 * the number's input stops, clicks at its steps, and what it is turned to is written as if it had
 * been dragged to. Bndr tells of the knob (`DetentDial.value`). What this page does with it, and
 * how it connects, is in `useDial.ts`.
 */

import { DetentDial as Knob } from 'bndr'
import { type Binding, params } from 'detent-dial'
import { EMPTY, Observable, skip, switchMap } from 'rxjs'
import type { MultiSelectRange } from 'tweeq/stores/multiSelect'

const TAU = Math.PI * 2

/** More clicks than this in a turn and it is turned smoothly instead: they would be too fine to tell apart. */
const MOST_DETENTS = 240

/** How far the knob turns from one end of a range to the other: a third of a turn, which a hand goes over without letting go. */
const SWEEP = TAU / 3

/**
 * How hard the clicks hold, at most, as a share of what the knob can do: lighter than the knob's
 * own, for a number to be turned through its steps rather than stopped at each.
 */
const DETENT_STRENGTH = 0.2

/** How hard the tick of a click that is too fine to be held is, at most. */
const CLICK_STRENGTH = 0.1

/** A feel as light as the clicks here are. */
const lightly = <T>(feel: Binding<T>): Binding<T> => ({
	...feel,
	profile: {
		...feel.profile,
		strength: Math.min(feel.profile.strength, DETENT_STRENGTH),
		clickAmp: Math.min(feel.profile.clickAmp, CLICK_STRENGTH),
	},
})

/** Clicks closer than this, in radians, are too fine to tell apart: a range of more steps than that is turned smoothly. */
const FINEST_DETENT = 0.05

/** Clicks in a turn of a number that goes on without end. */
const DETENTS_PER_TURN = 24

const round = (value: number, places: number): number => {
	const scale = 10 ** Math.max(0, Math.min(12, places))
	return Math.round(value * scale) / scale
}

/** How far a turn of a number with no step goes: a unit for a degree, as an angle does. */
const SMOOTH_PER_TURN = 360

/** How far the knob may go, in radians, from the one end of a number that has only one. */
const FAR = 10_000

/** Where a number stops, either way, if it does. */
interface Ends {
	readonly min?: number
	readonly max?: number
}

/**
 * A feel `perTurn` in a turn, clicking at each `step` if there is one, that stops at the ends there
 * are and goes on without end where there are none. A value is where the knob is, not how far it
 * has been turned, so that an end is a wall at its place, and steps click at whole steps.
 */
function endless(perTurn: number, step: number, precision: number, ends: Ends = {}): Binding<number> {
	const steps = step > 0 ? Math.round(perTurn / step) : 0
	const detentsPerRev = steps <= MOST_DETENTS ? steps : 0
	const feel = params.endless({ detentsPerRev })
	const perRadian = perTurn / TAU
	const lo = ends.min === undefined ? undefined : ends.min / perRadian
	const hi = ends.max === undefined ? undefined : ends.max / perRadian
	const walls =
		lo === undefined && hi === undefined
			? {}
			: {
					// Hard ends, as the knob's own params.number has them.
					bounded: true,
					softEnds: false,
					endStiffness: 20,
					endDamping: 0.1,
					endImpact: 0.35,
					minAngle: lo ?? hi! - FAR,
					maxAngle: hi ?? lo! + FAR,
				}
	const within = (value: number) => Math.min(Math.max(value, ends.min ?? -Infinity), ends.max ?? Infinity)
	return {
		profile: { ...feel.profile, ...walls },
		// Smooth, the angle as it is: the knob's library keeps four places of a radian, too few for degrees.
		toValue: state => within(round((detentsPerRev > 0 ? feel.toValue(state) : state.angle) * perRadian, precision)),
		fromValue: value => within(value) / perRadian,
	}
}

/** An angle that goes round, as a hue does: turned without end, and what it comes to is within its turn. */
function round360(min: number, step: number, precision: number): Binding<number> {
	const feel = endless(360, step, precision)
	const within = (value: number) => min + ((((value - min) % 360) + 360) % 360)
	return { ...feel, toValue: state => within(feel.toValue(state)) }
}

/**
 * How a number feels on the knob, from what its input says it may be. An angle kept within one
 * turn, as a hue is, goes round without end. Any other kept within a range stops at both ends, a
 * third of a turn apart, and clicks at its steps. Any other turns on, and stops at the one end
 * it is kept to, if it has one, as the fewest columns of a grid. An angle turns as the knob
 * does, a degree for a degree, and a range it may go past is as far apart as if it stopped
 * there. Otherwise a click is a step, and a number with no step, such as a place, is turned
 * smoothly, a unit for a degree.
 */
export function feelFor(range: MultiSelectRange): Binding<number> {
	return lightly(feelOf(range))
}

function feelOf(range: MultiSelectRange): Binding<number> {
	const { min, max, step, precision } = range
	const hasMin = range.clampMin && min > Number.MIN_SAFE_INTEGER
	const hasMax = range.clampMax && max < Number.MAX_SAFE_INTEGER
	const stepped = step !== undefined && step > 0
	if (range.angle && hasMin && hasMax && Math.abs(max - min - 360) < 1e-9) return round360(min, step ?? 0, precision)
	if (hasMin && hasMax && max > min) {
		const fine = stepped && SWEEP / ((max - min) / step) >= FINEST_DETENT
		return params.number({ min, max, step: fine ? step : 0, sweep: SWEEP })
	}
	const ends: Ends = { ...(hasMin ? { min } : {}), ...(hasMax ? { max } : {}) }
	const shown = min > Number.MIN_SAFE_INTEGER && max < Number.MAX_SAFE_INTEGER && max > min
	if (range.angle) return endless(360, step ?? 0, precision, ends)
	if (shown) return endless(((max - min) * TAU) / SWEEP, step ?? 0, precision, ends)
	if (stepped) return endless(DETENTS_PER_TURN * step, step, precision, ends)
	return endless(SMOOTH_PER_TURN, 0, precision, ends)
}

/** How far apart the options of one of several are, at most and at least, in radians. */
const WIDEST_OPTION = 0.5
const NARROWEST_OPTION = 0.1

/**
 * How one of several feels on the knob, as a dropdown or radio buttons: a click at each option,
 * a third of a turn from the first to the last where there are many, and walls at both ends.
 */
export function feelForOptions<T>(options: readonly T[]): Binding<T> {
	const between = SWEEP / Math.max(1, options.length - 1)
	const anglePerOption = Math.min(WIDEST_OPTION, Math.max(NARROWEST_OPTION, between))
	return lightly(params.enumeration({ options, anglePerOption }))
}

/** How on or off feels on the knob, as a switch: two places it falls into, a short throw apart. */
export const feelForBoolean = (): Binding<boolean> => lightly(params.boolean())

/** What the knob turns: how it feels and what it is, and where what it is turned to goes. */
export interface DialTarget<T = unknown> {
	readonly feel: Binding<T>
	readonly value: T
	write(value: T): void
	/** The turning is over, for now: what it came to is one change. */
	confirm(): void
}

/** After this long without a turn, in milliseconds, what the knob was turned to is one change. */
export const SETTLE = 500

/**
 * Has the knob turn each target in turn, as they come: the latest only. Being given a target
 * writes nothing, until the knob is turned.
 */
export function turning(dial: Knob.Dial, targets: Observable<DialTarget<any> | null>, settle = SETTLE): Observable<never> {
	return targets.pipe(
		switchMap(target => {
			if (target === null) return EMPTY
			return new Observable<never>(() => {
				let pending = false
				let timer: ReturnType<typeof setTimeout> | undefined
				const done = () => {
					clearTimeout(timer)
					if (pending) target.confirm()
					pending = false
				}
				const turned = Knob.value(dial, target.feel, target.value)
					// What the knob says first is only where it was put.
					.pipe(skip(1))
					.subscribe(value => {
						target.write(value)
						pending = true
						clearTimeout(timer)
						timer = setTimeout(done, settle)
					})
				return () => {
					turned.unsubscribe()
					done()
				}
			})
		})
	)
}
