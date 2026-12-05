/**
 * What can be added from where the pointer is, by searching what the program can see: a
 * shape goes around the pointer, and anything else starts as what it would at first. On a
 * canvas that is what gives something drawn. Where a value is selected, it is what can go
 * there instead.
 */

import { type Program, isProgram } from '@glisp/tweeq/structure'
import {
	type AST,
	CallAST,
	check,
	type Env,
	evaluate,
	type GlispClosure,
	isGlispClosure,
	isTypeValue,
	isTypedHostFn,
	type TypedHostFn,
	LetAST,
	MetaAST,
	parse,
	printType,
	PathAST,
	pushLetFrame,
	resolveTypeSlot,
	SymAST,
	toAst,
	typeFits,
	type TypeValue,
	infer,
	distanceBetween,
	isOmittable,
	withoutUnit,
	UNIT,
	unwrapLazy,
	VecAST,
	withoutMeta,
} from '@glisp/lang'
import { iconOf } from '@glisp/tweeq/icons'
import { callOf, facedFor, type Filter, filtersFor, functionsIn, functionsOfProgram, wrappedAt } from '@glisp/tweeq/filters'
import { reach, withParent } from '@glisp/tweeq/rowsClipboard'
import { defaultFor, referenceAt, textOf, viewOf, withLayerAdded } from '@glisp/tweeq/structure'

import { isPath, isStyled, type Vec } from './graphics'
import { freeName, withAxesAdded, withGraphPaperAdded, withSolidAdded } from './rows'
import { isPipeStepAt, stepsAt, withStep } from './pipes'
import { type Place, placeOf, writtenAt, whereIs } from './place'
import { canvasLayersOf, nameForArtboard, presetNamed, sizeOf, withArtboardAdded, withLayersTakenIn } from './artboards'
import { attached, drawOf, gripAt, paintedIn, SHAPE_ATTRIBUTES, workedOutAt } from './scene'

export interface Addable {
	/** As it is written, like `path.circle`. */
	readonly name: string
	readonly label: string
	/** What else it is known as, which it is found by as well. */
	readonly aliases?: readonly string[]
	readonly group: string
	/** It is there to be asked for, and is not listed with nothing asked. */
	readonly quiet?: boolean
	/** What it looks like, where that is not what it is called by: a value by its type, as its row has. */
	readonly icon?: string
	/** It is a row of its own, and does not take what is selected, whatever that is. */
	readonly alone?: boolean
}

/** In the order they are listed, with what is more to do with drawing first. */
const GROUPS = ['Wrap', 'Project', 'Shapes', 'Guides', 'Values', 'Canvas', 'Path', 'Color', 'Vector', 'Matrix', 'Field', 'Emitter', 'Math', 'List', 'Text', 'Other'] as const

const MODULES: Readonly<Record<string, (typeof GROUPS)[number]>> = {
	color: 'Color',
	vec2: 'Vector',
	mat2d: 'Matrix',
	Field: 'Field',
	emitter: 'Emitter',
}

/** The arguments of what is a shape, around the place it is at, big enough to be seen. */
const SHAPES: Readonly<Record<string, (x: number, y: number) => string>> = {
	'path.circle': (x, y) => `[${x} ${y}] 50`,
	'path.ellipse': (x, y) => `[${x} ${y}] [60 40]`,
	'path.ellipseFromFoci': (x, y) => `[${x - 30} ${y}] [${x + 30} ${y}] [${x} ${y - 40}]`,
	'path.rect': (x, y) => `[${x - 50} ${y - 50}] [100 100]`,
	'path.square': (x, y) => `[${x - 50} ${y - 50}] 100`,
	'path.qr': (x, y) => `[${x - 50} ${y - 50}] 100 "https://glisp.app"`,
	'path.text': (x, y) => `[${x - 50} ${y}] "Text" {size: 48}`,
	'path.textBox': (x, y) => `(path.rect [${x - 100} ${y - 60}] [200 120]) "Text in a box" {size: 24}`,
	'path.grid': (x, y) => `[${x - 50} ${y - 50}] [100 100]`,
	'path.roundRect': (x, y) => `[${x - 50} ${y - 50}] [100 100] 12`,
	'path.superellipse': (x, y) => `[${x} ${y}] [50 50] 2`,
	'path.line': (x, y) => `[${x - 50} ${y}] [${x + 50} ${y}]`,
	'path.polyline': (x, y) => `[${x - 50} ${y + 30}] [${x} ${y - 30}] [${x + 50} ${y + 30}]`,
	'path.polygon': (x, y) => `[${x - 50} ${y + 30}] [${x} ${y - 30}] [${x + 50} ${y + 30}]`,
	'path.cubic': (x, y) => `[${x - 50} ${y}] [${x - 20} ${y - 50}] [${x + 20} ${y + 50}] [${x + 50} ${y}]`,
	'path.ngon': (x, y) => `[${x} ${y}] 50 5`,
	'path.belt': (x, y) => `[[[${x - 50} ${y}] 30 true] [[${x + 50} ${y}] 15 true]] true`,
	'path.star': (x, y) => `[${x} ${y}] 50 22 5`,
	'path.capsule': (x, y) => `[${x - 40} ${y}] [${x + 40} ${y}] 18`,
	'path.arc': (x, y) => `[${x} ${y}] 50 0 270`,
	'path.arcThrough': (x, y) => `[${x - 50} ${y}] [${x} ${y - 50}] [${x + 50} ${y}]`,
	'path.fan': (x, y) => `[${x} ${y}] 25 50 -45 45`,
	'path.spiral': (x, y) => `[${x} ${y}] 0 50 3`,
	// A lissajous figure around the place, to be changed into whatever it is to be.
	'path.formula': (x, y) => `#[(+ ${x} (* 50 (sin (* 3 tau %)))) (+ ${y} (* 50 (sin (* 2 tau %))))] count: 128`,
	'path.clothoid': (x, y) => `[${x} ${y}] 0 100 0 0.03`,
}

/** What is not itself a shape, but starts around the place it is added at, to be seen there. */
const STARTS_AROUND: Readonly<Record<string, (x: number, y: number) => string>> = {
	'path.repeatAlong': (x, y) => `(path.circle [${x} ${y}] 100) (path.circle [0 0] 10)`,
}

/**
 * What is not part of what is drawn, but is there to see by and to refer to, as it is
 * written around a place, and what a row of it is called.
 */
const GUIDES: Readonly<
	Record<
		string,
		{
			readonly label: string
			readonly stem: string
			/** How many of its first arguments are places, which a selected point can be. */
			readonly places?: number
			code(x: number, y: number, given: number): string
		}
	>
