/**
 * Tools that take more than one press, or that draw something other than one shape, after the
 * ones in pentool. A brush only says what its state comes to at each thing a pointer does, and
 * what that is as a row of the program, so what it draws stays as editable as anything else.
 * One session is one row, however many presses it took, until it is let go of.
 */

import { type Program } from '@glisp/tweeq/structure'
import { type AST, type Env, type LetAST, parse, print, toAst } from '@glisp/lang'
import { withLayerAdded } from '@glisp/tweeq/structure'

import { flatFill } from './gradient'
import { type Paint, PAINT_KEYS, styleOf, type Vec } from './graphics'
import { nameOfKind, type ShapeAttributes } from './scene'
import { paintOfLine, withPaintDrawn } from './toolAttributes'

/** What to draw over the canvas to go by, which is not part of what is drawn. */
export interface Guides {
	readonly points?: readonly Vec[]
	readonly lines?: ReadonlyArray<readonly [Vec, Vec]>
	/** What can be taken hold of, pointing the way it pulls, in degrees. */
	readonly arrows?: ReadonlyArray<{ readonly at: Vec; readonly angle: number }>
	/** Circles that what is drawn goes by, each around a place and as far out as it says. */
	readonly circles?: ReadonlyArray<{ readonly center: Vec; readonly radius: number }>
}

export interface Brush<S = any> {
	/** What its rows are called, before a number. */
	readonly kind: string
	/** Ends as it is let go of, rather than when it is told it is done. */
	readonly oneStroke?: boolean
	/** What it drew is left selected, as there is more to do to it than can be seen otherwise. */
	readonly selectedAfter?: boolean
	/** Whether that is all of it, as a press can say by where it was, with nothing told to it. */
	done?(state: S): boolean
	/** How what it draws takes the paint in hand: as a line, or by the colors it is given. */
	readonly painted: 'line' | 'itself'
	start(seed: number): S
	press(state: S, at: Vec, context: BrushContext): S
	drag(state: S, at: Vec, context: BrushContext): S
	move(state: S, at: Vec, context: BrushContext): S
	release(state: S, at: Vec): S
	/**
	 * Where it began, if a press at `at` would bring it back around to there and be the end of it:
	 * the place to go to and to light up, for the pointer to be seen to be on it. A brush has
	 * this by being `closable`, rather than saying it for itself.
	 */
	closing?(state: S, at: Vec, context: BrushContext): Vec | null
	/** What it is as source, as it is now, or in the end. Null if that is nothing yet. */
	source(state: S, context: BrushContext, final: boolean): string | null
	guides(state: S, context: BrushContext): Guides
	/** How far around the pointer it reaches, on the canvas, to show that it does. */
	reach?(context: BrushContext): number
}

export interface BrushContext {
	readonly paint: Paint
	readonly shape: ShapeAttributes
	/** How far on screen one on the canvas is. */
	readonly zoom: number
}

const rounded = (n: number): number => Math.round(n * 100) / 100
const place = ([x, y]: Vec): string => `[${rounded(x)} ${rounded(y)}]`
const places = (points: readonly Vec[]): string => `[${points.map(place).join(' ')}]`
const color = (value: string): string => JSON.stringify(value === 'none' ? '#000000' : value)
const degrees = (radians: number): number => (radians * 180) / Math.PI
const distance = (a: Vec, b: Vec): number => Math.hypot(a[0] - b[0], a[1] - b[1])

/** On a line a long way each way from something, to look like it goes on for ever. */
const FAR = 100000

// -----------------------------------------------------------------------------
// Coming back to where it began: what any brush that puts down one place after another can do
// -----------------------------------------------------------------------------

/** How near on screen the pointer has to be to where a brush began, to come back to there. */
const CLOSE_REACH = 8
/** How far on screen a press on where it began can go, and still be a click there. */
const CLOSE_CLICK = 4

/** What a brush that can come back to where it began has in its state, kept for it by `closable`. */
export interface Closes {
	/** It came back to where it began, and that is the end of it. */
	readonly closed?: boolean
	/** The pointer is on where it began: it is shown as it would be, pressed there. */
	readonly over?: boolean
	/** Where it was pressed on where it began, which closes it if it is let go of there. */
	readonly closesFrom?: Vec
}

