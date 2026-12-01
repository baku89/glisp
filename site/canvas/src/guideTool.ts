/**
 * The guide tool: a click puts down a point, and a drag a line through where it began and where it
 * was let go. A drag that is level or upright, or near enough, is the horizontal or the vertical
 * line through where it began, which stays so however that moves.
 */

import { isProgram } from '@glisp/tweeq/structure'
import { type Program } from '@glisp/tweeq/structure'
import { type Env, type LetAST, parse } from '@glisp/lang'
import { withLayerAdded } from '@glisp/tweeq/structure'

import type { Vec } from './graphics'
import { castReferring } from './quickAdd'
import { freeName } from './rows'
import { canRefer, type Dimension, dimensionsDrawn, linked, roundedTo, type SnapPoint } from './scene'

/** Where an end of a guide is, and what it snapped to there, if anything. */
export interface GuideEnd {
	readonly at: Vec
	readonly snap: SnapPoint | null
}

export type GuideKind = 'point' | 'horizontal' | 'vertical' | 'line'

/** How far from level or upright a drag can go, in degrees, and still be taken as that. */
export const AXIS_REACH = 4

/** What SHIFT has a drag go by, as a line drawn as a shape does. */
const ANGLE_STEP = 45

/**
 * What a drag from `from` to `to` puts down, and where it goes to: with `even`, the nearest of
 * every 45 degrees. What it was let go on, it goes through, unless it cannot refer to that.
 */
export function guideOf(from: GuideEnd, to: GuideEnd | null, even = false): { kind: GuideKind; to: Vec | null } {
	if (to === null) return { kind: 'point', to: null }
	const [dx, dy] = [to.at[0] - from.at[0], to.at[1] - from.at[1]]
	const toward = (Math.atan2(dy, dx) * 180) / Math.PI
	if (to.snap !== null && canRefer(to.snap) && !even) return { kind: 'line', to: to.at }
	const heading = even ? Math.round(toward / ANGLE_STEP) * ANGLE_STEP : toward
	const off = (angle: number): number => Math.abs(((((heading - angle) % 180) + 270) % 180) - 90)
	if (off(0) <= AXIS_REACH) return { kind: 'horizontal', to: null }
	if (off(90) <= AXIS_REACH) return { kind: 'vertical', to: null }
	if (!even) return { kind: 'line', to: to.at }
	const reach = Math.hypot(dx, dy)
	const rad = (heading * Math.PI) / 180
	return { kind: 'line', to: [from.at[0] + Math.cos(rad) * reach, from.at[1] + Math.sin(rad) * reach] }
}

const STEMS: Readonly<Record<GuideKind, string>> = { point: 'point', horizontal: 'line', vertical: 'line', line: 'line' }

/**
 * `root` with a guide drawn from `from` to `to`, or put down at `from` for a click, which is what
 * `guideOf` says, in front of all that is there. Its ends refer to what they snapped to, as far as
 * they can, unless `valueOnly`. The row it is, is the last of what comes back.
 */
export function guideDrawn(
	root: Program,
	env: Env,
	from: GuideEnd,
	to: GuideEnd | null,
	{
		step = 0.01,
		even = false,
		valueOnly = false,
		axis,
	}: {
		step?: number
		even?: boolean
		valueOnly?: boolean
		/** It is this, whatever way it is dragged, as what is dragged out of a ruler is. */
		axis?: 'horizontal' | 'vertical'
	} = {}
): { ast: Program; row: string; kind: GuideKind } {
	const { kind, to: end } = axis !== undefined ? { kind: axis, to: null } : guideOf(from, to, even)
	const written = ([x, y]: Vec): string => `[${roundedTo(x, step)} ${roundedTo(y, step)}]`
	const code =
		kind === 'point'
			? `^point ${written(from.at)}`
			: kind === 'line'
				? `(line.fromPoints ${written(from.at)} ${written(end!)})`
				: `(line.${kind} ${written(from.at)})`
	const name = freeName(root, STEMS[kind])
	const row = `binding:${name}`
	let ast = withLayerAdded(root, name, parse(code))
	const ends = valueOnly ? [] : kind === 'line' ? [from.snap, end === to?.at ? to.snap : null] : [from.snap]
	for (const [place, snap] of ends.entries()) {
		if (snap === null || !canRefer(snap)) continue
		// A point is what it is cast as, and can only be referred through as a whole: to a row's place.
		const next =
			kind === 'point' ? (snap.target === null ? null : castReferring(ast, env, row, snap.target)) : linked(ast, env, row, place, snap)
		if (isProgram(next)) ast = next as Program
	}
	return { ast, row, kind }
}

/**
 * The numbers of a guide of `kind` just drawn at `row`, to say beside it and to type in, and which
 * of them to be at first. A level line has only how far down it is, and an upright one how far
 * across, as where along itself it was begun says nothing of where it is. A line through two
 * places has both, and is at the one it was dragged to. What refers to what it snapped to has no
 * number of its own.
 */
export function guideDimensions(root: Program, env: Env, row: string, kind: GuideKind): { dimensions: Dimension[]; first: number } {
	const { dimensions, first } = dimensionsDrawn(root, env, row)
	if (kind !== 'horizontal' && kind !== 'vertical') return { dimensions, first }
	const across = kind === 'vertical' ? 0 : 1
	return { dimensions: dimensions.filter(({ route, index }) => route[0] === 0 && index === across), first: 0 }
}