> = {
	// Onto a point that is selected, which it refers to, as it would be let go there.
	point: { label: 'Point', stem: 'point', places: 1, code: (x, y) => `^point [${x} ${y}]` },
	'vec2.lerp': {
		label: 'Lerp',
		stem: 'lerp',
		places: 2,
		// From a point, it goes on toward where it is asked for.
		code: (x, y, given) =>
			given === 0 ? `(vec2.lerp [${x - 50} ${y}] [${x + 50} ${y}] 0.5)` : `(vec2.lerp [${x} ${y}] [${x} ${y}] 0.5)`,
	},
	'vec2.midpoint': {
		label: 'Midpoint',
		stem: 'midpoint',
		places: 2,
		// From a point, it is halfway to where it is asked for, and so goes on as far again.
		code: (x, y, given) =>
			given === 0 ? `(vec2.midpoint [${x - 50} ${y}] [${x + 50} ${y}])` : `(vec2.midpoint [${x} ${y}] [${x} ${y}])`,
	},
	'vec2.offset': {
		label: 'Offset',
		stem: 'offset',
		places: 1,
		code: (x, y) => `(vec2.offset [${x} ${y}] [50 0])`,
	},
	'vec2.reflect': {
		label: 'Reflect',
		stem: 'reflect',
		places: 1,
		// Across an upright line a little to the right of it, for its image to be seen apart from it.
		code: (x, y) => `(vec2.reflect [${x} ${y}] (line.fromPoints [${x + 50} ${y - 50}] [${x + 50} ${y + 50}]))`,
	},
	'line.fromPoints': {
		label: 'Line Through Points',
		stem: 'line',
		places: 2,
		// From a point, it goes on through where it is asked for.
		code: (x, y, given) =>
			given === 0
				? `(line.fromPoints [${x} ${y - 50}] [${x} ${y + 50}])`
				: `(line.fromPoints [${x} ${y}] [${x} ${y}])`,
	},
	'line.at': { label: 'Line at an Angle', stem: 'line', places: 1, code: (x, y) => `(line.at [${x} ${y}] 90)` },
	'line.horizontal': { label: 'Horizontal Line', stem: 'line', places: 1, code: (x, y) => `(line.horizontal [${x} ${y}])` },
	'line.vertical': { label: 'Vertical Line', stem: 'line', places: 1, code: (x, y) => `(line.vertical [${x} ${y}])` },
	'ray.fromPoints': {
		label: 'Ray Through Points',
		stem: 'ray',
		places: 2,
		// From a point, it goes on through where it is asked for.
		code: (x, y, given) =>
			given === 0 ? `(ray.fromPoints [${x} ${y}] [${x + 100} ${y}])` : `(ray.fromPoints [${x} ${y}] [${x} ${y}])`,
	},
	'ray.at': { label: 'Ray at an Angle', stem: 'ray', places: 1, code: (x, y) => `(ray.at [${x} ${y}] 0)` },
	// A matrix starts where it was asked for, doing nothing else, for its handles to be there.
	'mat2d.trs': { label: 'Translate, Rotate, Scale', stem: 'matrix', code: (x, y) => `(mat2d.trs [${x} ${y}])` },
	'mat2d.fromPoints': { label: 'From Points', stem: 'matrix', code: (x, y) => `(mat2d.fromPoints [[${x} ${y}] [${x} ${y}]])` },
	rect: {
		label: 'Rect',
		stem: 'rect',
		places: 1,
		code: (x, y) => `(rect [${x - 50} ${y - 50}] [100 100])`,
	},
}

/**
 * Of what is selected, the points, as what is not a function of the host but takes them first goes
 * by: rows drawn as points, and parts that are wanted as points, as a vertex of a polyline is.
 */
function pointsSelected(root: Program, env: Env, selected: readonly string[]): string[] {
	const drawn = paintedIn(root, env)
	const points = new Set(drawn.filter(({ draw }) => draw === 'point').map(({ row }) => row))
	const rows = new Set(drawn.map(({ row }) => row))
	// What a part is wanted as, as a vertex of a polyline is a point but the size of a rect is not.
	const isPoint = (path: string): boolean => {
		const expected = reach(root, env, path)?.chain.at(-1)?.expected
		return expected != null && drawOf(expected) === 'point'
	}
	return selected.filter(path => points.has(path) || (!rows.has(path) && isPoint(path)))
}

/**
 * Whether what is at `rows` is all there to see by and to refer to, as points are, and nothing
 * drawn: what is made of those refers to them where they are, and does not take them into itself.
 */
export function areGuides(root: Program, env: Env, rows: readonly string[]): boolean {
	const draws = new Map(paintedIn(root, env).map(({ row, draw }) => [row, draw]))
	return rows.length > 0 && rows.every(row => GUIDE_DRAWS.has(draws.get(row) ?? ''))
}

/**
 * Whether `fn` makes several guides of several guides, as distorting a point cloud does: those are
 * what it is of, rather than something for it to go by, so it goes around them where they are.
 */
export const changesGuides = (fn: TypedHostFn): boolean => {
	// What gives whatever it is given, as distorting does a path or a point cloud, gives guides of guides.
	const said = fn.signature?.shape
	if (said?.kind === 'function' && said.returnType.shape.kind === 'var') return said.paramTypes[0] === said.returnType
	return fn.returnType !== undefined && drawOf(fn.returnType) === null && drawnAs(fn.returnType) !== null && fn.paramTypes[0] === fn.returnType
}

function withReferences(root: Program, env: Env, row: string, given: ReadonlyMap<number, string>): Program {
	return [...given].reduce<Program>((ast, [i, of]) => {
		const next = referredTo(ast, env, `${row}/arg${i}`, of) ?? (i === 0 ? castReferring(ast, env, row, of) : null)
		return isProgram(next) ? next : ast
	}, root)
}

/**
 * `root` with the row at `row`, a value cast as something, as `^point [x y]` is, being what is at
 * `of` cast as that: what it is cast as can only be referred through as a whole.
 */
export function castReferring(root: Program, env: Env, row: string, of: string): AST | null {
	const written = reach(root, env, row)?.chain.at(-1)?.ast
	const cast = written?.kind === 'meta' ? written.expr : written
	if (!(cast instanceof CallAST) || cast.head.kind !== 'sym' || cast.head.name !== '^') return null
	const referred = referenceAt(root, env, row, of)
	const reference = referred && reach(referred, env, row)?.chain.at(-1)?.ast
	if (!referred || !reference) return null
	const [, ...rest] = cast.args
	const bareReference = reference.kind === 'meta' ? reference.expr : reference
	// Written in what it is cast as, a path starts a level further in, and so goes up one more.
	const within =
		bareReference instanceof PathAST && bareReference.segments[0] !== '/'
			? new PathAST(['..', ...bareReference.segments])
			: bareReference
	return inPlace(referred, env, row, new CallAST(cast.head, [within, ...rest], cast.kwargs))
}

/** Whether `type` says what it is of, as a place. How far something moves is not where something is, though both are two numbers. */
const says = (type: TypeValue | undefined): type is TypeValue =>
	type !== undefined && type.typeName !== '_' && textOf(type.meta?.get('name')) !== 'translation'

/**
 * Of what is selected, what goes in which argument of `fn`: each in the first one left of its
 * type, so that of several of a type, the one selected first comes first. Where every argument
 * it has to be given is, and one more is left that is of what `fn` gives, that is where what it
 * gives goes, as a point made the image of another across a line is: the one of its type selected
 * last. Where the selection is, among the rest of what is selected, does not matter.
 */