/** What a brush says, for what it draws to come back around to where it began. */
export interface Closing<S> {
	/** Where it began, once there is enough put down to come back to there from: null until then. */
	begins(state: S): Vec | null
	/**
	 * A press where it began is something else as well, as taking hold of that place to move it
	 * is: so it only closes when it is let go of there, and pulled away it is that other thing.
	 */
	readonly byClick?: boolean
}

/**
 * Whether a brush is to be written as come back around: when it is, and while the pointer is on
 * where it began, as far as it has got. What it is in the end is only what it was made.
 */
export const comesBack = ({ closed, over }: Closes, final: boolean): boolean => closed === true || (!final && over === true)

/**
 * `brush`, which comes back around to where it began: a press there closes it, and that is the
 * end of it. All a brush says is where it began (`begins`), and what it is written as when
 * `comesBack` says it has. What the pointer goes to, how it is shown on the way there, and when it
 * is done are the same for every brush, and are here.
 */
export function closable<S extends Closes>(brush: Brush<S>, { begins, byClick = false }: Closing<S>): Brush<S> {
	const closing = (state: S, at: Vec, { zoom }: BrushContext): Vec | null => {
		if (state.closed) return null
		const first = begins(state)
		return first !== null && distance(first, at) <= CLOSE_REACH / zoom ? first : null
	}
	const settled = ({ closesFrom: _, ...rest }: S): S => rest as S
	return {
		...brush,
		closing,
		press: (state, at, context) => {
			if (closing(state, at, context) === null) return { ...brush.press(state, at, context), over: false }
			if (!byClick) return { ...state, closed: true, over: false }
			return { ...brush.press(state, at, context), over: false, closesFrom: at }
		},
		drag: (state, at, context) => {
			if (state.closed) return state
			if (state.closesFrom === undefined) return brush.drag(state, at, context)
			// Pulled away from where it began, it is whatever else a press there is.
			if (distance(state.closesFrom, at) < CLOSE_CLICK / context.zoom) return state
			return brush.drag(settled(state), at, context)
		},
		move: (state, at, context) => (state.closed ? state : { ...brush.move(state, at, context), over: closing(state, at, context) !== null }),
		release: (state, at) => {
			if (state.closed) return state
			const next = brush.release(settled(state), at)
			return state.closesFrom === undefined ? next : { ...next, closed: true }
		},
		done: state => state.closed === true || brush.done?.(state) === true,
	}
}

// -----------------------------------------------------------------------------
// Spray: one stroke of it is one row, scattered by its seed
// -----------------------------------------------------------------------------

interface SprayState {
	readonly seed: number
	readonly points: readonly Vec[]
}

/** How far on the canvas a pointer goes between one dab and the next, at the first zoom. */
const SPRAY_STEP = 6

const adding = (state: SprayState, at: Vec): SprayState => {
	const last = state.points.at(-1)
	return last !== undefined && distance(last, at) < SPRAY_STEP ? state : { ...state, points: [...state.points, at] }
}

export const spray: Brush<SprayState> = {
	kind: 'spray',
	oneStroke: true,
	painted: 'itself',
	start: seed => ({ seed, points: [] }),
	press: adding,
	drag: adding,
	move: state => state,
	release: state => state,
	source: ({ seed, points }, { paint, shape }) =>
		points.length === 0
			? null
			: `(spray ${places(points)} ${seed} ${shape.sprayMinRadius} ${shape.sprayMaxRadius} ${shape.sprayJitter} ${color(flatFill(paint.fill))} ${color(shape.fill2)})`,
	guides: () => ({}),
	reach: ({ shape }) => shape.sprayJitter + shape.sprayMaxRadius,
}

// -----------------------------------------------------------------------------
// What goes through places, with one that follows the pointer until it is put down
// -----------------------------------------------------------------------------

interface PlacesState {
	readonly places: readonly Vec[]
	/** Where the pointer is, which is the next place if it is pressed. */
	readonly at: Vec | null
}

const placing = {
	start: (): PlacesState => ({ places: [], at: null }),
	press: (state: PlacesState, at: Vec): PlacesState => ({ ...state, at }),
	drag: (state: PlacesState, at: Vec): PlacesState => ({ ...state, at }),
	move: (state: PlacesState, at: Vec): PlacesState => ({ ...state, at }),
	release: (state: PlacesState, at: Vec): PlacesState => ({ places: [...state.places, at], at }),
	guides: ({ places: put, at }: PlacesState): Guides => ({ points: at === null ? put : [...put, at] }),
}