function selectionFor(
	root: AST,
	env: Env,
	fn: TypedHostFn,
	selected: readonly string[]
): { given: ReadonlyMap<number, string>; into: string | null } {
	const values = selected.flatMap(path => {
		const value = valueAt(root, env, path)
		return value === undefined ? [] : [{ path, value }]
	})
	const given = new Map<number, string>()
	const left: typeof values = []
	// Only where every argument before those is written, so that each is where it is counted to be.
	const tail = (fn.optional?.size ?? 0) === 0 ? fn.variadicTail : undefined
	let more = 0
	for (const one of values) {
		const arg = fn.paramTypes.findIndex((type, j) => !given.has(j) && says(type) && type.fits(one.value))
		if (arg >= 0) given.set(arg, one.path)
		// What takes as many as there are takes it after the rest, as a hull does all that is selected.
		else if (says(tail) && tail.fits(one.value)) given.set(fn.paramTypes.length + more++, one.path)
		else left.push(one)
	}
	// What none of it could be, as a ratio is not a point, starts as it would.
	const needed = fn.paramTypes.every((type, j) => given.has(j) || !says(type) || !values.some(({ value }) => type.fits(value)))
	const [extra] = left
	const into = needed && left.length === 1 && says(fn.returnType) && fn.returnType.fits(extra!.value) ? extra!.path : null
	return { given, into }
}

const errorsOf = (ast: AST, env: Env): number =>
	errorsIn(ast, env) + evaluate(ast, env).diagnostics.filter(({ level }) => level === 'error').length

/**
 * `root` with `call` at `path`, in place of what was there, and referring to what is at each
 * path of `given` for that argument: so that what was there goes on being what `call` makes of
 * them. Null if it cannot, as where it would come back to itself.
 */
function withCallInto(root: Program, env: Env, path: string, call: AST, given: ReadonlyMap<number, string>): Program | null {
	let next = inPlace(root, env, path, call)
	for (const [i, of] of given) {
		if (next === null) return null
		next = referredTo(next, env, `${path}/arg${i}`, of)
	}
	return isProgram(next) && errorsOf(next, env) <= errorsOf(root, env) ? next : null
}

/** What says something of the canvas, of which there is one to see, wherever it is asked for. */
const OF_CANVAS: readonly Addable[] = [
	// By what else each is known as, which is what is asked for as often as its name.
	{ name: 'solid', label: 'Solid', aliases: ['background', 'backdrop', 'canvas color', 'bg'], group: 'Canvas', alone: true },
	{ name: 'graphPaper', label: 'Graph Paper', aliases: ['grid', 'dots', 'lines', 'background'], group: 'Canvas', alone: true },
	{ name: 'axes', label: 'Axes', group: 'Canvas', alone: true },
	// As its tool puts one down with a click: as large as the tool says at first, around where it was asked for.
	{ name: 'artboard', label: 'Artboard', aliases: ['frame', 'page', 'board'], group: 'Canvas', alone: true },
]
/** What a solid is at first, until it is chosen. */
const SOLID_COLOR = '#ffffff'

const groupOf = ({ name, fn }: Filter): string => {
	if (name in SHAPES) return 'Shapes'
	const module = name.includes('.') ? name.slice(0, name.indexOf('.')) : null
	if (module === 'path') return 'Path'
	if (module !== null) return MODULES[module] ?? 'Other'
	const returned = fn.returnType?.typeName
	return returned === 'number' || returned === 'boolean'
		? 'Math'
		: returned === 'string'
			? 'Text'
			: returned === 'vector'
				? 'List'
				: 'Other'
}

const rankOfGroup = (group: string): number => {
	const at = (GROUPS as readonly string[]).indexOf(group)
	return at < 0 ? GROUPS.length : at
}

/** What a program can see that it says itself, or else has been given, nearest first. */
function closuresIn(root: Program, env: Env): readonly (readonly [string, GlispClosure, boolean])[] {
	const found = new Map<string, readonly [string, GlispClosure, boolean]>()
	const program = pushLetFrame(root, env)
	for (let frame: Env = program; frame !== null; frame = frame.parent) {
		for (const [name, { ast, env: bound }] of frame.bindings ?? []) {
			if (found.has(name) || ast.kind === 'host') continue
			const { value } = evaluate(ast, bound)
			if (isGlispClosure(value)) found.set(name, [name, value, frame === program])
		}
	}
	return [...found.values()]
}

/** A place, as two numbers that are not said to be anything else, such as a size. */
const isPlace = (type: ReturnType<typeof resolveTypeSlot>): boolean => {
	if (type?.shape.kind !== 'tuple' || !type.fits([0, 0])) return false
	const said = type.meta?.get('name')
	return said === undefined || (said.kind === 'lit' && said.value === 'point')
}

/**
 * `call` of `fn`, going through `at` by what it is not given: the first place is `at`, and each
 * line goes through it, across and then up, for two of them to cross there.
 */
function placedAt(call: CallAST, fn: TypedHostFn, at: Vec, given: ReadonlyMap<number, string>, env: Env): CallAST {
	const [x, y] = at
	let placed = false
	let lines = 0
	const args = call.args.map((arg, j) => {
		const type = fn.paramTypes[j]
		if (type === undefined) return arg
		if (drawOf(type) === 'line') {
			const across = lines++ % 2 === 0
			return given.has(j) ? arg : parse(`(line.${across ? 'horizontal' : 'vertical'} [${x} ${y}])`)
		}
		if (given.has(j) || placed || !isPlace(unwrapLazy(type))) return arg
		placed = true
		return toAst(at, env)
	})
	return new CallAST(call.head, args, call.kwargs)
}

const valueAt = (root: AST, env: Env, path: string): unknown => {
	const worked = workedOut(root, env, path)
	if (worked !== null) return worked.value
	const slot = reach(root, env, path)?.chain.at(-1)
	return slot === undefined ? undefined : evaluate(slot.ast, slot.env).value
}

/**
 * The place at `path`, if it is worked out from a row rather than written, as the other corners of a
 * rect are: where it is, and how it is worked out, as code. Null if `path` is not one.
 */
function workedOut(root: AST, env: Env, path: string): { value: Vec; place: Place; inside: string } | null {
	const at = workedOutAt(path)
	const grip = at && gripAt(root, env, at.row)
	const handle = grip?.handles.find(({ name, code, at: where }) => name === at!.name && code !== undefined && where !== undefined)
	if (!at || !grip || !handle) return null
	const inside = grip.within === undefined ? at.row : `${at.row}/${grip.within}`
	return { value: handle.at!, place: placeOf(handle.code!, inside), inside }
}

/** `root`, with what is at `source` referring to what is at `of`: a row, or a place worked out from one, as it is worked out. */
function referredTo(root: AST, env: Env, source: string, of: string): AST | null {
	const worked = workedOut(root, env, of)
	return worked === null ? referenceAt(root, env, source, of) : writtenAt(root, env, source, worked.place.ast, worked.place.parts)
}

/**
 * `root`, with the place at `into`, worked out from its row, coming to what `call` makes of what is
 * at each path of `given`: by what its row says that only it goes by, and none of those, each way it
 * is not that already. Null if what its row says cannot come to that, as a rect cannot be turned.
 */
function withCallOnto(root: Program, env: Env, into: string, call: AST, given: ReadonlyMap<number, string>): Program | null {
	const target = workedOut(root, env, into)
	if (target === null || !(call instanceof CallAST)) return null
	const parts = new Map<string, string>()
	const args = call.args.map((arg, i) => {
		const of = given.get(i)
		if (of === undefined) return arg
		const worked = workedOut(root, env, of)
		if (worked !== null) {
			for (const [name, path] of worked.place.parts) parts.set(name, path)
			return worked.place.ast
		}
		const name = `__given${i}`
		parts.set(name, of)
		return new SymAST(name)
	})
	const whole = new CallAST(call.head, args, call.kwargs)
	const code: Place = { ast: new VecAST([new CallAST(new SymAST('first'), [whole]), new CallAST(new SymAST('last'), [whole])]), parts }
	const at = whereIs(root, env, code)
	if (at === null) return null
	// What what it comes to goes by is not to be changed for it, which would go round in a circle.
	const relative = (path: string): string | null => (path.startsWith(`${target.inside}/`) ? path.slice(target.inside.length + 1) : null)
	const goneBy = new Set([...parts.values()].flatMap(path => relative(path) ?? []))
	const isWritten = (path: string): boolean => {
		const node = reach(root, env, `${target.inside}/${path}`)?.chain.at(-1)?.ast
		const bare = node?.kind === 'meta' ? node.expr : node
		return bare?.kind === 'lit'
	}
	const pick = (paths: readonly string[]): string | undefined =>
		paths.find(path => isWritten(path) && ![...goneBy].some(by => by === path || by.startsWith(`${path}/`) || path.startsWith(`${by}/`)))
	const next = attached(root, env, target.inside, target.place, { at, target: null, label: '', code }, pick)
	return isProgram(next) ? next : null
}
const isVec = (value: unknown): value is Vec => Array.isArray(value) && value.length === 2 && value.every(n => typeof n === 'number')
const written = (n: number): string => String(Math.round(n * 100) / 100)

/** The line through `p` and `q`, as it is written. */
const lineThrough = (p: readonly [number, number], q: readonly [number, number]): AST =>
	parse(`(line.fromPoints [${written(p[0])} ${written(p[1])}] [${written(q[0])} ${written(q[1])}])`)

/** `call`, with `arg` for its argument at `at`. */
const withArgument = (call: CallAST, at: number, arg: AST): CallAST =>
	new CallAST(call.head, call.args.map((each, i) => (i === at ? arg : each)), call.kwargs)

/**
 * `call`, going into `into`, with what it is not given said so that it comes to where `into`
 * already is: what is across a line from one point to another is so across the line halfway
 * between them, square to the way from one to the other. Then neither moves, and either can.
 */
function keepingWhereItIs(name: string, call: AST, root: AST, env: Env, given: ReadonlyMap<number, string>, into: string): AST {
	if (!(call instanceof CallAST) || !given.has(0) || given.has(1)) return call
	const [from, to] = [valueAt(root, env, given.get(0)!), valueAt(root, env, into)]
	if (!isVec(from) || !isVec(to)) return call
	// What is offset from one point to another is as far from it as the other is now.
	if (name === 'vec2.offset') return withArgument(call, 1, parse(`[${written(to[0] - from[0])} ${written(to[1] - from[1])}]`))
	if (name !== 'vec2.reflect' || (from[0] === to[0] && from[1] === to[1])) return call
	const [mx, my] = [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2]
	// Square to the way across, as long as that is, half of it each way from halfway.
	const [px, py] = [-(to[1] - from[1]) / 2, (to[0] - from[0]) / 2]
	return withArgument(call, 1, lineThrough([mx - px, my - py], [mx + px, my + py]))
}

/**
 * Of four places selected for what takes a place and a line to come to a place, as a reflection
 * does: the last selected is what it comes to, and of the other three, the one that comes nearest
 * to that, with the line through the other two, is what it is of, whichever order they were in.
 * Null if that is not what is selected.
 */
function placeAndLineOf(
	root: AST,
	env: Env,
	fn: TypedHostFn,
	selected: readonly string[]
): { input: string; through: readonly [string, string]; into: string } | null {
	const [first, second] = fn.paramTypes
	if (selected.length !== 4 || first === undefined || second === undefined) return null
	if (drawOf(first) !== 'point' || drawOf(second) !== 'line' || drawOf(fn.returnType) !== 'point') return null
	const values = selected.map(path => valueAt(root, env, path))
	if (!values.every(isVec)) return null
	const target = values[3] as Vec
	let best: { input: string; through: readonly [string, string]; away: number } | null = null
	for (const i of [0, 1, 2]) {
		const [j, k] = [0, 1, 2].filter(n => n !== i) as [number, number]
		const [p, q] = [values[j] as Vec, values[k] as Vec]
		if (p[0] === q[0] && p[1] === q[1]) continue
		const came = fn(values[i], [p, [q[0] - p[0], q[1] - p[1]]])
		if (!isVec(came)) continue
		const away = Math.hypot(came[0] - target[0], came[1] - target[1])
		if (best === null || away < best.away) best = { input: selected[i]!, through: [selected[j]!, selected[k]!], away }
	}
	return best === null ? null : { input: best.input, through: best.through, into: selected[3]! }
}

/** How far from what is wrapped in a reflection what it is the image of is put, to be seen apart from it. */
const APART = 100

/**
 * `root` with what was just wrapped at `path` in a reflection still where it was, `was`, as the image
 * of a point put apart from it, across the line halfway between them: the point is what it came to,
 * and what it is of can be moved, as what is across a line from two points is.
 */
function keptAsImage(root: AST, env: Env, path: string, name: string, was: unknown): AST {
	if (name !== 'vec2.reflect' || !isVec(was)) return root
	const node = reach(root, env, path)?.chain.at(-1)?.ast
	const call = node && withoutMeta(node)
	if (!(call instanceof CallAST) || call.args.length < 2) return root
	const [x, y] = was
	const from = parse(`[${written(x - APART)} ${written(y)}]`)
	const middle = x - APART / 2
	const line = lineThrough([middle, y - APART / 2], [middle, y + APART / 2])
	return inPlace(root, env, path, withArgument(withArgument(call, 0, from), 1, line)) ?? root
}

/** A call of a function the program has, starting where it says it is, or else as it would. */
function callOfClosure(name: string, closure: GlispClosure, env: Env, at: Vec): CallAST {
	const given = closure.ast.params.filter(({ optional, variadic }) => !optional && !variadic)
	// Each place after the first is further across, for what goes from one to another to be seen.
	let places = 0
	return new CallAST(
		new SymAST(name),
		given.map(({ type }) => {
			const resolved = resolveTypeSlot(type, closure.capturedEnv)
			return isPlace(resolved) ? toAst([at[0] + APART * places++, at[1]], env) : defaultFor(resolved, env)
		})
	)
}

/** What is drawn as a row of its own, there to see by and to refer to, rather than as a shape. */
const GUIDE_DRAWS: ReadonlySet<string> = new Set(['point', 'line', 'ray', 'frame', 'matrix'])

/**
 * How what `filter` gives is drawn, by what its type says: `path` for a shape, or one of
 * `GUIDE_DRAWS`, or null if it is nothing to add to a canvas as it is. What does not say is
 * known by what it comes to, which is only as good as what it starts as.
 */