/** Where it goes through, with where the pointer is if it is still being drawn. */
const through = ({ places: put, at }: PlacesState, final: boolean): readonly Vec[] =>
	final || at === null ? put : [...put, at]

/**
 * Arcs, each through three places in a row, as a group: each going on from the one before through
 * the two they have in common, which it refers to there, so that they go on going through them.
 * Two places are only a line.
 */
export const arcStrip: Brush<PlacesState> = {
	kind: 'arcStrip',
	painted: 'itself',
	...placing,
	source: (state, { paint }, final) => {
		const points = through(state, final)
		if (points.length < 2) return null
		if (points.length === 2) return lineInPaint(`(path.line ${place(points[0]!)} ${place(points[1]!)})`, paint)
		// What is in a style is a level further in, both the arc referring and the one it refers to.
		const of = (i: number, part: string) => (paint.stroke === 'none' ? `../arc${i}/${part}:` : `../../arc${i}/path:/${part}:`)
		const arcs = points.slice(2).map((end, i) => {
			const [start, by] = i === 0 ? [place(points[0]!), place(points[1]!)] : [of(i, 'through'), of(i, 'end')]
			return `arc${i + 1} = ${lineInPaint(`(path.arcThrough ${start} ${by} ${place(end)})`, paint)}`
		})
		return `[${arcs.join(' ')}]`
	},
}

export const triangleStrip: Brush<PlacesState & { readonly seed: number }> = {
	kind: 'triangleStrip',
	painted: 'itself',
	...placing,
	start: seed => ({ ...placing.start(), seed }),
	press: (state, at) => ({ ...state, at }),
	drag: (state, at) => ({ ...state, at }),
	move: (state, at) => ({ ...state, at }),
	release: (state, at) => ({ ...state, places: [...state.places, at], at }),
	source: (state, { paint, shape }, final) => {
		const points = through(state, final)
		return points.length < 3
			? null
			: `(triangleStrip ${places(points)} ${state.seed} ${color(flatFill(paint.fill))} ${color(shape.fill2)})`
	},
	guides: state => {
		const points = through(state, false)
		const [a, b] = [points.at(-2), points.at(-1)]
		return { points, lines: a && b ? [[a, b]] : [] }
	},
}

// -----------------------------------------------------------------------------
// Lines out from a center that the first press puts down, and a drag moves. What comes of it
// is a group of lines, like any other: the center is only there to draw them by.
// -----------------------------------------------------------------------------

interface RadialState {
	readonly center: Vec | null
	readonly settingCenter: boolean
	/** Which way from the center the pointer is, in degrees. */
	readonly angle: number
	readonly drawn: ReadonlyArray<readonly [angle: number, from: number, to: number]>
	readonly drawing: readonly [from: number, to: number] | null
}

const alongFrom = (center: Vec, angle: number, at: Vec): number => {
	const radians = (angle * Math.PI) / 180
	return (at[0] - center[0]) * Math.cos(radians) + (at[1] - center[1]) * Math.sin(radians)
}
const angleFrom = (center: Vec, at: Vec): number => degrees(Math.atan2(at[1] - center[1], at[0] - center[0]))

const pointAlong = ([x, y]: Vec, angle: number, along: number): Vec => {
	const radians = (angle * Math.PI) / 180
	return [x + Math.cos(radians) * along, y + Math.sin(radians) * along]
}

/**
 * `path` as source, painted as a line is, as a group has no paint of its own to take. With no
 * color to go by it has no style, and shows as what has no look of its own does.
 */
const lineInPaint = (path: string, paint: Paint): string =>
	paint.stroke === 'none'
		? path
		: print(
				styleOf(
					parse(path),
					Object.fromEntries(PAINT_KEYS.map((key): [string, AST] => [key, toAst(paintOfLine(paint, false)[key], null)]))
				)
			)