function drawnBy(filter: Filter, root: Program, env: Env): string | null {
	const type = filter.fn.returnType
	const draw = drawOf(type)
	if (draw !== null) return draw === 'path' || GUIDE_DRAWS.has(draw) ? draw : null
	// Several things that are drawn, as places scattered are, are drawn as much as one is.
	const many = drawnAs(type)
	if (many !== null) return many
	if (type?.typeName !== '_') return null
	// What does not say is known by what a call of it would be, where that can be told without running
	// it: several things drawn, as a sketch is, are drawn as much as one is.
	const within = pushLetFrame(root, env)
	const call = callOf(filter, [], env)
	const told = drawnAs(infer(call, within))
	if (told !== null) return told
	const { value } = evaluate(call, within)
	return isPath(value) || isStyled(value) ? 'path' : null
}

/** How what is of `type` is drawn: as its type says, or as a shape if it is only made of what is drawn. */
function drawnAs(type: TypeValue | null): string | null {
	const draw = drawOf(type)
	if (draw !== null) return draw === 'path' || GUIDE_DRAWS.has(draw) ? draw : null
	if (type === null) return null
	const { shape } = unwrapLazy(type)
	const parts = shape.kind === 'tuple' ? [...shape.elements, ...(shape.rest ? [shape.rest] : [])] : shape.kind === 'vector' ? [shape.element] : []
	return parts.length > 0 && parts.every(part => drawnAs(part) !== null) ? 'path' : null
}

/** What else `filter` is known as, to say of what is listed for it, if it is known as anything. */
const known = ({ aliases }: Filter): Pick<Addable, 'aliases'> => (aliases === undefined ? {} : { aliases })

/**
 * All that can be called from `root` in `env` that gives something drawn, by group, in the
 * order each is said: for on a canvas, that is what there is to add.
 */
export function addablesIn(root: Program, env: Env): readonly Addable[] {
	const own = functionsOfProgram(root, env)
	const seen = new Set(own.map(({ name }) => name))
	const mine = own.flatMap((filter): Addable[] => {
		const draw = drawnBy(filter, root, env)
		if (draw === null) return []
		return [{ name: filter.name, label: filter.label, ...known(filter), group: 'Project', ...(draw === 'path' ? {} : { alone: true }) }]
	})
	// Whatever the program can see that gives something drawn, by what it says it gives.
	const found = functionsIn(env)
		.filter(filter => !seen.has(filter.name))
		.flatMap(filter => {
			const draw = drawnBy(filter, root, env)
			return draw === null ? [] : [{ filter, draw }]
		})
	const given = found
		.filter(({ draw }) => draw === 'path')
		.map(({ filter }): Addable => {
			const group = groupOf(filter)
			return { name: filter.name, label: filter.label, ...known(filter), group, ...(group === 'Shapes' ? {} : { quiet: true }) }
		})
	// What is said of how some are put down comes first, in that order, then the rest as found.
	const ofGuides = new Map(found.filter(({ draw }) => draw !== 'path').map(({ filter }) => [filter.name, filter]))
	const guides = [
		...Object.keys(GUIDES).filter(name => !seen.has(name) && (ofGuides.has(name) || !functionsIn(env).some(f => f.name === name))),
		...[...ofGuides.keys()].filter(name => !(name in GUIDES)),
	].map((name): Addable => {
		const filter = ofGuides.get(name)
		return { name, label: GUIDES[name]?.label ?? filter!.label, ...(filter ? known(filter) : {}), group: 'Guides', alone: true }
	})
	const ofCanvas = OF_CANVAS.filter(({ name }) => !seen.has(name))
	return [...mine, ...given, ...guides, ...ofCanvas]
		.map((item, i) => [item, i] as const)
		.sort(([a, i], [b, j]) => rankOfGroup(a.group) - rankOfGroup(b.group) || i - j)
		.map(([item]) => item)
}

/**
 * Of `items`, those that have to do with what is selected: what takes something of the kind that one
 * of those is, or gives it, as an offset of a path has nothing to do with a point. What does not say
 * what it takes or gives may be of any kind, and what is of the canvas is of no function. With
 * nothing selected, all of them.
 */
export function concerning(root: Program, env: Env, items: readonly Addable[], selected: readonly string[]): readonly Addable[] {
	// What is drawn with a style is also the path it is drawn of, which is what goes around it takes.
	const values = selected.flatMap(path => {
		const value = valueAt(root, env, path)
		return value === undefined ? [] : isStyled(value) ? [value, value.path] : [value]
	})
	if (values.length === 0) return items
	const ofCanvas = new Set(OF_CANVAS.map(({ name }) => name))
	const own = functionsOfProgram(root, env)
	const fns = new Map([...functionsIn(env), ...own].map(({ name, fn }) => [name, fn]))
	const isOf = (type: TypeValue | undefined): boolean =>
		type !== undefined && (type.typeName === '_' || type.shape.kind === 'var' || (says(type) && values.some(value => type.fits(value))))
	return items.filter(({ name }) => {
		const fn = own.some(other => other.name === name) || !ofCanvas.has(name) ? fns.get(name) : undefined
		if (fn !== undefined) return [...fn.paramTypes, fn.variadicTail, fn.returnType].some(isOf)
		// What is put down by its places, and is no function, takes a place.
		const guide = GUIDES[name]
		return guide === undefined || ((guide.places ?? 0) > 0 && values.some(isVec))
	})
}

/** How well `query` goes with something, lower being better, or null if it does not. */
function fit({ label, name, aliases = [] }: Pick<Addable, 'label' | 'name' | 'aliases'>, query: string): number | null {
	const said = label.toLowerCase()
	const written = name.toLowerCase()
	const also = aliases.map(alias => alias.toLowerCase())
	if (said.startsWith(query)) return 0
	if (written.slice(written.lastIndexOf('.') + 1).startsWith(query)) return 1
	// What else it is known as finds it as its name does, as `union` is `unite`.
	if (also.some(alias => alias.startsWith(query))) return 1
	if (said.split(/\s+/).some(word => word.startsWith(query))) return 2
	if (also.some(alias => alias.split(/\s+/).some(word => word.startsWith(query)))) return 2
	if (said.includes(query) || written.includes(query)) return 3
	if (also.some(alias => alias.includes(query))) return 3
	// In order, with others between, as `rr` is a round rectangle.
	let at = 0
	for (const letter of written) if (letter === query[at]) at++
	return at === query.length ? 4 : null
}

/**
 * Of `items`, those that go with `query`, the best first, with what is drawn before what
 * is not, of those alike. With nothing asked, what is not quiet, as it is.
 */
export function matching<T extends Pick<Addable, 'label' | 'name' | 'aliases' | 'quiet'>>(
	items: readonly T[],
	query: string
): readonly T[] {
	const asked = query.trim().toLowerCase()
	if (asked === '') return items.filter(({ quiet }) => !quiet)
	return items
		.flatMap((item, i) => {
			const rank = fit(item, asked)
			return rank === null ? [] : [{ item, rank, i }]
		})
		.sort((a, b) => a.rank - b.rank || Number(a.item.quiet ?? false) - Number(b.item.quiet ?? false) || a.i - b.i)
		.map(({ item }) => item)
}

/** What a row is called, which is what comes last in what it is, as far as that can be a name. */
const stemOf = (name: string): string =>
	name.slice(name.lastIndexOf('.') + 1).replace(/[^a-zA-Z0-9]/g, '') || 'value'