export const radial: Brush<RadialState> = {
	kind: 'radial',
	painted: 'itself',
	start: () => ({ center: null, settingCenter: false, angle: 0, drawn: [], drawing: null }),
	press: (state, at) => {
		if (state.center === null) return { ...state, center: at, settingCenter: true }
		const angle = angleFrom(state.center, at)
		const along = alongFrom(state.center, angle, at)
		return { ...state, angle, drawing: [along, along] }
	},
	drag: (state, at) => {
		if (state.center === null) return state
		if (state.settingCenter) return { ...state, center: at }
		if (state.drawing === null) return state
		const along = alongFrom(state.center, state.angle, at)
		return { ...state, drawing: [Math.min(state.drawing[0], along), Math.max(state.drawing[1], along)] }
	},
	move: (state, at) =>
		state.center === null || state.drawing !== null ? state : { ...state, angle: angleFrom(state.center, at) },
	release: state => {
		if (state.drawing === null) return { ...state, settingCenter: false }
		const [from, to] = state.drawing
		return {
			...state,
			drawing: null,
			drawn: from === to ? state.drawn : [...state.drawn, [rounded(state.angle), rounded(from), rounded(to)]],
		}
	},
	source: ({ center, drawn, drawing, angle }, { paint }) => {
		const all = drawing === null ? drawn : [...drawn, [rounded(angle), rounded(drawing[0]), rounded(drawing[1])]]
		if (center === null || all.length === 0) return null
		const lines = all.map(([to, from, end], i) => {
			const path = `(path.line ${place(pointAlong(center, to, from))} ${place(pointAlong(center, to, end))})`
			return `line${i + 1} = ${lineInPaint(path, paint)}`
		})
		return `[${lines.join(' ')}]`
	},
	guides: ({ center, angle }) => {
		if (center === null) return {}
		const [dx, dy] = [Math.cos((angle * Math.PI) / 180) * FAR, Math.sin((angle * Math.PI) / 180) * FAR]
		return { points: [center], lines: [[[center[0] - dx, center[1] - dy], [center[0] + dx, center[1] + dy]]] }
	},
}

// -----------------------------------------------------------------------------
// Dubins: places with a direction, joined by what can only turn so tightly
// -----------------------------------------------------------------------------

interface DubinsStop {
	readonly at: Vec
	/** The way it is going there, in degrees. */
	readonly angle: number
	/** How tightly it can turn on the way to there. Without one, it is what the tool says. */
	readonly radius?: number
}

interface DubinsState {
	readonly stops: readonly DubinsStop[]
	/** What of a stop a drag has hold of, which is its direction unless it was only its place. */
	readonly holding: { readonly stop: number; readonly part: 'place' | 'tip' } | null
}

/** How far a press goes on the canvas, before it is more than a click. */
const DUBINS_PULLED_FROM = 4
/** How near on screen a press has to be to what is already there, to take hold of it. */
const DUBINS_REACH = 8

/** The end of the line that says which way a stop goes, and how tightly it turns. */
const tipOf = ({ at, angle, radius }: DubinsStop, { shape }: BrushContext): Vec => {
	const reach = radius ?? shape.dubinsRadius
	const radians = (angle * Math.PI) / 180
	return [at[0] + Math.cos(radians) * reach, at[1] + Math.sin(radians) * reach]
}

/** Where in `stops` the last that `is` so is, as what is on top of the others is what is meant. */
function lastWhere(stops: readonly DubinsStop[], is: (stop: DubinsStop) => boolean): number {
	for (let i = stops.length - 1; i >= 0; i--) if (is(stops[i]!)) return i
	return -1
}

/**
 * Come back to where it began, it goes on to there going the way it set out, as one more stop.
 * Pressed and let go of where it began closes it: pulled from there, that place is moved, as any is.
 */
export const dubinsChain: Brush<DubinsState & Closes> = closable<DubinsState & Closes>(
	{
		kind: 'dubins',
		painted: 'line',
		selectedAfter: true,
		start: () => ({ stops: [], holding: null }),
		press: (state, at, context) => {
			const reach = DUBINS_REACH / context.zoom
			const tip = lastWhere(state.stops, stop => distance(tipOf(stop, context), at) <= reach)
			if (tip !== -1) return { ...state, holding: { stop: tip, part: 'tip' } }
			const place = lastWhere(state.stops, stop => distance(stop.at, at) <= reach)
			if (place !== -1) return { ...state, holding: { stop: place, part: 'place' } }
			const before = state.stops.at(-1)
			// A click goes on the way that it comes from the last, as tightly as that did.
			const stop: DubinsStop = {
				at,
				angle: before ? angleFrom(before.at, at) : 0,
				...(before?.radius === undefined ? {} : { radius: before.radius }),
			}
			return { ...state, stops: [...state.stops, stop], holding: { stop: state.stops.length, part: 'tip' } }
		},
		// How it is pulled is which way it goes, and how far is how tightly it can turn.
		drag: (state, at) => {
			const { holding } = state
			const held = holding && state.stops[holding.stop]
			if (!holding || !held) return state
			const out = distance(held.at, at)
			if (holding.part === 'tip' && out < DUBINS_PULLED_FROM) return state
			const next: DubinsStop =
				holding.part === 'place' ? { ...held, at } : { ...held, angle: angleFrom(held.at, at), radius: rounded(out) }
			return { ...state, stops: state.stops.map((stop, i) => (i === holding.stop ? next : stop)) }
		},
		move: state => state,
		release: state => ({ ...state, holding: null }),
		source: (state, { shape }, final) => {
			const stops = comesBack(state, final) ? [...state.stops, state.stops[0]!] : state.stops
			return stops.length < 2
				? null
				: `(path.dubinsChain [${stops
						.map(({ at: [x, y], angle, radius }) =>
							`[${[`[${rounded(x)} ${rounded(y)}]`, rounded(angle), ...(radius === undefined ? [] : [radius])].join(' ')}]`
						)
						.join(' ')}] ${shape.dubinsRadius})`
		},
		guides: ({ stops }, context) => ({
			points: stops.map(({ at }) => at),
			lines: stops.map((stop): readonly [Vec, Vec] => [stop.at, tipOf(stop, context)]),
			arrows: stops.map(stop => ({ at: tipOf(stop, context), angle: stop.angle })),
		}),
	},
	{ begins: ({ stops }) => (stops.length >= 2 ? stops[0]!.at : null), byClick: true }
)

// -----------------------------------------------------------------------------
// Belt: a rope around circles, each put down by its center and pulled out to its size
// -----------------------------------------------------------------------------

interface BeltCircle {
	readonly at: Vec
	readonly radius: number
	/** Where it was pulled out to, which is the side of it that the rope goes by. */
	readonly pulled: Vec | null
}

interface BeltState {
	readonly circles: readonly BeltCircle[]
	/** The last of them is still being pulled out. */
	readonly pulling: boolean
	/** Where the pointer is, which the rope goes on to until the next is put down. */
	readonly at: Vec | null
	/** How far on screen one on the canvas is, as of the last press. */
	readonly zoom: number
}

/** How far a press goes on screen, before it is more than a click, which is a corner. */
const BELT_PULLED_FROM = 4

/**
 * Whether a rope going along `from` to `to` goes clockwise around a circle, as the canvas goes
 * down, for it to go by the side of the circle that `pulled` is on.
 */
const clockwiseBy = (from: Vec, to: Vec, at: Vec, pulled: Vec): boolean =>
	(to[0] - from[0]) * (pulled[1] - at[1]) - (to[1] - from[1]) * (pulled[0] - at[0]) < 0

/**
 * The circles as the rope goes around them, with where the pointer is as a corner after them
 * while there is more to come. Each is gone around the way that takes the rope by the side it was
 * pulled out to, of the line it comes along from the one before: the first, of the line it leaves along.
 */
function wound(state: BeltState & Closes, final: boolean): ReadonlyArray<readonly [Vec, number, boolean]> {
	const { circles, at, pulling } = state
	const all = final || comesBack(state, final) || pulling || at === null ? circles : [...circles, { at, radius: 0, pulled: null }]
	return all.map(({ at: center, radius, pulled }, i) => {
		const [from, to] = i === 0 ? [center, all[1]?.at] : [all[i - 1]!.at, center]
		const clockwise = radius === 0 || pulled === null || to === undefined || clockwiseBy(from, to, center, pulled)
		return [center, radius, clockwise]
	})
}