/**
 * `root` with `name` added in front of all that is there, around `at` if it is a shape. A guide
 * that goes through places goes through the points at `selected`, which it refers to, as far as
 * there are any.
 */
export function withAdded(
	root: Program,
	env: Env,
	name: string,
	[x, y]: Vec,
	selected: readonly string[] = []
): { ast: Program; row: string; into?: true; /** It is as it is to be: with no style of its own, and on no artboard. */ whole?: true } | null {
	const closure = closuresIn(root, env).find(([other]) => other === name)?.[1]
	if (closure === undefined) {
		if (name === 'artboard') {
			const [width, height] = sizeOf(presetNamed(SHAPE_ATTRIBUTES.artboardPreset), SHAPE_ATTRIBUTES.artboardLandscape)
			const called = nameForArtboard(root)
			const row = `binding:${called}`
			const added = withArtboardAdded(root, called, [Math.round(x - width / 2), Math.round(y - height / 2)], [width, height])
			// What is on the canvas and on no artboard is on it from then on, as it is when one is drawn.
			const loose = canvasLayersOf(added, env).filter(other => other !== row)
			const takenIn = withLayersTakenIn(added, env, loose, row)
			return { ast: isProgram(takenIn) ? takenIn : added, row, whole: true }
		}
		if (name === 'solid') return withSolidAdded(root, SOLID_COLOR)
		if (name === 'graphPaper') return withGraphPaperAdded(root, env)
		if (name === 'axes') return withAxesAdded(root, env)
	}
	const filter = closure === undefined ? functionsIn(env).find(other => other.name === name) : undefined
	const guide = closure === undefined ? GUIDES[name] : undefined
	if (closure === undefined && filter === undefined && guide === undefined) return null
	// What is selected goes in what it fits, as it is referred to there.
	const { given, into } =
		filter !== undefined
			? selectionFor(root, env, filter.fn, selected)
			: { given: new Map(pointsSelected(root, env, selected).slice(0, guide?.places ?? 0).entries()), into: null }
	// Four places, for what takes a place and a line: one is what it is of, and two say the line.
	const four = filter !== undefined && into === null ? placeAndLineOf(root, env, filter.fn, selected) : null
	if (four !== null) {
		const [p, q] = four.through.map(path => valueAt(root, env, path) as Vec) as [Vec, Vec]
		const call = withArgument(callOf(filter!, [], env) as CallAST, 1, lineThrough(p, q))
		let next: AST | null = withCallInto(root, env, four.into, call, new Map([[0, four.input]]))
		for (const [i, of] of four.through.entries()) next = next && referredTo(next, env, `${four.into}/arg1/arg${i}`, of)
		return isProgram(next) && errorsOf(next, env) <= errorsOf(root, env) ? { ast: next, row: four.into, into: true } : null
	}
	const shape = SHAPES[name] ?? STARTS_AROUND[name]
	// A guide that nothing says how to put down goes through where it was asked for, by its first place.
	const placed = (call: CallAST): CallAST =>
		filter !== undefined && GUIDE_DRAWS.has(drawOf(filter.fn.returnType) ?? '') ? placedAt(call, filter.fn, [x, y], given, env) : call
	const call: AST =
		closure !== undefined
			? callOfClosure(name, closure, env, [x, y])
			: guide !== undefined
				? parse(guide.code(x, y, given.size))
				: shape
					? parse(`(${name} ${shape(x, y)})`)
					: withRoomFor(placed(callOf(filter!, [], env)), given)
	if (into !== null) {
		const kept = keepingWhereItIs(name, call, root, env, given, into)
		const next = workedOutAt(into) !== null ? withCallOnto(root, env, into, kept, given) : withCallInto(root, env, into, kept, given)
		return next === null ? null : { ast: next, row: into, into: true }
	}
	const called = freeName(root, guide?.stem ?? stemOf(name))
	return { ast: withReferences(withLayerAdded(root, called, call) as Program, env, `binding:${called}`, given), row: `binding:${called}` }
}

/** `call`, with nothing yet at each argument that `given` is to go in, past what it has. */
function withRoomFor(call: CallAST, given: ReadonlyMap<number, string>): CallAST {
	const most = Math.max(-1, ...given.keys())
	if (most < call.args.length) return call
	const room = Array.from({ length: most + 1 - call.args.length }, () => parse('()'))
	return new CallAST(call.head, [...call.args, ...room], call.kwargs)
}

/** Something that can go in a place that wants a value: a function, or what is already there to refer to. */
export interface Filler extends Addable {
	readonly value?: boolean
	/** Whether it is what a type has of its own, written as `Type.name`, rather than what a name is. */
	readonly of?: boolean
}

/** Whether something is of the same kind as what is there, where nothing says what is wanted. */
const isLike = (current: unknown, value: unknown): boolean =>
	Array.isArray(current)
		? Array.isArray(value) && value.length === current.length
		: typeof value === typeof current && value !== undefined && value !== null

/** Whether what is of this type goes in a place, by what that wants or else what it has. */
function goesIn(wanted: TypeValue | null, current: unknown, type: TypeValue): boolean {
	if (wanted === null) return isLike(current, unwrapLazy(type).default)
	if (wanted.typeName === '_') return true
	// What says nothing of what it gives could be anything, which is no reason to list it.
	return type.typeName !== '_' && comesTo(type, wanted)
}

/** Whether what is of `type` fits `wanted`, or comes to the nearest of it, as a number does to one not below nothing. */
function comesTo(type: TypeValue, wanted: TypeValue): boolean {
	if (typeFits(type, wanted)) return true
	const taking = unwrapLazy(wanted)
	return taking.nearest !== undefined && taking.shape.kind === 'refine' && comesTo(type, taking.shape.base)
}

/** How many errors there are in the program, for what would make more to be left out. */
const errorsIn = (ast: AST, env: Env): number =>
	check(ast, env).filter(({ level }) => level === 'error').length

const inPlace = (root: AST, env: Env, path: string, next: AST): AST | null => {
	const chain = reach(root, env, path)?.chain
	const slot = chain?.at(-1)
	if (!chain || !slot) return null
	const { ast } = slot
	return withParent(chain, slot.replace(ast.kind === 'meta' ? new MetaAST(ast.metadata, next) : next))
}

/**
 * What can go at `path`, which is two things that are not told apart by what is asked for:
 * what is there to refer to, in place of what is there, then what takes what is there and
 * gives what will do, then what gives that of itself.
 */