/** Pressed where it began, it goes on around to there, with nothing more put down. */
export const belt: Brush<BeltState & Closes> = closable<BeltState & Closes>(
	{
		kind: 'belt',
		painted: 'line',
		selectedAfter: true,
		start: () => ({ circles: [], pulling: false, at: null, zoom: 1 }),
		press: (state, at, { zoom }) => ({ ...state, circles: [...state.circles, { at, radius: 0, pulled: null }], pulling: true, at, zoom }),
		// How far it is pulled is how large the circle is, and which side of it is which way around.
		drag: (state, at) => {
			const last = state.circles.at(-1)
			if (!state.pulling || last === undefined) return state
			const out = distance(last.at, at)
			const next: BeltCircle =
				out < BELT_PULLED_FROM / state.zoom ? { ...last, radius: 0, pulled: null } : { ...last, radius: rounded(out), pulled: at }
			return { ...state, circles: [...state.circles.slice(0, -1), next], at }
		},
		move: (state, at) => ({ ...state, at }),
		release: state => ({ ...state, pulling: false }),
		source: (state, _, final) => {
			const all = wound(state, final)
			return all.length < 2
				? null
				: `(path.belt [${all.map(([at, radius, clockwise]) => `[${place(at)} ${radius} ${clockwise}]`).join(' ')}] ${comesBack(state, final)})`
		},
		guides: ({ circles }) => ({
			points: circles.map(({ at }) => at),
			circles: circles.flatMap(({ at, radius }) => (radius > 0 ? [{ center: at, radius }] : [])),
		}),
	},
	{ begins: ({ circles, pulling }) => (!pulling && circles.length >= 2 ? circles[0]!.at : null) }
)

// -----------------------------------------------------------------------------

export const BRUSHES = {
	spray,
	arcStrip,
	triangleStrip,
	radial,
	dubins: dubinsChain,
	belt,
} as const

export type BrushName = keyof typeof BRUSHES

export const isBrush = (tool: unknown): tool is BrushName => typeof tool === 'string' && tool in BRUSHES

// -----------------------------------------------------------------------------
// A tool the program says it has: a function of places, called with where it was used
// -----------------------------------------------------------------------------

/** What the tool a program has is known by among the tools, before the name of its function. */
export const PROGRAM_TOOL = 'program:'
export const isProgramTool = (tool: unknown): tool is `program:${string}` => typeof tool === 'string' && tool.startsWith(PROGRAM_TOOL)

/** How a tool a program has is used: a click for a function of one place, a drag for one of two, and a click for each of any number. */
export type ToolUse = 'click' | 'drag' | 'places'

interface DragState {
	readonly from: Vec | null
	readonly to: Vec | null
}

/**
 * The tool that the function `fn` of the program is: what it draws is a call of it, with where it
 * was clicked, from and to where it was dragged, or the places it was clicked at, in order.
 */
export function programBrush(fn: string, use: ToolUse): Brush {
	const call = (given: readonly Vec[]): string => `(${fn} ${given.map(place).join(' ')})`
	if (use === 'places') {
		return {
			kind: fn,
			painted: 'line',
			...placing,
			source: (state: PlacesState, _, final) => {
				const given = through(state, final)
				return given.length === 0 ? null : call(given)
			},
		}
	}
	return {
		kind: fn,
		painted: 'line',
		oneStroke: true,
		start: (): DragState => ({ from: null, to: null }),
		press: (_: DragState, at: Vec): DragState => ({ from: at, to: at }),
		drag: (state: DragState, at: Vec): DragState => ({ ...state, to: at }),
		move: (state: DragState): DragState => state,
		release: (state: DragState, at: Vec): DragState => ({ ...state, to: at }),
		guides: ({ from, to }: DragState): Guides => ({ points: [from, to].filter((at): at is Vec => at !== null) }),
		source: ({ from, to }: DragState) => (from === null || to === null ? null : call(use === 'click' ? [to] : [from, to])),
	}
}

/** `base`, with what `brush` has come to in a row of its own, or as it was if that is nothing. */
export function brushed<S>(
	base: Program,
	env: Env,
	brush: Brush<S>,
	state: S,
	context: BrushContext,
	final: boolean
): Program {
	const source = brush.source(state, context, final)
	if (source === null) return base
	const name = nameOfKind(base, brush.kind)
	const next = withLayerAdded(base, name, parse(source))
	if (brush.painted === 'itself') return next
	return withPaintDrawn(next, env, name, paintOfLine(context.paint, false))
}