export function fillersAt(root: Program, env: Env, path: string): readonly Filler[] {
	// A step of a pipe is a function of what has come to it, whatever else would fit a place.
	const steps = stepsAt(root, env, path)
	if (steps !== null) {
		return steps
			.map((filter): Filler => ({ name: filter.name, label: filter.label, ...known(filter), group: filter.own ? 'Project' : groupOf(filter) }))
			.map((item, i) => [item, i] as const)
			.sort(([a, i], [b, j]) => rankOfGroup(a.group) - rankOfGroup(b.group) || i - j)
			.map(([item]) => item)
	}
	const slot = reach(root, env, path)?.chain.at(-1)
	if (slot === undefined) return []
	const { expected, ast } = slot
	const current = evaluate(ast, slot.env).value
	const before = errorsIn(root, env)
	const seen = new Set<string>()
	const values: Filler[] = []
	// What is wanted there, past that it may be left out, which is what a value is near to or far from.
	const meant = expected === null ? null : isOmittable(expected) ? withoutUnit(expected) : expected
	const far = new Map<string, number>()
	// All that can be seen from there, the nearest first: what a block it is in names, what a function
	// it is in is given, what the program names, and then what a host gave.
	for (let frame: Env = slot.env; frame !== null; frame = frame.parent) {
		// What a host gave that is not a function is a type or a constant, of which only some will do.
		for (const [name, { ast: bound, env: at, type: declared }] of frame.bindings ?? []) {
			// What is named there is not what it is to refer to, whichever block names it.
			if (seen.has(name) || bound === ast || bound === withoutMeta(ast)) continue
			seen.add(name)
			// What a function is given is not known where it is written: it is one of what it says it takes.
			const given = isTypeValue(declared) ? declared : null
			const value = given === null ? evaluate(bound, at).value : unwrapLazy(given).default
			if (value === undefined || value === null || value === UNIT || isGlispClosure(value) || isTypedHostFn(value) || isTypeValue(value)) continue
			if (expected === null ? !isLike(current, value) : !expected.fits(value)) continue
			const next = inPlace(root, env, path, new SymAST(name))
			if (next === null || errorsIn(next, env) > before) continue
			// Coming back to itself is only found in working it out, where it is.
			const there = reach(next, env, path)?.chain.at(-1)
			if (there === undefined || evaluate(there.ast, there.env).diagnostics.some(({ level }) => level === 'error')) continue
			values.push({ name, label: name, group: 'Values', value: true })
			const type = meant === null ? null : (given ?? infer(bound, at))
			if (type !== null && meant !== null) far.set(name, distanceBetween(type, meant))
		}
	}
	// What the type that is wanted has of its own that is one of it, as a field has the one that moves
	// nothing: written as what it is of the type.
	const typeName = meant === null ? null : textOf(meant.meta?.get('name'))
	for (const [key, value] of Object.entries((typeName !== null && meant?.members) || {})) {
		const name = `${typeName}.${key}`
		if (isTypedHostFn(value) || isTypeValue(value) || !meant!.fits(value)) continue
		const next = inPlace(root, env, path, parse(name))
		if (next === null || errorsIn(next, env) > before) continue
		values.push({ name, label: name, group: 'Values', value: true, of: true })
		far.set(name, 0)
	}
	// What means what is wanted comes first, then what means less than that, the nearest first, and
	// last what means something else: among those as near as each other, as they were found.
	const farOf = (name: string): number => far.get(name) ?? Infinity
	values.sort((a, b) => farOf(a.name) - farOf(b.name))
	const own = functionsOfProgram(root, env)
	const taken = new Set(own.map(({ name }) => name))
	const wrapping = new Set(filtersFor([current], env, own).map(({ name }) => name))
	const functions = [...own, ...functionsIn(env).filter(({ name }) => !taken.has(name))]
		// What is of numbers or of vectors is of what is wanted here, or else of what is here
		.map(filter => ({ ...filter, fn: facedFor(filter.fn, Array.isArray(meant?.default) ? meant.default : current) }))
		.filter(({ fn }) => fn.returnType !== undefined && goesIn(expected, current, fn.returnType))
		.map(
			(filter): Filler => ({
				name: filter.name,
				label: filter.label,
				...known(filter),
				group: wrapping.has(filter.name) ? 'Wrap' : taken.has(filter.name) ? 'Project' : groupOf(filter),
			})
		)
		.map((item, i) => [item, i] as const)
		.sort(([a, i], [b, j]) => rankOfGroup(a.group) - rankOfGroup(b.group) || i - j)
		.map(([item]) => item)
	return [...values, ...functions]
}

/**
 * `root` with `filler` at `path`. A function that takes what was there takes it, and it goes
 * on being there. Otherwise, it starts as it would, around `at` if it is a shape.
 */
export function withFilled(root: Program, env: Env, path: string, filler: Filler, [x, y]: Vec): AST | null {
	if (isPipeStepAt(root, env, path)) return withStep(root, env, path, filler.name)
	// What a type has of its own is written as that of it, which is not a name by itself.
	if (filler.value) return inPlace(root, env, path, filler.of ? parse(filler.name) : new SymAST(filler.name))
	const own = functionsOfProgram(root, env).find(({ name }) => name === filler.name)
	const filter = own ?? functionsIn(env).find(({ name }) => name === filler.name)
	if (filter === undefined) return null
	const slot = reach(root, env, path)?.chain.at(-1)
	if (slot === undefined) return null
	const current = evaluate(slot.ast, slot.env).value
	if (filtersFor([current], env, [filter]).some(({ name }) => name === filter.name)) {
		const wrapped = wrappedAt(root, env, path, filter)
		return wrapped === null ? null : keptAsImage(wrapped, env, path, filter.name, current)
	}
	const shape = SHAPES[filter.name]
	const call: AST = shape ? parse(`(${filter.name} ${shape(x, y)})`) : callOf(filter, [], env)
	return inPlace(root, env, path, call)
}

/**
 * `root` with the number written as `source` at `path`, if a number is wanted there and that is
 * how one is written. Null otherwise, as what else is typed is asked for by name.
 */
export function withNumberTyped(root: Program, env: Env, path: string, source: string): AST | null {
	const slot = reach(root, env, path)?.chain.at(-1)
	if (slot === undefined) return null
	let typed: AST
	try {
		typed = parse(source.trim())
	} catch {
		return null
	}
	const value = typed.kind === 'lit' ? typed.value : null
	if (typeof value !== 'number' || !Number.isFinite(value)) return null
	const { expected } = slot
	const meant = expected === null ? null : isOmittable(expected) ? withoutUnit(expected) : expected
	// A whole number is wanted of some, which what is typed comes to the nearest of.
	const wanted = meant === null ? typeof evaluate(slot.ast, slot.env).value === 'number' : meant.fits(value) || meant.fits(Math.round(value))
	if (!wanted) return null
	// What a type says a number is between, it is not typed outside of.
	const bound = (key: string): number | null => {
		const said = meant?.meta?.get(key)
		return said?.kind === 'lit' && typeof said.value === 'number' ? said.value : null
	}
	const [min, max] = [bound('min'), bound('max')]
	if ((min !== null && value < min) || (max !== null && value > max)) return null
	const next = inPlace(root, env, path, typed)
	return next === null || errorsIn(next, env) > errorsIn(root, env) ? null : next
}

/** What a node starts as that is no call: a value, to go on from. */
const NODE_VALUES: Readonly<Record<string, { readonly label: string; readonly code: string; readonly aliases?: readonly string[] }>> = {
	number: { label: 'Number', code: '0' },
	// With nothing in it, to have what it holds wired into it, one at a time.
	vector: { label: 'Vector', code: '[]' },
	text: { label: 'Text', code: '""' },
	boolean: { label: 'Boolean', code: 'true' },
	// What a canvas has by itself, as it has them among what it draws: a place, and what moves things.
	point: { label: 'Point', code: '^point [0 0]' },
	matrix: { label: 'Matrix', code: '(mat2d.trs [0 0])' },
	// When something happens, to fire what there is to do: a key or a button, said by pressing it,
	// or time going by.
	press: { label: 'Press', code: '(emitter.press "")', aliases: ['emitter', 'key', 'hotkey', 'shortcut', 'button', 'gamepad', 'trigger'] },
	interval: { label: 'Interval', code: '(emitter.interval 1000)', aliases: ['emitter', 'every', 'repeat', 'tick', 'clock', 'trigger'] },
	timer: { label: 'Timer', code: '(emitter.timer 1000)', aliases: ['emitter', 'after', 'once', 'wait', 'trigger'] },
}
const VALUE = 'value:'

/**
 * All that a node of a block can be: a value, or anything `root` can see that can be called,
 * whatever it gives, as a node is not only what is drawn.
 */
export function nodesIn(root: Program, env: Env): readonly Addable[] {
	const own = functionsOfProgram(root, env)
	const taken = new Set(own.map(({ name }) => name))
	return [
		// Each as its row is when it is there: by the icon of its type, worked out from what it starts as.
		...Object.entries(NODE_VALUES).map(([name, { label, code, aliases }]): Addable => {
			const icon = iconOf(parse(code), env)
			return { name: `${VALUE}${name}`, label, group: 'Values', ...(icon === null ? {} : { icon }), ...(aliases ? { aliases } : {}) }
		}),
		...own.map((filter): Addable => ({ name: filter.name, label: filter.label, ...known(filter), group: 'Project' })),
		...functionsIn(env)
			.filter(({ name }) => !taken.has(name))
			// With what else it is known as, which `+` is found by as `add` or `sum`.
			.map((filter): Addable => ({ name: filter.name, label: filter.label, ...known(filter), group: groupOf(filter) })),
	]
		.map((item, i) => [item, i] as const)
		// A value first, wherever values are among what is added to the canvas.
		.sort(([a, i], [b, j]) => rankAsNode(a.group) - rankAsNode(b.group) || i - j)
		.map(([item]) => item)
}

/**
 * The argument of the call `ast`, to `fn`, that `probe` can go in with nothing more being wrong
 * than was: one of those written, or one more after them where it takes any number. It is found by
 * checking the call with it there, and not by reading what the function says it takes, so that one
 * that takes many kinds, as `+` adds numbers and vectors alike, takes each of them. -1 if none.
 */
function argTaking(ast: AST, fn: Filter['fn'], probe: AST, at: Env): number {
	if (!(ast instanceof CallAST)) return -1
	const before = errorsOf(ast, at)
	for (const slot of viewOf(ast, at).slots) {
		const written = /^arg(\d+)$/.exec(slot.key)
		if (written !== null && !slot.absent && errorsOf(slot.replace(probe), at) <= before) return Number(written[1])
	}
	if (fn.variadicTail === undefined) return -1
	return errorsOf(new CallAST(ast.head, [...ast.args, probe], ast.kwargs), at) <= before ? ast.args.length : -1
}

/**
 * The nodes that what `probe` is, as it is written where `at` sees it, can go into: each with the
 * argument it goes in. All that takes anything, in its first, with nothing to go by.
 */
export function nodesTaking(root: Program, env: Env, probe: AST | null, at: Env = env): readonly (Addable & { readonly arg: number })[] {
	const fns = new Map([...functionsIn(env), ...functionsOfProgram(root, env)].map(filter => [filter.name, filter]))
	return nodesIn(root, env).flatMap(item => {
		const filter = fns.get(item.name)
		if (filter === undefined || (filter.fn.paramTypes.length === 0 && filter.fn.variadicTail === undefined)) return []
		if (probe === null) return [{ ...item, arg: 0 }]
		const arg = argTaking(callOf(filter, [], env), filter.fn, probe, at)
		return arg < 0 ? [] : [{ ...item, arg }]
	})
}

/** Whether one is a kind of the other, either way: a number can go where a length is wanted, and is held to it there. */
const alike = (a: TypeValue, b: TypeValue): boolean => typeFits(a, b) || typeFits(b, a)

/**
 * Whether what `filter` gives could be of `type`: it says it gives that, or gives whatever it is
 * given, which rules nothing out. One that is several functions under a name, as `+` is of numbers
 * and of vectors, is asked what it gives when given one of `type`.
 */
function mayGive(filter: Filter, type: TypeValue, env: Env): boolean {
	const { fn } = filter
	if (!says(fn.returnType) || fn.returnType.shape.kind === 'var') return true
	if (alike(fn.returnType, type)) return true
	if (fn.signature === undefined || !printType(fn.signature).startsWith('(overload ')) return false
	const call = callOf(filter, [], env)
	const given = infer(new CallAST(call.head, [defaultFor(type, env)], call.kwargs), env)
	return given !== null && says(given) && alike(given, type)
}

/**
 * The nodes that can go into an input that wants `type`: a value of it, or what gives one. All
 * there is, if what it wants is not known.
 */
export function nodesGiving(root: Program, env: Env, type: TypeValue | null): readonly Addable[] {
	const all = nodesIn(root, env)
	if (type === null || !says(type)) return all
	const fns = new Map([...functionsIn(env), ...functionsOfProgram(root, env)].map(filter => [filter.name, filter]))
	return all.filter(item => {
		if (item.name.startsWith(VALUE)) {
			const given = infer(parse(NODE_VALUES[item.name.slice(VALUE.length)]!.code), env)
			return given !== null && alike(given, type)
		}
		const filter = fns.get(item.name)
		return filter !== undefined && mayGive(filter, type, env)
	})
}

/**
 * The nodes that can go on a wire that carries `type`, which comes from what `probe` is where `at`
 * sees it: what takes it and gives one of the same, each with the argument that the wire comes into.
 */
export function nodesOnWire(root: Program, env: Env, type: TypeValue, probe: AST | null = null, at: Env = env): readonly (Addable & { readonly arg: number })[] {
	const giving = new Set(nodesGiving(root, env, type).map(({ name }) => name))
	// Anything that goes along a wire can be put in a vector, of which it is then the first, whatever
	// that wire goes into: as what is made of one of a thing so often comes to be made of several.
	const vector = nodesIn(root, env).find(({ name }) => name === `${VALUE}vector`)
	return [
		...nodesTaking(root, env, probe, at).filter(({ name }) => giving.has(name) && !name.startsWith(VALUE)),
		...(vector === undefined ? [] : [{ ...vector, aliases: ['list', 'array', 'several'], arg: 0 }]),
	]
}

const rankAsNode = (group: string): number => (group === 'Values' ? -1 : rankOfGroup(group))

/** What the node `name` of `nodesIn` starts as, and what to call it by. */
export function nodeOf(root: Program, env: Env, name: string): { readonly ast: AST; readonly stem: string } | null {
	if (name.startsWith(VALUE)) {
		const kind = name.slice(VALUE.length)
		const value = NODE_VALUES[kind]
		return value === undefined ? null : { ast: parse(value.code), stem: kind }
	}
	const filter = [...functionsOfProgram(root, env), ...functionsIn(env)].find(other => other.name === name)
	return filter === undefined ? null : { ast: callOf(filter, [], env), stem: stemOf(name) }
}
