/**
 * What a canvas adds to the language: `path`, from pave, and `vec2`, `point` and
 * `mat2d`, from linearly. Types have members, so that `path` is what a path is as
 * well as where the functions on them are.
 */

import {
	type TypedHostFn,
	intType,
	natType,
	refinedType,
	AS_SOURCE,
	SAME_AS,
	type AST,
	buildPrelude,
	CallAST,
	type Env,
	evaluate,
	host,
	LetAST,
	MetaAST,
	lit,
	makeFunctionType,
	makeRecordType,
	makeTupleType,
	makeType,
	makeLazyType,
	makeUnionType,
	makeTypedFn,
	makeTypeVar,
	parse,
	print,
	RecordAST,
	type TypeValue,
	UNIT,
	UNSET,
	toAst,
	VecAST,
	withDoc,
	withParams,
	randomAt,
	seedType,
	withExpansion,
	withAbstraction,
	withoutMeta,
	withInverse,
	withMembers,
	withDefaultFrom,
	withOptional,
	withSignature,
	withTypeMeta,
	constructorOf,
	isTypeValue,
	withConstructor,
	isTypedHostFn,
	typeFits,
	failing,
	listening,
} from '@glisp/lang'
import { withInitial } from '@glisp/tweeq/filters'
import { withFieldStarts, withInsertedStart } from '@glisp/tweeq/structure'
import Color from 'colorjs.io'
import { mat2d as Mat2d, vec2 as Vec2 } from 'linearly'
import { area as pathArea, bounds, length as pathLength } from 'pave/path/metrics'
import { merge } from 'pave/path/compound'
import { transform } from 'pave/path/modifiers'
import {
	arc,
	arcByPoints,
	capsule,
	empty,
	circle,
	circleFromPointsTangent,
	cubicBezier,
	ellipse,
	ellipseFromFoci,
	fan,
	line,
	polygon,
	polyline,
	quadraticBezier,
	semicircle,
	grid,
	rectangle,
	regularPolygon,
	roundRect,
	star,
	formula,
} from 'pave/path/primitives'
import { dubins } from 'pave/path/dubins'
import { balloon } from 'pave/path/balloon'
import { belt } from 'pave/path/belt'
import { clothoid, spiral } from 'pave/path/spirals'
import { superellipse } from 'pave/path/superellipse'
import { dash } from 'pave/path/dash'
import { bulge, twirl, wave } from 'pave/path/distortions'
import { bulge as bulgeField, curlNoise, flow, twirl as twirlField, wave as waveField } from 'pave/Field'
import { convexHull } from 'pave/path/hull'
import { kaleidoscope, kaleidoscopeTile, mirror, reflect } from 'pave/path/mirror'
import { chamfer, cornerCubic, cornerShape, distort, fillet, flatten, fuse, reverse, subdivide, toCubicBezier, trim, zigzag } from 'pave/path/modifiers'
import { arcify } from 'pave/path/arcify'
import { cleanup, normalizeWinding } from 'pave/path/structure'
import { close } from 'pave/path/drawAppend'
import { simplify, smooth } from 'pave/path/fitting'
import { blend, blendSeries, copyTo, fitInto, repeatAlong, type RepeatAlongOptions } from 'pave/path/layout'
import { pixelate, type PixelateAnchors, type PixelateMode } from 'pave/path/pixelate'
import { raycast } from 'pave/path/raycast'
import { Circle, Ray } from 'geome'
import { normal, point as pointOnPath, ray as pathRay, tangent as tangentOnPath } from 'pave/path/location'
import { offset, offsetStroke } from 'pave/path/offset'
import { centroid, intersections, nearest, scatter, selfIntersections } from 'pave/path/queries'
import { fromD, toD } from 'pave/path/svg'

import { at as curveAt, type Curve as KeyedCurve, type Ease, ease as easings, type Extend, type Key } from '@qnu/curve'
import { caretAt, type Font, type Glyphs, layout, layoutIn, moved, type Room, type TextAlign, type Variation, varied } from '@qnu/typography'
import { toPath } from '@qnu/typography/pave'

import { DEFAULT_FONT, fontNamed } from './fonts'
import { heavyPath } from './heavy'
import { type GraphPaperKind, PAPER_STEP } from './graphPaper'
import { outsideFinders, QR_LEVELS, type QrLevel, qrModules, qrOutline } from './qr'

const said = (type: TypeValue, draw: string, icon: string): TypeValue =>
	withTypeMeta(
		type,
		new RecordAST([
			['draw', lit(draw)],
			['icon', lit(icon)],
		])
	)

const number = evaluate(parse('number'), buildPrelude()).value as TypeValue

/**
 * A number that is not below nothing, as how far out or how wide something is: the numbers that
 * are, of which one that is not comes to 0.
 */
const nonNegativeType = withTypeMeta(
	refinedType('NonNegative', number, n => (n as number) >= 0, n => Math.max(n as number, 0)),
	new RecordAST([['min', lit(0)]])
)
/** The icons of a length and of one that may be the other way, which say no more than that it is one. */
export const LENGTH_ICON = 'ph:ruler'
export const SIGNED_LENGTH_ICON = 'ph:plus-minus'

/**
 * How far something goes, in what the canvas is measured in, which may be the other way: how far
 * out from a path an offset is, where less than nothing is in from it.
 */
const signedLengthType = withTypeMeta(
	number,
	new RecordAST([
		['name', lit('SignedLength')],
		['icon', lit(SIGNED_LENGTH_ICON)],
	])
)
/**
 * How long, how wide or how far out something is, in what the canvas is measured in: a radius, a
 * gap, a wavelength. It is not below nothing, and is a signed length wherever one is wanted.
 */
const lengthType = withTypeMeta(
	nonNegativeType,
	new RecordAST([
		['name', lit('Length')],
		['icon', lit(LENGTH_ICON)],
	])
)
/** A number that is shown by its icon, as what it means, in place of that of a number. */
const numberShownBy = (icon: string, of: TypeValue = number): TypeValue =>
	withTypeMeta(of, new RecordAST([['icon', lit(icon)]]))
/** How far round, in degrees, which is said wherever one is written or typed. */
/** A number that is an angle, in degrees, going clockwise from the right, as the canvas goes down. */
const angleType = withTypeMeta(
	number,
	new RecordAST([
		['name', lit('angle')],
		['suffix', lit('°')],
		['icon', lit('ph:angle')],
		['input', lit('angle')],
	])
)
const cornerType = numberShownBy('tabler:border-radius', lengthType)

export type Path = ReturnType<typeof transform>
export type Vec = readonly [number, number]
export type Mat = readonly [number, number, number, number, number, number]

const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1]]
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1]]
const dist = (a: Vec, b: Vec): number => Math.hypot(b[0] - a[0], b[1] - a[1])
const degrees = (v: Vec): number => (Math.atan2(v[1], v[0]) * 180) / Math.PI
const toward = (angle: number, length: number): Vec => {
	const radians = (angle * Math.PI) / 180
	return [Math.cos(radians) * length, Math.sin(radians) * length]
}
/** The same turn as `angle`, by the short way round. */
const shortest = (angle: number): number => ((((angle + 180) % 360) + 360) % 360) - 180

/**
 * The hue each kind of thing goes by where a type is shown by a color, as a port or a wire is:
 * one of a theme's palette. Numbers, text, booleans and functions have those of code.
 */
const HUE = { vector: 'cyan', matrix: 'purple', path: 'yellow' } as const

const vec2 = withTypeMeta(makeTupleType([number, number]), new RecordAST([['hue', lit(HUE.vector)]]))
/** A number that has a part to play in a vector, which says so where it is shown. */
const part = (fields: readonly (readonly [string, string | number])[]): TypeValue =>
	withTypeMeta(number, new RecordAST(fields.map(([key, text]) => [key, lit(text)] as const)))

/**
 * How much of something, from 0 to 1, which is half until it is said otherwise. It is a number
 * as far as what fits goes: it says what it means, and how it is to be taken hold of.
 */
const percentType = withTypeMeta(
	{ ...number, default: 0.5 },
	new RecordAST([
		['min', lit(0)],
		['max', lit(1)],
		['scale', lit(100)],
		['suffix', lit('%')],
		['icon', lit('mdi:percent-outline')],
	])
)

export const POINT_ICON = 'fill:M11.25 3h1.5v6h-1.5zM11.25 15h1.5v6h-1.5zM3 11.25h6v1.5H3zM15 11.25h6v1.5h-6z'
/** Two basis vectors, square to each other, from where they start: what a matrix takes them to is all it says. */
export const MATRIX_ICON = 'stroke:M5 4V19H20M2 7l3-3 3 3M17 16l3 3-3 3'
/** Two axes through the origin, as far as there is to see of them. */
export const AXES_ICON = 'stroke:M2 12h20M12 2v20'

/** How far something goes, which a pad can take hold of, though it is nowhere to be drawn. */
const translationType = withTypeMeta(
	makeTupleType([
		part([
			['title', 'X'],
			['fieldIcon', 'char:X'],
		]),
		part([
			['title', 'Y'],
			['fieldIcon', 'char:Y'],
		]),
	]),
	new RecordAST([
		['input', lit('translate')],
		['icon', lit('ph:arrows-out-cardinal')],
		['name', lit('translation')],
		['hue', lit(HUE.vector)],
	])
)

/** Not every vec2 is a point: a size is not to be drawn. */
const point = withTypeMeta(
	said(
		makeTupleType([
			part([
				['title', 'X'],
				['fieldIcon', 'char:X'],
			]),
			part([
				['title', 'Y'],
				['fieldIcon', 'char:Y'],
			]),
		]),
		'point',
		POINT_ICON
	),
	new RecordAST([
		['input', lit('translate')],
		['name', lit('point')],
		['hue', lit(HUE.vector)],
		// Where something is can change without what it is changing.
		['changesFirst', lit(true)],
	])
)

/** The place `ratio` of the way from `a` to `b`, which comes to a point, to be drawn as one. */
/**
 * Taken to a place, it is the ratio that goes, to as far along as the place is: so that what is
 * on the edge of something slides along it, and stays on it. Taken only across or only down, it
 * is as far along as that says, which a level or upright edge says nothing of one way.
 */
/** How far from one place toward another: 0 to 1 is between them, and past that it goes on. */
const ratioType = withTypeMeta(
	{ ...number, default: 0.5 },
	new RecordAST([
		['softMin', lit(0)],
		['softMax', lit(1)],
		['scale', lit(100)],
		['suffix', lit('%')],
		['icon', lit('mdi:percent-outline')],
	])
)
const makeLerp = withInverse(
	makeTypedFn(
		[point, point, ratioType],
		point,
		(a, b, ratio) => {
			const [[ax, ay], [bx, by], t] = [a as Vec, b as Vec, ratio as number]
			return [ax + (bx - ax) * t, ay + (by - ay) * t]
		},
		['a', 'b', 'ratio']
	),
	(index, result, args) => {
		if (index !== 2 || !Array.isArray(result)) return undefined
		const [a, b] = [args[0] as Vec, args[1] as Vec]
		const along = sub(b, a)
		const given = ([0, 1] as const).filter(i => result[i] !== UNSET)
		const length = given.reduce<number>((sum, i) => sum + along[i] * along[i], 0)
		if (given.length === 0 || length < 1e-12) return undefined
		return given.reduce<number>((sum, i) => sum + ((result[i] as number) - a[i]) * along[i], 0) / length
	}
)

/**
 * The place halfway from `a` to `b`: `lerp` with its ratio given, which is what it comes to one
 * rung down. Moved, it takes `b` along, or `a` if `b` cannot go.
 */
const makeMidpoint = withExpansion(
	withInverse(
		makeTypedFn(
			[point, point],
			point,
			(a, b) => {
				const [[ax, ay], [bx, by]] = [a as Vec, b as Vec]
				return [(ax + bx) / 2, (ay + by) / 2]
			},
			['a', 'b']
		),
		(index, result, args) => {
			const [[mx, my], [ox, oy]] = [result as Vec, args[1 - index] as Vec]
			return [2 * mx - ox, 2 * my - oy]
		}
	),
	([a, b]) => (a === undefined || b === undefined ? null : new CallAST(parse('vec2.lerp'), [a, b, lit(0.5)]))
)



/** How far something goes each way. */
const size = withTypeMeta(
	makeTupleType([
		part([
			['title', 'Width'],
			['fieldIcon', 'ph:arrows-horizontal'],
			['min', 0],
		]),
		part([
			['title', 'Height'],
			['fieldIcon', 'ph:arrows-vertical'],
			['min', 0],
		]),
	]),
	new RecordAST([
		['input', lit('size')],
		['icon', lit('ph:frame-corners')],
		['name', lit('size')],
		['hue', lit(HUE.vector)],
	])
)

/** How long the side of something is. */
const sideType = part([['min', 0]])

/** The same type, and what is said of it, starting as `value`. */
const withDefault = (type: TypeValue, value: unknown): TypeValue => {
	const plain = Object.create(type.plain ?? type, { default: { value } }) as TypeValue
	return type.meta ? withTypeMeta(plain, type.meta) : plain
}
/**
 * How many of something there are: a whole number, `least` of them or more, which is `start`
 * until it is said. A number that is not one comes to the nearest that is, as half of five does.
 */
const countType = (start: number, least = 0): TypeValue => {
	const atLeast =
		least === 0
			? natType
			: refinedType('(: nat ...)', natType, n => (n as number) >= least, n => Math.max(n as number, least), least)
	return withTypeMeta(
		withDefault(atLeast, start),
		new RecordAST([
			['min', lit(least)],
			['step', lit(1)],
		])
	)
}
/**
 * A place moved `by` this much, which comes to a point as well. Taken to a place, it is the point
 * that goes, as it stays as far from it: the two are held apart by `by`.
 */
const makePointOffset = withInverse(
	makeTypedFn([point, withDefault(translationType, [50, 0])], point, (at, by) => add(at as Vec, by as Vec), ['point', 'by']),
	(index, result, args) =>
		index === 0 ? sub(result as Vec, args[1] as Vec) : index === 1 ? sub(result as Vec, args[0] as Vec) : undefined
)
/**
 * From one number to another, as a rect is from one place to another: what is a range along one
 * way, as how much of a path is drawn. It is all of it, from 0 to 1, until it is said.
 */
export const rangeType = withDefault(
	withTypeMeta(
		makeTupleType([part([['title', 'Start']]), part([['title', 'End']])]),
		new RecordAST([
			['icon', lit('mdi:arrow-expand-horizontal')],
			['name', lit('range')],
		])
	),
	[0, 1]
)

/** How many times as large each way, shown as a percentage, and going by a ratio as a size does. */
const scaleType = withTypeMeta(
	withDefault(
		makeTupleType([
			part([
				['title', 'Width'],
				['fieldIcon', 'ph:arrows-horizontal'],
				['scale', 100],
				['suffix', '%'],
			]),
			part([
				['title', 'Height'],
				['fieldIcon', 'ph:arrows-vertical'],
				['scale', 100],
				['suffix', '%'],
			]),
		]),
		[1, 1]
	),
	new RecordAST([
		['input', lit('size')],
		['icon', lit('ph:arrows-out')],
		['name', lit('scale')],
		['hue', lit(HUE.vector)],
	])
)
/**
 * Six numbers that are not much to read in a row, so it goes by what it is, as a path's data does.
 * They are named as SVG's `matrix(a b c d e f)` has them, with the last two for how far it moves.
 */
const matrixType = withTypeMeta(
	makeTupleType(
		[
			['a', 'Scale X'],
			['b', 'Skew Y'],
			['c', 'Skew X'],
			['d', 'Scale Y'],
			['tx', 'Translate X'],
			['ty', 'Translate Y'],
		].map(([title, doc]) => part([['title', title!], ['doc', doc!]]))
	),
	new RecordAST([
		// A guide, as a point is: there to see by and to refer to, by where it takes the origin to.
		['draw', lit('matrix')],
		['icon', lit(MATRIX_ICON)],
		['name', lit('matrix')],
		['hue', lit(HUE.matrix)],
		['summary', lit('Transform')],
	])
)
const makeTranslation = makeTypedFn(
	[translationType],
	matrixType,
	by => Mat2d.fromTranslation(by as Vec),
	['by']
)
const makeRotation = makeTypedFn(
	[angleType],
	matrixType,
	angle => Mat2d.fromRotation(angle as number),
	['angle']
)
const makeScaling = makeTypedFn([scaleType], matrixType, by => Mat2d.fromScaling(by as Vec), ['by'])
const makeTRS = withOptional(
	makeTypedFn(
		[translationType, angleType, scaleType, point],
		matrixType,
		(translation, rotation, scale, pivot) =>
			// Adding 0 is for the -0 that turning by nothing comes to, which is not anything to write.
			Mat2d.pivot(Mat2d.trs(translation as Vec, rotation as number, scale as Vec), pivot as Vec).map(n => n + 0),
		['translation', 'rotation', 'scale', 'pivot']
	),
	['rotation', 'scale', 'pivot']
)
/** A place, and where it goes. */
export type Taken = readonly [from: Vec, to: Vec]

/**
 * The matrix that takes each place of `pairs` to where it goes, which is no more than they say. One
 * only moves. Two move, turn and scale the same each way, and nothing else. Three scale each way by
 * itself and shear as well, which is all that a matrix can do, so any more say nothing. Places that
 * say nothing of that, two that are one place or three in a line, are as one fewer.
 */
export function matrixOfPoints(pairs: readonly Taken[]): Mat {
	// Adding 0 is for the -0 that turning by nothing comes to, which is not anything to write.
	const written = (m: readonly number[]): Mat => m.map(n => n + 0) as unknown as Mat
	const [first, second, third] = pairs
	if (first === undefined) return written([1, 0, 0, 1, 0, 0])
	const [a, toA] = first
	const moving = written([1, 0, 0, 1, toA[0] - a[0], toA[1] - a[1]])
	if (second === undefined) return moving
	const [x, y] = [second[0][0] - a[0], second[0][1] - a[1]]
	const [u, v] = [second[1][0] - toA[0], second[1][1] - toA[1]]
	if (third !== undefined) {
		const [z, w] = [third[0][0] - a[0], third[0][1] - a[1]]
		const [s, t] = [third[1][0] - toA[0], third[1][1] - toA[1]]
		const det = x * w - z * y
		if (det !== 0) {
			// What takes the two ways from the first place to the two ways from where it goes.
			const [m0, m1, m2, m3] = [(u * w - s * y) / det, (v * w - t * y) / det, (s * x - u * z) / det, (t * x - v * z) / det]
			return written([m0, m1, m2, m3, toA[0] - (m0 * a[0] + m2 * a[1]), toA[1] - (m1 * a[0] + m3 * a[1])])
		}
	}
	const length = x * x + y * y
	if (length === 0) return moving
	// As one complex number over another: how much it turns and scales, at once.
	const [re, im] = [(u * x + v * y) / length, (v * x - u * y) / length]
	return written([re, im, -im, re, toA[0] - (re * a[0] - im * a[1]), toA[1] - (im * a[0] + re * a[1])])
}
/** A place with where it goes, both starting at `at`, so that it does nothing until one of them is moved. */
const takenStartingAt = (at: Vec): TypeValue => {
	const tuple = makeTupleType([
		withTypeMeta(point, new RecordAST([['title', lit('From')]])),
		withTypeMeta(point, new RecordAST([['title', lit('To')]])),
	])
	return Object.create(tuple, { default: { value: [at, at] } }) as TypeValue
}
const [takenFirst, takenSecond, takenThird] = [takenStartingAt([0, 0]), takenStartingAt([100, 0]), takenStartingAt([0, 100])]
/**
 * Each place with where it goes, of what a call says, by which argument it is. What goes unsaid is
 * either nothing, as a canvas has it, or what its type starts as, as a call has it, which is that
 * very value and no other like it: so it is not one of them, and is not a place that stays.
 */
const takenOf = (args: readonly unknown[]): { arg: number; pair: Taken }[] =>
	args.slice(0, 3).flatMap((pair, arg) =>
		pair == null || pair === takenSecond.default || pair === takenThird.default ? [] : [{ arg, pair: pair as Taken }]
	)
const makeFromPoints = withOptional(
	makeTypedFn(
		[takenFirst, takenSecond, takenThird],
		matrixType,
		(...args) => matrixOfPoints(takenOf(args).map(({ pair }) => pair)),
		['a', 'b', 'c']
	),
	['b', 'c']
)
const multiply = makeTypedFn(
	[],
	matrixType,
	(...matrices) =>
		(matrices as Mat[]).reduce<Mat>((a, b) => Mat2d.mul(a, b) as unknown as Mat, Mat2d.I as unknown as Mat),
	[],
	matrixType
)
const matrixMembers = {
	translate: withDoc(makeTranslation, 'A matrix that moves `by` this much.', 'Translation', ['move', 'shift']),
	rotate: withDoc(makeRotation, 'A matrix that turns by `angle`, in degrees, around the origin.', 'Rotation', ['turn', 'spin']),
	scale: withDoc(makeScaling, 'A matrix that scales `by` this much each way, from the origin.', 'Scaling', ['resize', 'zoom']),
	trs: withDoc(makeTRS, 'A matrix that scales by `scale` and turns by `rotation` in degrees, both around `pivot`, then moves by `translation`.', 'Translate, Rotate, Scale'),
	fromPoints: withDoc(makeFromPoints, 'A matrix that takes the first place of `a` to its second, by moving. With `b` as well, it also turns and scales the same each way, and with `c`, it scales each way by itself and shears.', 'From Points', ['align', 'map', 'similarity', 'affine', 'fit']),
	mul: withDoc(multiply, 'One matrix after another, the last applied first.', 'Multiply', ['multiply', 'compose', 'concat']),
}
withMembers(matrixType, matrixMembers)
/** A matrix, starting as one that does nothing, written as how it is easiest to change one. */
const mat2d = withDefaultFrom(
	matrixType,
	new RecordAST([['default', parse('(mat2d.trs [0 0])')]]),
	{
		ast: new LetAST([], null),
		parent: buildPrelude(),
		bindings: new Map([['mat2d', { ast: host(matrixType), env: null }]]),
	}
).type
// What a type has as members is its own, and not of what it is made from.
withMembers(mat2d, matrixMembers)

/**
 * A path, to the language: what is in it is pave's business, and could as well be in
 * WebAssembly. It is written as what it comes to, an SVG path's data.
 */
/**
 * The box a path had before it was turned, and what has turned it since: what it is filled with
 * is placed in that, so that it turns with the path, where the box around it now would not.
 */
export interface Frame {
	readonly bounds: readonly [Vec, Vec]
	readonly by: Mat
}

export class PathValue {
	constructor(
		readonly path: Path,
		readonly frame?: Frame
	) {}

	[AS_SOURCE](): AST {
		// A path of nothing is written as that, and not as data that says nothing.
		return this.path.curves.length === 0 ? parse('path.empty') : callOf('d', [lit(toD(this.path))])
	}

	/**
	 * The same as another path drawn the same way, or as one that goes around the same corners by
	 * straight lines, from another of them or the other way round: what is drawn, filled or bounded
	 * is the same, if not where along it something is.
	 */
	[SAME_AS](other: unknown): boolean {
		if (!(other instanceof PathValue)) return false
		const ours = curvesOf(this.path)
		const theirs = curvesOf(other.path)
		const corners = (curve: Curve): readonly Vec[] | null =>
			curve.closed && curve.vertices.every(({ command }) => command === 'L') ? curve.vertices.map(({ point }) => point as unknown as Vec) : null
		return (
			sameDrawn(this.path, other.path) ||
			(ours.length === theirs.length &&
				ours.every((curve, i) => {
					const [a, b] = [corners(curve), corners(theirs[i]!)]
					return a !== null && b !== null && sameCycle(a, b)
				}))
		)
	}
}

/** How far apart two numbers of a path can be and be the same, beside how large they are: what working one out another way leaves. */
const SAME_NUMBER = 1e-9

/**
 * Whether two paths are drawn the same way, through the same places to within what is lost in
 * working them out: a circle is the same from its center as through three places on it, wherever
 * it is, though the numbers differ far past where anything could be seen.
 */
function sameDrawn(a: Path, b: Path): boolean {
	const [ours, theirs] = [toD(a).match(D_TOKEN) ?? [], toD(b).match(D_TOKEN) ?? []]
	if (ours.length !== theirs.length) return false
	const large = ours.reduce((most, token) => Math.max(most, Math.abs(Number(token)) || 0), 1)
	return ours.every((token, i) => {
		const [x, y] = [Number(token), Number(theirs[i])]
		return Number.isNaN(x) || Number.isNaN(y) ? token === theirs[i] : Math.abs(x - y) <= SAME_NUMBER * large
	})
}

/** A command or a number, of the data of an SVG path. */
const D_TOKEN = /[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/g

/** Whether two rings of places go round the same, from any of them, either way. */
function sameCycle(a: readonly Vec[], b: readonly Vec[]): boolean {
	const n = a.length
	if (n !== b.length) return false
	const at = (i: number) => ((i % n) + n) % n
	for (let start = 0; start < n; start++) {
		for (const way of [1, -1]) {
			if (a.every(([x, y], i) => b[at(start + way * i)]![0] === x && b[at(start + way * i)]![1] === y)) return true
		}
	}
	return false
}

/** A path and how it is drawn, which a path itself has nothing to say about. */
export class StyledValue {
	constructor(
		readonly path: PathValue,
		readonly paint: Paint
	) {}

	[AS_SOURCE](): AST {
		return styleOf(
			this.path[AS_SOURCE](),
			Object.fromEntries(PAINT_KEYS.map(key => [key, toAst(this.paint[key], null)]))
		)
	}
}

export const isStyled = (value: unknown): value is StyledValue => value instanceof StyledValue

/**
 * An area, which is not a shape: it is not drawn as one, and a path is not one of these. What
 * a path has around it is an area only by asking for it, as `path.bounds`.
 */
export class RectValue {
	constructor(
		readonly origin: Vec,
		readonly size: Vec
	) {}

	[AS_SOURCE](): AST {
		return new CallAST(parse('rect'), [toAst(this.origin, null), toAst(this.size, null)])
	}
}

export const isRect = (value: unknown): value is RectValue => value instanceof RectValue

/** The corners an area goes between. */
export const cornersOf = ({ origin, size }: RectValue): readonly [Vec, Vec] => [
	origin,
	[origin[0] + size[0], origin[1] + size[1]],
]

export const LINE_CAPS = ['butt', 'round', 'square'] as const
export const LINE_JOINS = ['miter', 'round', 'bevel'] as const
/** How what is drawn goes onto what is under it, as CSS calls each. */
export const BLEND_MODES = [
	'normal',
	'multiply',
	'screen',
	'overlay',
	'darken',
	'lighten',
	'color-dodge',
	'color-burn',
	'hard-light',
	'soft-light',
	'difference',
	'exclusion',
	'hue',
	'saturation',
	'color',
	'luminosity',
] as const

/** How a path is drawn. A color of `none` is not drawn, and a `dash` of nothing is solid. */
export interface Paint {
	readonly fill: string | GradientValue
	readonly stroke: string | GradientValue
	readonly width: number
	readonly cap: (typeof LINE_CAPS)[number]
	readonly join: (typeof LINE_JOINS)[number]
	readonly dash: readonly number[]
	readonly dashOffset: number
	readonly miterLimit: number
	/** How much of it there is over what is under it, once its fill and its line are one. */
	readonly opacity: number
	/** How it goes onto what is under it, all of it at once. */
	readonly blend: (typeof BLEND_MODES)[number]
}

/** What a style is for whatever it does not say. */
export const NO_PAINT: Paint = {
	fill: 'none',
	stroke: 'none',
	width: 1,
	cap: 'butt',
	join: 'miter',
	dash: [],
	dashOffset: 0,
	miterLimit: 4,
	opacity: 1,
	blend: 'normal',
}

/** In the order `style` takes them, after the path. */
export const PAINT_KEYS = Object.keys(NO_PAINT) as ReadonlyArray<keyof Paint>

/** How a path is drawn as it is written: a record, saying only what is not as it would be anyway. */
export function paintRecordOf(paint: Partial<Record<keyof Paint, AST>>): RecordAST {
	return new RecordAST(
		PAINT_KEYS.flatMap((key): Array<readonly [string, AST]> => {
			const value = paint[key]
			return value === undefined || print(value) === print(toAst(NO_PAINT[key], null)) ? [] : [[key, value]]
		})
	)
}

/** The parameter of `style` that says how its path is drawn. */
export const PAINT_PARAMETER = 'paint'

/** What a call to `style` is given as how to draw its path, however it is passed, if it is. */
export const paintGiven = (style: CallAST): AST | undefined =>
	style.kwargs?.get(PAINT_PARAMETER) ?? style.args[1]

/** A call to `style`, which with nothing to say of how it is drawn is given only the path. */
export function styleOf(path: AST, paint: Partial<Record<keyof Paint, AST>>): CallAST {
	const said = paintRecordOf(paint)
	return new CallAST(parse('style'), said.fields.length > 0 ? [path, said] : [path])
}

export const isPath = (value: unknown): value is PathValue => value instanceof PathValue

/** How much of an icon's 24 a shape takes up, leaving room for its line. */
const ICON_EXTENT = 18

/**
 * A path's own shape, fit into an icon, in the colors it is painted, or null if it is not
 * a path with a size. How wide its line is does not come along, as the shape is not to scale.
 */
export function iconOfPath(value: unknown): string | null {
	const drawn = isStyled(value) ? value.path : value
	if (!isPath(drawn)) return null
	const { path } = drawn
	const [[left, top], [right, bottom]] = bounds(path)
	const size = Math.max(right - left, bottom - top)
	if (!Number.isFinite(size) || size === 0) return null
	const scale = ICON_EXTENT / size
	const fit: [number, number, number, number, number, number] = [
		scale,
		0,
		0,
		scale,
		12 - (scale * (left + right)) / 2,
		12 - (scale * (top + bottom)) / 2,
	]
	const d = toD(transform(path, fit))
	const paint = isStyled(value) ? value.paint : NO_PAINT
	const stroke = paint.width > 0 ? paint.stroke : 'none'
	// A gradient is its first color here, as an icon has one.
	const fill = isGradient(paint.fill) ? (paint.fill.stops[0]?.v ?? 'none') : paint.fill
	return fill === 'none' && stroke === 'none' ? `stroke:${d}` : `paint:${fill}|${stroke}|${d}`
}

export const pathType = withTypeMeta(
	said(
		{
			// A rect is a path as well, as its outline, which whatever takes a path reads it as.
			...makeType('path', value => isPath(value) || value instanceof RectValue, new PathValue({ curves: [] } as unknown as Path)),
			includes: () => [rectType],
		},
		'path',
		'mdi:vector-curve'
	),
	new RecordAST([['hue', lit(HUE.path)]])
)

/** A call to a member of `path`, as a next rung is written. */
const callOf = (member: string, args: readonly AST[], named?: ReadonlyMap<string, AST>): AST =>
	new CallAST(parse(`path.${member}`), [...args], named === undefined ? undefined : new Map(named))

/** Too long to read in a row, and rarely written by hand. */
const pathData = withTypeMeta(
	evaluate(parse('string'), buildPrelude()).value as TypeValue,
	new RecordAST([
		['input', lit('long-text')],
		['icon', lit('ph:path')],
		['name', lit('path data')],
		['summary', lit('Path Data')],
		['language', lit('path-data')],
	])
)

const makeD = makeTypedFn(
	[pathData],
	pathType,
	d => {
		try {
			return new PathValue(fromD(d as string))
		} catch {
			return pathType.default
		}
	},
	['d']
)

/** The rungs: each shape is said in terms of the more general one it is a case of. */
const makeEllipse = withOptional(
	makeTypedFn(
		[point, size, angleType],
		pathType,
		(center, radius, angle) => {
			const [c, r] = [center as Vec, radius as Vec]
			const turned = Number.isFinite(angle) ? (angle as number) : 0
			return new PathValue(
				ellipse(c, r, turned),
				turned === 0
					? undefined
					: {
							bounds: [
								[c[0] - Math.abs(r[0]), c[1] - Math.abs(r[1])],
								[c[0] + Math.abs(r[0]), c[1] + Math.abs(r[1])],
							],
							by: Mat2d.pivot(Mat2d.fromRotation(turned), c) as unknown as Mat,
						}
			)
		},
		['center', 'radius', 'angle']
	),
	['angle']
)
/** Where an ellipse is, by its foci: pave says, and it goes on from there as an ellipse. */
const ellipseOfFoci = (focus1: Vec, focus2: Vec, through: Vec) => {
	const path = ellipseFromFoci(focus1, focus2, through)
	const { args } = curvesOf(path)[0]!.vertices[0]!
	const [radius, angle] = args as unknown as [Vec, number]
	return { path, radius, angle, center: [(focus1[0] + focus2[0]) / 2, (focus1[1] + focus2[1]) / 2] as Vec }
}
const makeEllipseFromFoci = withExpansion(
	makeTypedFn(
		[point, point, point],
		pathType,
		(focus1, focus2, through) =>
			new PathValue(ellipseOfFoci(focus1 as Vec, focus2 as Vec, through as Vec).path),
		['focus1', 'focus2', 'through']
	),
	([focus1, focus2, through], { value }) => {
		if (focus1 === undefined || focus2 === undefined || through === undefined) return null
		const { center, radius, angle } = ellipseOfFoci(
			value(focus1) as Vec,
			value(focus2) as Vec,
			value(through) as Vec
		)
		return callOf('ellipse', [toAst(center, null), toAst(radius, null), toAst(angle, null)])
	}
)
/** The circle with `a` and `b` at either end of a line through its center. */
const circleOfDiameter = (a: Vec, b: Vec) => ({
	center: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as Vec,
	radius: dist(a, b) / 2,
})

/**
 * The circle through `a`, `b` and `c`. Three in a line are not on any circle, and are on the one
 * that the two furthest apart are either end of, for there to be something there.
 */
function circleThrough(a: Vec, b: Vec, c: Vec): { center: Vec; radius: number } {
	const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]))
	if (Math.abs(d) < 1e-9 * Math.max(1, dist(a, b) * dist(b, c))) {
		const pairs: [Vec, Vec][] = [[a, b], [b, c], [a, c]]
		const [p, q] = pairs.reduce((far, pair) => (dist(...pair) > dist(...far) ? pair : far))
		return circleOfDiameter(p, q)
	}
	const [sa, sb, sc] = [a, b, c].map(([x, y]) => x * x + y * y) as [number, number, number]
	const center: Vec = [
		(sa * (b[1] - c[1]) + sb * (c[1] - a[1]) + sc * (a[1] - b[1])) / d,
		(sa * (c[0] - b[0]) + sb * (a[0] - c[0]) + sc * (b[0] - a[0])) / d,
	]
	return { center, radius: dist(center, a) }
}

/** A center and a radius as code, by what a call is given. */
type RoundCode = (p: (path: string) => string) => { readonly x: string; readonly y: string; readonly r: string }

/** The center of a circle and where it is furthest each way, as places to snap to and to refer to. */
const roundPlaces = ({ center, radius }: { center: Vec; radius: number }, code: RoundCode) => {
	const at = (dx: number, dy: number): Vec => [center[0] + dx * radius, center[1] + dy * radius]
	const side = (sx: '+' | '-' | null, sy: '+' | '-' | null): PlaceCode => p => {
		const { x, y, r } = code(p)
		return `[${sx === null ? x : `(${sx} ${x} ${r})`} ${sy === null ? y : `(${sy} ${y} ${r})`}]`
	}
	return [
		{ at: center, name: 'center', code: side(null, null) },
		{ at: at(1, 0), name: 'right', code: side('+', null) },
		{ at: at(0, 1), name: 'bottom', code: side(null, '+') },
		{ at: at(-1, 0), name: 'left', code: side('-', null) },
		{ at: at(0, -1), name: 'top', code: side(null, '-') },
	]
}

/** How far apart two places are, as code. */
const distanceCode = (ax: string, ay: string, bx: string, by: string): string =>
	`(sqrt (+ (* (- ${bx} ${ax}) (- ${bx} ${ax})) (* (- ${by} ${ay}) (- ${by} ${ay}))))`

/** The circle with its arguments at either end of a line through its center, as code. */
const diameterCode: RoundCode = p => {
	const [ax, ay, bx, by] = [p('arg0/0'), p('arg0/1'), p('arg1/0'), p('arg1/1')]
	// Half is what the middle is, and not what moving it would change.
	return {
		x: `(/ (+ ${ax} ${bx}) @2)`,
		y: `(/ (+ ${ay} ${by}) @2)`,
		r: `(/ ${distanceCode(ax, ay, bx, by)} @2)`,
	}
}

/** The circle through its three arguments, as code: around where they are all as far from. */
const throughCode: RoundCode = p => {
	const [ax, ay, bx, by, cx, cy] = ['arg0/0', 'arg0/1', 'arg1/0', 'arg1/1', 'arg2/0', 'arg2/1'].map(p) as [string, string, string, string, string, string]
	const square = (x: string, y: string) => `(+ (* ${x} ${x}) (* ${y} ${y}))`
	const [sa, sb, sc] = [square(ax, ay), square(bx, by), square(cx, cy)]
	const sum = (...terms: string[]) => terms.reduce((a, b) => `(+ ${a} ${b})`)
	const d = `(* @2 ${sum(`(* ${ax} (- ${by} ${cy}))`, `(* ${bx} (- ${cy} ${ay}))`, `(* ${cx} (- ${ay} ${by}))`)})`
	const x = `(/ ${sum(`(* ${sa} (- ${by} ${cy}))`, `(* ${sb} (- ${cy} ${ay}))`, `(* ${sc} (- ${ay} ${by}))`)} ${d})`
	const y = `(/ ${sum(`(* ${sa} (- ${cx} ${bx}))`, `(* ${sb} (- ${ax} ${cx}))`, `(* ${sc} (- ${bx} ${ax}))`)} ${d})`
	return { x, y, r: distanceCode(x, y, ax, ay) }
}

/** What a circle from places comes to, as a circle around its center: the next rung of it. */
const asCircle = ({ center, radius }: { center: Vec; radius: number }): AST =>
	callOf('circle', [toAst(center, null), toAst(radius, null)])

const makeCircleFromDiameter = withExpansion(
	makeTypedFn(
		[point, point],
		pathType,
		(a, b) => {
			const { center, radius } = circleOfDiameter(a as Vec, b as Vec)
			return new PathValue(circle(center, radius))
		},
		['a', 'b']
	),
	([a, b], { value }) =>
		a === undefined || b === undefined ? null : asCircle(circleOfDiameter(value(a) as Vec, value(b) as Vec))
)

const makeCircleThrough = withExpansion(
	makeTypedFn(
		[point, point, point],
		pathType,
		(a, b, c) => {
			const { center, radius } = circleThrough(a as Vec, b as Vec, c as Vec)
			return new PathValue(circle(center, radius))
		},
		['a', 'b', 'c']
	),
	([a, b, c], { value }) =>
		a === undefined || b === undefined || c === undefined
			? null
			: asCircle(circleThrough(value(a) as Vec, value(b) as Vec, value(c) as Vec))
)

/**
 * The arc from `start` through `through` to `end`: around the circle through all three, and the
 * way round that goes by `through`, in degrees as `path.arc` has them. Null for three in a line.
 */
function arcOfThree(start: Vec, through: Vec, end: Vec): { center: Vec; radius: number; from: number; to: number } | null {
	const turned = (through[0] - start[0]) * (end[1] - start[1]) - (through[1] - start[1]) * (end[0] - start[0])
	if (Math.abs(turned) < 1e-6) return null
	const { center, radius } = circleThrough(start, through, end)
	const angle = ([x, y]: Vec) => degrees([x - center[0], y - center[1]])
	const round = (a: number) => ((a % 360) + 360) % 360
	const from = angle(start)
	const [toThrough, toEnd] = [round(angle(through) - from), round(angle(end) - from)]
	return { center, radius, from, to: from + (toThrough < toEnd ? toEnd : toEnd - 360) }
}

/** An arc from `start` through `by` to `end`, or a line for those all in one line. */
function arcThrough(start: Vec, by: Vec, end: Vec): Path {
	const turned = (by[0] - start[0]) * (end[1] - start[1]) - (by[1] - start[1]) * (end[0] - start[0])
	return Math.abs(turned) < 1e-6 ? line(start, end) : arcByPoints(start, by, end)
}

const makeArcThrough = withExpansion(
	makeTypedFn(
		[point, point, point],
		pathType,
		(start, through, end) => new PathValue(arcThrough(start as Vec, through as Vec, end as Vec)),
		['start', 'through', 'end']
	),
	([start, through, end], { value }) => {
		if (start === undefined || through === undefined || end === undefined) return null
		const arc = arcOfThree(value(start) as Vec, value(through) as Vec, value(end) as Vec)
		return arc === null
			? null
			: callOf('arc', [toAst(arc.center, null), toAst(arc.radius, null), toAst(arc.from, null), toAst(arc.to, null)])
	}
)

const makeCircle = withExpansion(
	makeTypedFn(
		[point, lengthType],
		pathType,
		(center, radius) => new PathValue(circle(center as Vec, radius as number)),
		['center', 'radius']
	),
	([center, radius]) =>
		center === undefined || radius === undefined
			? null
			: callOf('ellipse', [center, new VecAST([radius, radius])])
)
const makePolyline = makeTypedFn(
	[],
	pathType,
	(...points) => new PathValue(points.length === 0 ? empty : polyline(...(points as Vec[]))),
	[],
	point,
	'points'
)
const makePolygon = makeTypedFn(
	[],
	pathType,
	(...points) => new PathValue(points.length === 0 ? empty : polygon(...(points as Vec[]))),
	[],
	point,
	'points'
)
const makeRect = withExpansion(
	makeTypedFn(
		[point, size],
		pathType,
		(origin, extent) =>
			new PathValue(rectangle(origin as Vec, add(origin as Vec, extent as Vec))),
		['origin', 'size']
	),
	([origin, size], { value }) => {
		if (origin === undefined || size === undefined) return null
		const [left, top] = value(origin) as Vec
		const [width, height] = value(size) as Vec
		const [right, bottom] = [left + width, top + height]
		return callOf('polygon', [
			toAst([left, top], null),
			toAst([right, top], null),
			toAst([right, bottom], null),
			toAst([left, bottom], null),
		])
	}
)
const makeSquare = withExpansion(
	makeTypedFn(
		[point, sideType],
		pathType,
		(origin, side) =>
			new PathValue(
				rectangle(origin as Vec, add(origin as Vec, [side as number, side as number]))
			),
		['origin', 'size']
	),
	([origin, side]) =>
		origin === undefined || side === undefined
			? null
			: callOf('rect', [origin, new VecAST([side, side])])
)
const makeLine = withExpansion(
	makeTypedFn(
		[point, point],
		pathType,
		(start, end) => new PathValue(line(start as Vec, end as Vec)),
		['start', 'end']
	),
	([start, end]) =>
		start === undefined || end === undefined ? null : callOf('polyline', [start, end])
)
const finiteAngle = (value: unknown): number => (Number.isFinite(value) ? (value as number) : 0)

/** As many as there can be sides, of which a shape has at least three. */
const sideCount = countType(5, 3)

const makeNgon = withExpansion(
	withOptional(
		makeTypedFn(
			[point, lengthType, sideCount, angleType],
			pathType,
			(center, radius, sides, angle) =>
				new PathValue(
					regularPolygon(
						center as Vec,
						radius as number,
						Math.max(3, Math.round(sides as number)),
						Number.isFinite(angle) ? (angle as number) : 0
					)
				),
			['center', 'radius', 'sides', 'angle']
		),
		['angle']
	),
	([center, radius, sides, angle], { value }) => {
		if (center === undefined || radius === undefined || sides === undefined) return null
		const c = value(center) as Vec
		const r = value(radius) as number
		const count = Math.max(3, Math.round(value(sides) as number))
		const first = angle === undefined ? 0 : finiteAngle(value(angle))
		const vertices = Array.from({ length: count }, (_, i) =>
			toAst(add(c, toward(first + (360 / count) * i, r)), null)
		)
		return callOf('polygon', vertices)
	}
)
const makeArc = makeTypedFn(
	[point, lengthType, angleType, angleType],
	pathType,
	(center, radius, start, end) =>
		new PathValue(arc(center as Vec, radius as number, start as number, end as number)),
	['center', 'radius', 'start', 'end']
)
const makeCubic = makeTypedFn(
	[point, point, point, point],
	pathType,
	(start, control1, control2, end) =>
		new PathValue(cubicBezier(start as Vec, control1 as Vec, control2 as Vec, end as Vec)),
	['start', 'control1', 'control2', 'end']
)
const makeQuadratic = makeTypedFn(
	[point, point, point],
	pathType,
	(start, control, end) => new PathValue(quadraticBezier(start as Vec, control as Vec, end as Vec)),
	['start', 'control', 'end']
)
/** What is written can be anything, and what pave is asked for has to be something it can draw. */
const finite = (value: unknown): number => (Number.isFinite(value) ? (value as number) : 0)
const outward = (value: unknown): number => Math.max(0, finite(value))
const tipCount = (value: unknown): number => Math.max(2, Math.round(finite(value)))

const tipsOf = countType(5, 2)

const makeStar = withExpansion(
	withOptional(
		makeTypedFn(
			[point, lengthType, lengthType, tipsOf, angleType],
			pathType,
			(center, outer, inner, tips, angle) =>
				new PathValue(
					star(center as Vec, outward(outer), outward(inner), tipCount(tips), finite(angle))
				),
			['center', 'outerRadius', 'innerRadius', 'points', 'angle']
		),
		['angle']
	),
	([center, outer, inner, tips, angle], { value }) => {
		if (center === undefined || outer === undefined || inner === undefined || tips === undefined) {
			return null
		}
		const c = value(center) as Vec
		const count = tipCount(value(tips))
		const first = angle === undefined ? 0 : finite(value(angle))
		const vertices = Array.from({ length: count * 2 }, (_, i) =>
			toAst(
				add(c, toward(first + (180 / count) * i, outward(value(i % 2 === 0 ? outer : inner)))),
				null
			)
		)
		return callOf('polygon', vertices)
	}
)
const makeCapsule = makeTypedFn(
	[point, point, lengthType],
	pathType,
	(start, end, radius) => new PathValue(capsule(start as Vec, end as Vec, outward(radius))),
	['start', 'end', 'radius']
)
const makeRoundRect = makeTypedFn(
	[point, size, cornerType],
	pathType,
	(origin, extent, radius) =>
		new PathValue(roundRect(origin as Vec, add(origin as Vec, extent as Vec), outward(radius))),
	['origin', 'size', 'radius']
)
/** How many cells a grid has one way: a whole number of them, four until it is said. */
const cellsType = countType(4, 1)
/** The most cells a grid has either way, as more lines than that are more than can be told apart. */
const MOST_CELLS = 1000
/** How many cells there are one way, whatever is said: a whole number of them, and one at the least. */
const cellsOf = (cells: unknown): number => Math.min(Math.max(Math.round(finite(cells ?? 4)), 1), MOST_CELLS)
/** A rectangle, as one closed outline, with the lines inside that divide it into cells. */
const gridOf = (origin: Vec, extent: Vec, columns: unknown, rows: unknown): Path =>
	grid([origin, add(origin, extent)], [cellsOf(columns), cellsOf(rows)])
/**
 * Its next rung is what it is made of: the rectangle around it, whose corners are joined, and inside
 * of that the upright lines and the level ones, each a blend from the first of them to the last.
 */
const makeGrid = withExpansion(
	withOptional(
		makeTypedFn(
			[point, size, cellsType, cellsType],
			pathType,
			(origin, extent, columns, rows) => new PathValue(gridOf(origin as Vec, extent as Vec, columns, rows)),
			['origin', 'size', 'columns', 'rows']
		),
		['columns', 'rows']
	),
	([origin, extent, columns, rows], { value }) => {
		if (origin === undefined || extent === undefined) return null
		const [left, top] = value(origin) as Vec
		const [width, height] = value(extent) as Vec
		const [right, bottom] = [left + width, top + height]
		const side = (from: Vec, to: Vec): AST => callOf('line', [toAst(from, null), toAst(to, null)])
		const cellsIn = (cells: AST | undefined): number => cellsOf(cells === undefined ? undefined : value(cells))
		// The lines inside, one fewer than there are cells: the first and the last, and the rest between them.
		const inside = (cells: number, at: (t: number) => AST): AST[] =>
			cells < 2
				? []
				: cells === 2
					? [at(1 / 2)]
					: [callOf('blendSteps', [at(1 / cells), at((cells - 1) / cells), lit(cells - 3)])]
		const across = (t: number): number => left + (right - left) * t
		const down = (t: number): number => top + (bottom - top) * t
		return callOf('compound', [
			callOf('rect', [toAst([left, top], null), toAst([width, height], null)]),
			...inside(cellsIn(columns), t => side([across(t), top], [across(t), bottom])),
			...inside(cellsIn(rows), t => side([left, down(t)], [right, down(t)])),
		])
	}
)
/** How far what is worked out can be from what it should be, on the canvas. */
const toleranceType = withTypeMeta(
	withDefault(number, 0.05),
	new RecordAST([
		['min', lit(0.001)],
		['step', lit(0.01)],
	])
)
/** As fine as can be worked out, whatever is said. */
const toleranceOf = (tolerance: unknown): number => Math.max(finite(tolerance ?? 0.05) || 0.05, 0.001)
const makeSuperellipse = withOptional(
	makeTypedFn(
		[point, size, number, toleranceType],
		pathType,
		(center, radius, shape, tolerance) =>
			new PathValue(
				superellipse(center as Vec, radius as Vec, Number.isNaN(shape) ? 2 : (shape as number), {
					tolerance: toleranceOf(tolerance),
				})
			),
		['center', 'radius', 'shape', 'tolerance']
	),
	['tolerance']
)
const makeFan = makeTypedFn(
	[point, lengthType, lengthType, angleType, angleType],
	pathType,
	(center, inner, outer, start, end) =>
		new PathValue(
			fan(center as Vec, outward(inner), outward(outer), finite(start), finite(end))
		),
	['center', 'innerRadius', 'outerRadius', 'start', 'end']
)
const makeSpiral = withOptional(
	makeTypedFn(
		[point, number, number, number, toleranceType],
		pathType,
		(center, start, end, turns, tolerance) =>
			new PathValue(
				spiral(center as Vec, outward(start), outward(end), finite(turns), {
					tolerance: toleranceOf(tolerance),
				})
			),
		['center', 'startRadius', 'endRadius', 'turns', 'tolerance']
	),
	['tolerance']
)
/** A place for each `t` from 0 to 1: what a formula is, until one is said. */
const circleOfT = Object.assign((t: unknown): unknown => [Math.cos((t as number) * Math.PI * 2) * 50, Math.sin((t as number) * Math.PI * 2) * 50], {
	[AS_SOURCE]: (): AST => parse('#[(* 50 (cos (* tau %))) (* 50 (sin (* tau %)))]'),
})
const formulaType = withDefault(makeFunctionType([number], point, { paramNames: ['t'] }), circleOfT)

/** As many pieces as a formula is drawn with, at most: past that, what is drawn is no smoother. */
const MOST_PIECES = 1000

/**
 * Where `f` goes for `t` from `from` to `to`, as curves through `count` pieces of the way, each
 * as steep at its ends as `f` is there. A place `f` has no number for is left out, and the line
 * goes on from the next one it has.
 */
function pathOfFormula(f: unknown, from: number, to: number, count: number): Path {
	const pieces = Math.min(MOST_PIECES, Math.max(1, Math.round(count)))
	const call = f as (t: number) => unknown
	// Why it has no place, where it has none, which is said only if it has one nowhere: a place
	// left out is not something wrong with it.
	let why: string | undefined
	const at = (t: number): Vec | null => {
		const { value: place, diagnostics } = listening(() => call(t))
		if (Array.isArray(place) && place.length >= 2 && Number.isFinite(place[0]) && Number.isFinite(place[1])) return [place[0], place[1]]
		why ??= diagnostics[0]?.message
		return null
	}
	const ts = Array.from({ length: pieces + 1 }, (_, i) => from + ((to - from) * i) / pieces)
	// Each stretch where it has a place for every `t`, drawn by itself.
	const runs: number[][] = []
	for (const t of ts) {
		if (at(t) === null) runs.push([])
		else (runs.at(-1) ?? runs[runs.push([]) - 1]!).push(t)
	}
	// The slope is found a little way along: as little as is still more than rounding.
	const delta = Math.max(Math.abs(to - from) / pieces / 1000, 1e-9)
	const curves = runs
		.filter(run => run.length >= 2)
		.flatMap(run => formula(t => at(t) ?? at(Math.min(Math.max(t, run[0]!), run.at(-1)!))!, run, { delta }).curves)
	if (curves.length === 0 && why !== undefined) failing(why)
	return { curves } as Path
}
const makeFormula = withOptional(
	makeTypedFn(
		[formulaType, withDefault(number, 0), withDefault(number, 1), countType(64, 1)],
		pathType,
		(f, from, to, count) => new PathValue(pathOfFormula(f, finite(from), finite(to), finite(count))),
		['f', 'from', 'to', 'count']
	),
	// With nothing said, it is a circle, which is something to change into what it is to be.
	['f', 'from', 'to', 'count']
)

/** How a clothoid is, as pave can draw it. */
const clothoidOf = (args: readonly unknown[]): Path =>
	clothoid(
		args[0] as Vec,
		finite(args[1]),
		outward(args[2]),
		finite(args[3]),
		finite(args[4]),
		{ tolerance: toleranceOf(args[5]) }
	)
const makeClothoid = withOptional(
	makeTypedFn(
		[point, angleType, number, number, number, toleranceType],
		pathType,
		(...args) => new PathValue(clothoidOf(args)),
		['start', 'angle', 'length', 'startCurvature', 'endCurvature', 'tolerance']
	),
	['tolerance']
)
const makeTransformed = makeTypedFn(
	[pathType, mat2d],
	pathType,
	(path, matrix) => {
		const before = (path as PathValue).frame
		return new PathValue(transform(pathOf(path), matrix as Mat), {
			bounds: before?.bounds ?? bounds(pathOf(path)),
			by: (before === undefined ? matrix : Mat2d.mul(matrix as Mat, before.by)) as Mat,
		})
	},
	['path', 'by']
)
const stringType = evaluate(parse('string'), buildPrelude()).value as TypeValue
const colorMeta = new RecordAST([
	['input', lit('color')],
	['icon', lit('ph:palette')],
	['name', lit('color')],
])
/**
 * A color is a string, that CSS and SVG would read as one: which it can be told from
 * only by trying, and one that cannot be read is left for them to not draw.
 */
const colorOf = (fallback: string): TypeValue => withDefault(withTypeMeta(stringType, colorMeta), fallback)
const colorType = colorOf('#000000')
/** A color to draw with, which can be no color at all. */
const paintColor = colorOf('none')

export const toHex = (color: Color): string =>
	color.to('srgb').toGamut({ space: 'srgb' }).toString({ format: 'hex', collapse: false })

const parsed = (value: unknown): Color => {
	try {
		return new Color(value as string)
	} catch {
		return new Color('#000000')
	}
}

/** The channels of a color, in the space a function makes it in, to go back through. */
const channelsOf = (value: unknown, space: 'srgb' | 'hsl'): number[] => {
	const color = parsed(value).to(space)
	const [a, b, c] = color.coords
	const scale = space === 'hsl' ? [1, 0.01, 0.01] : [1, 1, 1]
	return [(a || 0) * scale[0]!, (b || 0) * scale[1]!, (c || 0) * scale[2]!, color.alpha ?? 1]
}

const makeRgb = makeTypedFn(
	[number, number, number],
	colorType,
	(r, g, b) => toHex(new Color('srgb', [r, g, b] as [number, number, number])),
	['red', 'green', 'blue']
)
const makeHsl = makeTypedFn(
	[angleType, number, number],
	colorType,
	(h, s, l) => toHex(new Color('hsl', [h as number, (s as number) * 100, (l as number) * 100])),
	['hue', 'saturation', 'lightness']
)
const makeAlpha = withInverse(
	makeTypedFn(
		[colorType, number],
		colorType,
		(c, a) => {
			const color = parsed(c).clone()
			color.alpha = a as number
			return toHex(color)
		},
		['color', 'alpha']
	),
	(index, result, [c]) => (index === 1 ? channelsOf(result, 'srgb')[3] : c)
)
const makeGray = withInverse(
	makeTypedFn(
		[number],
		colorType,
		v => toHex(new Color('srgb', [v, v, v] as [number, number, number])),
		['value']
	),
	(_, result) => channelsOf(result, 'srgb')[0]
)
/** Lighter by this much in OKLCH, in which it looks like that much. */
const lighter = (value: unknown, by: number): string => {
	const color = parsed(value).to('oklch')
	color.coords[0] = Math.min(1, Math.max(0, (color.coords[0] || 0) + by))
	return toHex(color)
}
const LIGHTNESS_STEP = 0.1
const makeBrighter = makeTypedFn(
	[colorType, number],
	colorType,
	(c, by) => lighter(c, (by as number) * LIGHTNESS_STEP),
	['color', 'by']
)
const makeDarker = makeTypedFn(
	[colorType, number],
	colorType,
	(c, by) => lighter(c, -(by as number) * LIGHTNESS_STEP),
	['color', 'by']
)
const makeInverted = withInverse(
	makeTypedFn(
		[colorType],
		colorType,
		c => {
			const color = parsed(c).to('srgb')
			const [r, g, b] = color.coords
			return toHex(new Color('srgb', [1 - (r || 0), 1 - (g || 0), 1 - (b || 0)], color.alpha))
		},
		['color']
	),
	(_, result) => {
		const color = parsed(result).to('srgb')
		const [r, g, b] = color.coords
		return toHex(new Color('srgb', [1 - (r || 0), 1 - (g || 0), 1 - (b || 0)], color.alpha))
	}
)
export const styledType = withTypeMeta(
	said(
		makeType('styled', isStyled, new StyledValue(pathType.default as PathValue, NO_PAINT)),
		'path',
		'mdi:vector-curve'
	),
	// What wants a path and is pointed at one of these refers to the one that is in it.
	new RecordAST([['holds', lit('path')]])
)
/** An enum of how a line is drawn, each value saying what its icon is. */
const enumOf = (icons: Readonly<Record<string, string>>): TypeValue => {
	const values = Object.entries(icons).map(
		([value, icon]) => `(: ${JSON.stringify(value)} icon: ${JSON.stringify(icon)})`
	)
	return evaluate(parse(`(| ${values.join(' ')})`), buildPrelude()).value as TypeValue
}

/** What colors go from one to another by, and how it looks on the way. */
const colorSpaceType = enumOf({
	oklch: 'ph:circle-half',
	oklab: 'ph:drop-half',
	srgb: 'ph:monitor',
	hsl: 'ph:palette',
	lab: 'ph:drop',
	lch: 'ph:circle-half-tilt',
})
const spaceOf = (space: unknown): string => (typeof space === 'string' ? space : 'oklch')
const between = (a: unknown, b: unknown, t: number, space: unknown): string =>
	toHex(parsed(a).mix(parsed(b), t, { space: spaceOf(space) }) as Color)
/** Two colors, `ratio` of the way, through a space that can be said. */
const makeBetween = (): TypedHostFn =>
	withOptional(
		makeTypedFn(
			[colorType, colorType, percentType, colorSpaceType],
			colorType,
			(a, b, t, space) => between(a, b, t as number, space),
			['a', 'b', 'ratio', 'space']
		),
		['space']
	)
const mixed = makeBetween()
const makeRamp = withOptional(
	makeTypedFn(
		[withDefault(makeTupleType([], colorType), ['#000000', '#ffffff']), percentType, colorSpaceType],
		colorType,
		(colors, ratio, space) => {
			const stops = colors as readonly string[]
			if (stops.length === 0) return '#000000'
			const along = Math.max(0, Math.min(1, ratio as number)) * (stops.length - 1)
			const at = Math.min(Math.floor(along), stops.length - 2)
			return stops.length === 1
				? toHex(parsed(stops[0]))
				: between(stops[at], stops[at + 1], along - at, space)
		},
		['colors', 'ratio', 'space']
	),
	['space']
)
/** The channels of a color in OKLCH, in which how far they go is how far they look to go. */
const oklchOf = (value: unknown): readonly [number, number, number, number] => {
	const color = parsed(value).to('oklch')
	const [l, c, h] = color.coords
	return [l || 0, c || 0, h || 0, color.alpha ?? 1]
}
const fromOklch = (l: number, c: number, h: number, alpha: number): string =>
	toHex(
		new Color(
			'oklch',
			[Math.max(0, Math.min(1, l)), Math.max(0, c), ((h % 360) + 360) % 360],
			Math.max(0, Math.min(1, alpha))
		)
	)
const makeOklch = withOptional(
	makeTypedFn(
		[number, number, angleType, withDefault(number, 1)],
		colorType,
		(l, c, h, alpha) => fromOklch(l as number, c as number, h as number, (alpha ?? 1) as number),
		['lightness', 'chroma', 'hue', 'alpha']
	),
	['alpha']
)
/** As a relative color is in CSS: what `color` has, each of them moved by as much as is said. */
const makeRelative = withOptional(
	makeTypedFn(
		[colorType, withDefault(number, 0), withDefault(number, 0), withDefault(angleType, 0), withDefault(number, 0)],
		colorType,
		(color, l, c, h, alpha) => {
			const [ownL, ownC, ownH, ownAlpha] = oklchOf(color)
			return fromOklch(
				ownL + ((l ?? 0) as number),
				ownC + ((c ?? 0) as number),
				ownH + ((h ?? 0) as number),
				ownAlpha + ((alpha ?? 0) as number)
			)
		},
		['color', 'lightness', 'chroma', 'hue', 'alpha']
	),
	['lightness', 'chroma', 'hue', 'alpha']
)
const makeComplement = makeTypedFn(
	[colorType],
	colorType,
	color => {
		const [l, c, h, alpha] = oklchOf(color)
		return fromOklch(l, c, h + 180, alpha)
	},
	['color']
)
const channelOf = (at: 0 | 1 | 2 | 3, type: TypeValue): TypedHostFn =>
	makeTypedFn([colorType], type, color => oklchOf(color)[at], ['color'])

withMembers(colorType, {
	rgb: withDoc(makeRgb, 'A color from how much `red`, `green` and `blue` it has, from 0 to 1.', 'RGB'),
	hsl: withDoc(makeHsl, 'A color from its `hue` in degrees, and `saturation` and `lightness` from 0 to 1.', 'HSL'),
	oklch: withDoc(makeOklch, 'A color from how light it looks from 0 to 1, its `chroma`, and its `hue` in degrees, as OKLCH has them.', 'OKLCH'),
	gray: withDoc(makeGray, 'A gray, from black at 0 to white at 1.', 'Gray', ['grey', 'grayscale']),
	alpha: withDoc(makeAlpha, 'A `color`, as see-through as `alpha` says, from 0 to 1.', 'Alpha', ['opacity', 'transparency', 'fade']),
	mix: withDoc(mixed, 'What `a` and `b` come to together, as far from `a` as `ratio` says, by way of a `space`.', 'Mix', ['blend']),
	lerp: withDoc(makeBetween(), 'The color `ratio` of the way from `a` to `b`, by way of a `space`.', 'Lerp', ['interpolate', 'mix', 'between']),
	ramp: withDoc(makeRamp, 'The color `ratio` of the way along all of `colors`, as along a gradient.', 'Ramp', ['gradient']),
	from: withDoc(makeRelative, 'A `color` with its OKLCH channels moved by as much as is said, as a relative color is in CSS.', 'Relative Color'),
	brighten: withDoc(makeBrighter, 'A `color`, lighter by how much it looks.', 'Brighten', ['lighten', 'lighter']),
	darken: withDoc(makeDarker, 'A `color`, darker by how much it looks.', 'Darken', ['darker']),
	invert: withDoc(makeInverted, 'The opposite of a `color`, channel by channel.', 'Invert', ['negate', 'negative']),
	complement: withDoc(makeComplement, 'A `color` with its hue on the other side, and as light as it was.', 'Complement', ['opposite']),
	lightnessOf: withDoc(channelOf(0, number), 'How light a `color` looks, from 0 to 1.', 'Lightness of'),
	chromaOf: withDoc(channelOf(1, number), 'How much of its hue a `color` has.', 'Chroma of'),
	hueOf: withDoc(channelOf(2, angleType), 'The hue of a `color`, in degrees.', 'Hue of'),
	alphaOf: withDoc(channelOf(3, number), 'How opaque a `color` is, from 0 to 1.', 'Alpha of'),
})

/** Where a line stops is the upright, which each goes up to or past. */
const LINE_END = 'M12 5h1v14h-1z'
export const lineCapType = enumOf({
	butt: `fill:M3 8h9v8H3z${LINE_END}`,
	round: `fill:M3 8h9a4 4 0 0 1 0 8H3z${LINE_END}`,
	square: `fill:M3 8h13v8H3z${LINE_END}`,
})
export const lineJoinType = enumOf({
	miter: 'fill:M3 6h15v15h-6v-9H3z',
	round: 'fill:M3 6h9a6 6 0 0 1 6 6v9h-6v-9H3z',
	bevel: 'fill:M3 6h9l6 6v9h-6v-9H3z',
})

/** One icon for each: they differ by what is under them, which no icon has. */
export const blendModeType = enumOf(Object.fromEntries(BLEND_MODES.map(mode => [mode, 'mdi:layers-outline'])))

const numberOf = (fallback: number): TypeValue =>
	Object.create(number, { default: { value: fallback } }) as TypeValue

/**
 * How wide something is, which is never less than nothing, and how wide a line is, which is a
 * width that means more than that: what is a width goes where one is wanted before what is only
 * a number, and what is the width of a line before any other.
 */
const widthType = withTypeMeta(number, new RecordAST([['min', lit(0)], ['name', lit('Width')]]))
const strokeWidthType = Object.create(withTypeMeta(widthType, new RecordAST([['name', lit('StrokeWidth')], ['icon', lit('mdi:format-line-weight')]])), {
	default: { value: NO_PAINT.width },
}) as TypeValue

/** A function as it is written, which a host's own has to say itself, as a value of a class of its own does. */
const writtenAs = <F extends object>(fn: F, source: () => AST): F =>
	Object.defineProperty(fn, AS_SOURCE, { value: source }) as F

/**
 * An ease: how the way from one key to the next is gone through, from 0 to 1. Any function of
 * a number that gives a number is one, and these are what there is to begin with.
 */
const LINEAR_EASE: Ease = writtenAs((u: number) => u, () => parse('ease.linear'))
const HOLD_EASE: Ease = writtenAs(() => 0, () => parse('ease.hold'))

/** Where halfway between two colors is, from 0 to 1 of the way: the midpoint of a gradient. */
export const biasEase = (at: number): Ease =>
	writtenAs(easings.bias(at), () => new CallAST(parse('ease.bias'), [lit(at)]))

const bezierEase = (x1: number, y1: number, x2: number, y2: number): Ease =>
	writtenAs(easings.bezier(x1, y1, x2, y2), () => new CallAST(parse('ease.bezier'), [x1, y1, x2, y2].map(lit)))

const stepsEase = (count: number): Ease =>
	writtenAs(easings.steps(count), () => new CallAST(parse('ease.steps'), [lit(count)]))

/** An ease from elsewhere, as one that says how it is written, if it is of a kind that can be. */
export function easeWritten(ease: Ease | undefined): Ease | undefined {
	if (ease === undefined || AS_SOURCE in ease || '__glispClosure' in ease) return ease
	if (easings.isBias(ease)) return biasEase(ease.bias)
	if (easings.isBezier(ease)) return bezierEase(...ease.bezier)
	return ease === easings.hold ? HOLD_EASE : undefined
}

const easeType = withTypeMeta(
	withDefault(makeFunctionType([number], number, { paramNames: ['u'] }), LINEAR_EASE),
	new RecordAST([
		['name', lit('ease')],
		['summary', lit('Ease')],
		['icon', lit('ph:chart-line')],
	])
)

withMembers(easeType, {
	linear: LINEAR_EASE,
	hold: HOLD_EASE,
	bias: withDoc(
		makeTypedFn([withDefault(percentType, 0.5)], easeType, at => biasEase(at as number), ['at']),
		'An ease that is halfway at `at` of the way, as the midpoint between two stops of a gradient is: half is a straight line.',
		'Bias'
	),
	bezier: withDoc(
		makeTypedFn(
			[numberOf(0.42), numberOf(0), numberOf(0.58), numberOf(1)],
			easeType,
			(x1, y1, x2, y2) => bezierEase(x1 as number, y1 as number, x2 as number, y2 as number),
			['x1', 'y1', 'x2', 'y2']
		),
		'An ease along a curve from [0 0] to [1 1] by the two handles [`x1` `y1`] and [`x2` `y2`], as `cubic-bezier` is in CSS.',
		'Bezier Ease'
	),
	steps: withDoc(
		makeTypedFn([countType(4, 1)], easeType, count => stepsEase(count as number), ['count']),
		'An ease in `count` steps, each taken at its end.',
		'Steps'
	),
})

/** A side of a key of a curve: `"smooth"`, or a handle of a speed and how far it reaches. */
const curveSideType = makeUnionType([
	stringType,
	makeRecordType(
		new Map([
			['speed', numberOf(0)],
			['influence', numberOf(1 / 3)],
		]),
		new Set(['influence'])
	),
])

const curveKeyType = makeRecordType(
	new Map<string, TypeValue>([
		['t', numberOf(0)],
		['v', numberOf(0)],
		['in', curveSideType],
		['out', curveSideType],
		['ease', easeType],
	]),
	new Set(['in', 'out', 'ease'])
)

const CURVE_KEYS: ReadonlyArray<Key<number>> = [
	{ t: 0, v: 0 },
	{ t: 1, v: 1 },
]

/**
 * A curve: a number for each number, by keys in between. Each key is where it is (`t`), what
 * it is there (`v`), how it is come to and left (`in`, `out`: `"smooth"`, or a handle of a
 * `speed` and an `influence`), and an `ease` to go through the way to the next by.
 */
const curveType = withTypeMeta(
	withDefault(makeTupleType([], curveKeyType), CURVE_KEYS),
	new RecordAST([
		['name', lit('curve')],
		['summary', lit('Curve')],
		['icon', lit('ph:chart-line-up')],
		['input', lit('curve')],
	])
)

const extendType = enumOf({
	hold: 'ph:arrow-line-right',
	slope: 'ph:arrow-up-right',
	repeat: 'ph:repeat',
	offset: 'ph:stairs',
	mirror: 'ph:arrows-left-right',
})

/** The keys of a curve as they are written, as what a curve is worked out from. */
export function curveKeysOf(written: unknown): Array<Key<number>> {
	const side = (value: unknown): Key<number>['in'] | undefined =>
		value === 'smooth'
			? 'smooth'
			: value !== null && typeof value === 'object' && typeof (value as { speed?: unknown }).speed === 'number'
				? (() => {
						const { speed, influence } = value as { speed: number; influence?: unknown }
						return typeof influence === 'number' ? { speed, influence } : { speed }
					})()
				: undefined
	return (Array.isArray(written) ? (written as Array<Record<string, unknown>>) : [])
		.map((key, i) => ({ key, i }))
		.sort((a, b) => (a.key.t as number) - (b.key.t as number) || a.i - b.i)
		.map(({ key }) => {
			const [into, out] = [side(key.in), side(key.out)]
			return {
				t: key.t as number,
				v: key.v as number,
				...(into === undefined ? {} : { in: into }),
				...(out === undefined ? {} : { out }),
				...(typeof key.ease === 'function' ? { ease: key.ease as Ease } : {}),
			}
		})
}

withMembers(curveType, {
	at: withDoc(
		withOptional(
			makeTypedFn(
				[curveType, number, extendType, extendType],
				number,
				(keys, t, before, after) => {
					const curve: KeyedCurve<number> = { keys: curveKeysOf(keys), before: before as Extend, after: after as Extend }
					return curveAt(curve, t as number) ?? 0
				},
				['curve', 't', 'before', 'after']
			),
			['before', 'after']
		),
		'What a `curve` is at `t`. Outside its keys it does as `before` and `after` say: stay at its end (`hold`), go on at the slope there, start over (`repeat`), start over from where it ended (`offset`), or go back and forth (`mirror`).',
		'Curve At'
	),
})

/** A color at a place along a gradient, from 0 at its start to 1 at its end. */
export interface GradientStop {
	readonly t: number
	readonly v: string
	/** How the way to the next stop is gone through, where it is not in a straight line. */
	readonly ease?: Ease
}

export type GradientKind = 'linear' | 'radial'

/** Where a gradient of each kind starts and ends until it says: across, and from the middle out. */
export const GRADIENT_ENDS: Readonly<Record<GradientKind, readonly [Vec, Vec]>> = {
	linear: [
		[0, 0.5],
		[1, 0.5],
	],
	radial: [
		[0.5, 0.5],
		[1, 0.5],
	],
}

/**
 * Colors along a line, or out from a point, to fill with. Its stops are the keys of a curve of
 * colors: two at the same place are a hard edge. Where it starts and ends is in the box of what
 * it fills, of which [0 0] is the top left and [1 1] the bottom right.
 */
export class GradientValue {
	constructor(
		readonly kind: GradientKind,
		readonly stops: readonly GradientStop[],
		readonly from: Vec,
		readonly to: Vec
	) {}

	/** The same gradient through other stops, as an editor of them leaves them. */
	withStops(stops: readonly GradientStop[]): GradientValue {
		return new GradientValue(
			this.kind,
			stops.map(({ t, v, ease }) => {
				// An ease that can be written is kept, as where the midpoint between two stops is.
				const written = easeWritten(ease)
				return written === undefined ? { t, v } : { t, v, ease: written }
			}),
			this.from,
			this.to
		)
	}

	[AS_SOURCE](): AST {
		const [from, to] = GRADIENT_ENDS[this.kind]
		const same = (a: Vec, b: Vec) => a[0] === b[0] && a[1] === b[1]
		const ends = same(this.from, from) && same(this.to, to) ? [] : [toAst(this.from, null), toAst(this.to, null)]
		const stops = new VecAST(
			this.stops.map(
				stop =>
					new RecordAST([
						['t', lit(stop.t)],
						['v', lit(stop.v)],
						...(stop.ease === undefined ? [] : [['ease', toAst(stop.ease, null)] as [string, AST]]),
					])
			)
		)
		return new CallAST(parse(`gradient.${this.kind}`), [stops, ...ends])
	}
}

export const isGradient = (value: unknown): value is GradientValue => value instanceof GradientValue

const GRADIENT_STOPS: readonly GradientStop[] = [
	{ t: 0, v: '#000000' },
	{ t: 1, v: '#ffffff' },
]

const gradientStopType = makeRecordType(
	new Map<string, TypeValue>([
		['t', numberOf(0)],
		['v', colorType],
		['ease', easeType],
	]),
	new Set(['ease'])
)

const gradientType = withTypeMeta(
	makeType('gradient', isGradient, new GradientValue('linear', GRADIENT_STOPS, ...GRADIENT_ENDS.linear)),
	new RecordAST([
		['icon', lit('mdi:gradient-horizontal')],
		['name', lit('gradient')],
	])
)

/** A place in the box of what is filled: [0 0] its top left, [1 1] its bottom right. */
const placeInBox = withTypeMeta(
	vec2,
	new RecordAST([
		['input', lit('translate')],
		['icon', lit('ph:bounding-box')],
		['name', lit('place in box')],
	])
)

/** How an ease is written, if it says, for two that are made alike to be told to be the same. */
const easeText = (ease: unknown): unknown => {
	const source = (ease as { [AS_SOURCE]?: () => AST } | undefined)?.[AS_SOURCE]
	return typeof source === 'function' ? print(source.call(ease)) : ease
}

/** Whether two of what a gradient is made of are the same: its stops, or one of its ends. */
function sameGradientPart(a: unknown, b: unknown): boolean {
	if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false
	return a.every((x, i) => {
		const y = b[i] as unknown
		if (typeof x === 'number') return x === y
		const [p, q] = [x as GradientStop, y as GradientStop]
		return p.t === q.t && p.v === q.v && easeText(p.ease) === easeText(q.ease)
	})
}

const makeGradient = (kind: GradientKind) =>
	withOptional(
		withInverse(
			makeTypedFn(
			[
				withDefault(makeTupleType([], gradientStopType), GRADIENT_STOPS),
				withDefault(placeInBox, GRADIENT_ENDS[kind][0]),
				withDefault(placeInBox, GRADIENT_ENDS[kind][1]),
			],
			gradientType,
			(stops, from, to) =>
				new GradientValue(
					kind,
					// In the order of where they are, those at the same place staying as they were written.
					(stops as readonly GradientStop[])
							.map((stop, i) => ({ stop, i }))
							.sort((a, b) => a.stop.t - b.stop.t || a.i - b.i)
							.map(({ stop: { t, v, ease } }) => (typeof ease === 'function' ? { t, v, ease } : { t, v })),
					from as Vec,
					to as Vec
				),
				['stops', 'from', 'to']
			),
			// Each of what it is made of is what it was called with: one of them is what would have to
			// change, only where the others are already what the gradient wanted has.
			(index, result, args) => {
				if (!isGradient(result) || result.kind !== kind) return undefined
				const wanted = [result.stops, result.from, result.to]
				const now = [args[0], args[1] ?? GRADIENT_ENDS[kind][0], args[2] ?? GRADIENT_ENDS[kind][1]]
				return wanted.every((part, i) => i === index || sameGradientPart(part, now[i])) ? wanted[index] : undefined
			}
		),
		['from', 'to']
	)

withMembers(gradientType, {
	linear: withDoc(
		makeGradient('linear'),
		'A gradient along the line `from` one place `to` another, through the colors of `stops`: each a color `v` at `t` of the way, and two at the same place a hard edge. The places are in the box of what is filled, [0 0] its top left and [1 1] its bottom right.',
		'Linear Gradient'
	),
	radial: withDoc(
		makeGradient('radial'),
		'A gradient out from the place `from`, as far as `to`, through the colors of `stops`: each a color `v` at `t` of the way, and two at the same place a hard edge. The places are in the box of what is filled, [0 0] its top left and [1 1] its bottom right.',
		'Radial Gradient'
	),
})

/** What a path is filled with: a color, which can be none, or a gradient. */
const paintFill = withTypeMeta(
	// It is still a color made of a string, for what is said to be one to be nearer to it than
	// text that is not.
	Object.create(stringType, {
		fits: { value: (value: unknown) => typeof value === 'string' || isGradient(value) },
		includes: { value: () => [gradientType] },
		default: { value: 'none' },
	}) as TypeValue,
	colorMeta
)

/** What each part of how a path is drawn is, in the order they are said. */
export const PAINT_TYPES: Readonly<Record<keyof Paint, TypeValue>> = {
	fill: paintFill,
	stroke: paintFill,
	width: strokeWidthType,
	cap: lineCapType,
	join: lineJoinType,
	dash: makeTupleType([], number),
	dashOffset: numberOf(NO_PAINT.dashOffset),
	miterLimit: numberOf(NO_PAINT.miterLimit),
	opacity: withDefault(percentType, NO_PAINT.opacity),
	blend: blendModeType,
}

/**
 * How a path is drawn, as a value: a record that says any of it, which can be named, referred
 * to, and spread into another that says some of it differently.
 */
export const paintType = makeRecordType(
	new Map(PAINT_KEYS.map(key => [key, PAINT_TYPES[key]])),
	new Set<string>(PAINT_KEYS)
)

const isRecordValue = (value: unknown): value is Record<string, unknown> =>
	value !== null && typeof value === 'object' && !Array.isArray(value) && !isTypeValue(value)

/**
 * The same type, which any record is let into: a part that is not what it should be is as if it
 * were not said, and the rest of it still holds, where the whole would have been lost.
 */
const paintGivenType = Object.create(paintType, { fits: { value: isRecordValue } }) as TypeValue

/** How a path is drawn by what `given` says of it, and as it would be anyway for the rest. */
export function paintOf(given: Readonly<Record<string, unknown>>): Paint {
	return Object.fromEntries(
		PAINT_KEYS.map(key => {
			const said = given[key]
			return [key, said !== undefined && said !== UNIT && PAINT_TYPES[key].fits(said) ? said : NO_PAINT[key]]
		})
	) as unknown as Paint
}

const makeStyled = withDoc(
	withOptional(
		makeTypedFn(
			[pathType, paintGivenType],
			styledType,
			(path, paint) => new StyledValue(path as PathValue, paintOf(paint as Record<string, unknown>)),
			['path', PAINT_PARAMETER]
		),
		[PAINT_PARAMETER]
	),
	'A `path`, drawn as `paint` says: what it is filled with, and how its line is drawn, its color (`stroke`) and `width`, its ends (`cap`), its corners (`join`, as far as `miterLimit`), and its `dash`, begun `dashOffset` along. Its fill and its line together are as much there as `opacity` says, and go onto what is under them by `blend`.',
	'Style'
)

/** What is drawn of an area. */
export const outlineOf = (area: RectValue): Path => {
	const [from, to] = cornersOf(area)
	return rectangle(from, to)
}

export const rectType = said(
	makeType('rect', isRect, new RectValue([0, 0], [100, 100])),
	'frame',
	'mdi:crop-free'
)

const makeArea = makeTypedFn(
	[point, size],
	rectType,
	(origin, extent) => new RectValue(origin as Vec, extent as Vec),
	['origin', 'size']
)

/** How far from a path something goes, which is 10 until it is said otherwise. */
const distanceType: TypeValue = { ...number, default: 10 }
/** How far out from a path, or in from it with less than nothing, and how far along or across it, which is not less than nothing. */
const offsetDistanceType = withDefault(signedLengthType, 10)
const lengthAlongType = withDefault(lengthType, 10)
const miterLimitType: TypeValue = { ...number, default: 10 }

const makeOffset = withOptional(
	makeTypedFn(
		[pathType, offsetDistanceType, lineJoinType, miterLimitType, toleranceType],
		pathType,
		(path, distance, join, miterLimit, tolerance) =>
			new PathValue(
				offset(pathOf(path), distance as number, {
					lineJoin: join as CanvasLineJoin,
					miterLimit: miterLimit as number,
					tolerance: toleranceOf(tolerance),
				})
			),
		['path', 'distance', 'join', 'miterLimit', 'tolerance']
	),
	['join', 'miterLimit', 'tolerance']
)

const makeOffsetStroke = withOptional(
	makeTypedFn(
		[pathType, lengthAlongType, lineCapType, lineJoinType, miterLimitType, toleranceType],
		pathType,
		(path, width, cap, join, miterLimit, tolerance) =>
			new PathValue(
				offsetStroke(pathOf(path), width as number, {
					lineCap: cap as CanvasLineCap,
					lineJoin: join as CanvasLineJoin,
					miterLimit: miterLimit as number,
					tolerance: toleranceOf(tolerance),
				})
			),
		['path', 'width', 'cap', 'join', 'miterLimit', 'tolerance']
	),
	['cap', 'join', 'miterLimit', 'tolerance']
)

const makeBlend = makeTypedFn(
	[pathType, pathType, percentType],
	pathType,
	(a, b, ratio) =>
		new PathValue(blend(pathOf(a), pathOf(b), ratio as number)),
	['a', 'b', 'ratio']
)

/** One path made from two or more, by how much of each there is to have. */
const combining = (
	combine: (paths: Path[]) => Path,
	names: readonly [string, string],
	rest: string
): TypedHostFn =>
	makeTypedFn(
		[pathType, pathType],
		pathType,
		(...paths) => new PathValue(combine(paths.map(pathOf))),
		[...names],
		pathType,
		rest
	)

/** Paths as one, side by side, with nothing of one taken from or added to another: its next rung is its data. */
const makeCompound = withExpansion(
	combining(paths => merge(paths), ['a', 'b'], 'others'),
	(args, { value }) =>
		args.some(arg => arg === undefined) ? null : callOf('d', [lit(toD(merge(args.map(arg => pathOf(value(arg!))))))])
)
/** Open paths as one, end to end where an end of one is at an end of another: closed, if that comes back to where it starts. */
const makeFuse = combining(paths => fuse(paths), ['a', 'b'], 'others')
// Until it is done, each is the paths as they are, or what the others are taken from.
const makeUnite = combining(paths => heavyPath('unite', [paths], merge(paths)), ['a', 'b'], 'others')
const makeSubtract = combining(paths => heavyPath('subtract', [paths], paths[0]!), ['subject', 'tool'], 'tools')
const makeIntersect = combining(paths => heavyPath('intersect', [paths], merge(paths)), ['a', 'b'], 'others')
const makeExclude = combining(paths => heavyPath('exclude', [paths], merge(paths)), ['a', 'b'], 'others')

// How much of something a path is: numbers, for what is written to go by, as a size written next to it.
const makeAreaOfPath = makeTypedFn([pathType], number, path => Math.abs(pathArea(pathOf(path))), ['path'])
const makeLengthOfPath = makeTypedFn([pathType], number, path => pathLength(pathOf(path)), ['path'])
/** A path, as what is given where one is wanted: a path itself, or the outline of a rect, which a path takes as its own. */
function pathOf(value: unknown): Path {
	if (value instanceof RectValue) return rectangle(value.origin, add(value.origin, value.size))
	return (value as PathValue).path
}

/** How a path is around the middle of it, and how far that goes. */
const aroundOf = (path: Path): { middle: Vec; reach: number } => {
	const [[left, top], [right, bottom]] = bounds(path)
	return {
		middle: [(left + right) / 2, (top + bottom) / 2],
		reach: Math.max(right - left, bottom - top) / 2,
	}
}

const makeRoundCorners = makeTypedFn(
	[pathType, withDefault(cornerType, 10)],
	pathType,
	(path, radius) => new PathValue(fillet(pathOf(path), radius as number)),
	['path', 'radius']
)
const makeChamfer = makeTypedFn(
	[pathType, lengthAlongType],
	pathType,
	(path, distance) => new PathValue(chamfer(pathOf(path), distance as number)),
	['path', 'distance']
)
/** How far the handles of a curve reach for it to be nearest to an arc of a circle, around a right angle. */
const ROUND_HANDLE = 0.5523
/**
 * Corners as curves, each cut `trim` back along its sides: how far its handles reach is `handle`,
 * from a straight cut at 0, by way of a tip at 1, to a loop past 2.
 */
const makeCornerCubic = withOptional(
	makeTypedFn(
		[pathType, lengthAlongType, withDefault(number, ROUND_HANDLE)],
		pathType,
		(path, trim, handle) => new PathValue(cornerCubic(pathOf(path), outward(trim), { handle: finite(handle) })),
		['path', 'trim', 'handle']
	),
	['handle']
)
/**
 * Corners as a superellipse, each cut `trim` back along its sides, as `corner-shape` is in CSS: 0
 * is a straight cut, 1 round, 2 a squircle, and below 0 it is drawn in.
 */
const makeCornerShape = withOptional(
	makeTypedFn(
		[pathType, lengthAlongType, withDefault(number, 1)],
		pathType,
		(path, trim, shape) => new PathValue(cornerShape(pathOf(path), outward(trim), finite(shape))),
		['path', 'trim', 'shape']
	),
	['shape']
)
/** Only a bar, from edge to edge, with no ends to say that it stops anywhere. */
export const STRAIGHT_LINE_ICON = 'stroke:M1 23L23 1'
/**
 * A straight line, going on for ever: a place on it, and which way it goes. Which way it goes
 * is the side of it that a mirror keeps, and how it comes about has handles of its own.
 */
export const lineType = withTypeMeta(
	makeTupleType([
		withTypeMeta(point, new RecordAST([['title', lit('Through')]])),
		withTypeMeta(vec2, new RecordAST([['title', lit('Direction')]])),
	]),
	new RecordAST([
		['draw', lit('line')],
		['icon', lit(STRAIGHT_LINE_ICON)],
		['name', lit('line')],
		['summary', lit('Line')],
	])
)
export type StraightLine = readonly [Vec, Vec]
const makeLineFromPoints = makeTypedFn(
	[point, point],
	lineType,
	(from, to) => [from as Vec, sub(to as Vec, from as Vec)],
	['from', 'to']
)
/**
 * Which of `a` and `b` a circle through both touches `tangent` at: the one on it, or the nearer, and
 * the other, which it goes through.
 */
const touchingFirst = (a: Vec, b: Vec, [through, direction]: StraightLine): [Vec, Vec] => {
	const length = Math.hypot(direction[0], direction[1])
	const away = ([x, y]: Vec): number =>
		length === 0 ? 0 : Math.abs((x - through[0]) * direction[1] - (y - through[1]) * direction[0]) / length
	return away(a) <= away(b) ? [a, b] : [b, a]
}
/** The circle through `a` and `b` that touches `tangent` at one of them, as pave and geome say. */
const makeCircleTangent = withExpansion(
	makeTypedFn(
		[point, point, lineType],
		pathType,
		(a, b, tangent) => {
			const [at, other] = touchingFirst(a as Vec, b as Vec, tangent as StraightLine)
			return new PathValue(circleFromPointsTangent(at, (tangent as StraightLine)[1], other))
		},
		['a', 'b', 'tangent']
	),
	([a, b, tangent], { value }) => {
		if (a === undefined || b === undefined || tangent === undefined) return null
		const line = value(tangent) as StraightLine
		const [at, other] = touchingFirst(value(a) as Vec, value(b) as Vec, line)
		const found = Circle.fromPointsAndTangent(at, line[1], other)
		return found === null ? null : asCircle({ center: found.center as Vec, radius: found.radius })
	}
)
const makeLineAt = withOptional(
	makeTypedFn(
		[point, angleType],
		lineType,
		(through, angle) => [through as Vec, toward(angle as number, 1)],
		['through', 'angle']
	),
	['angle']
)
/**
 * `line.at` with its angle given: the level line through a place, and the upright one. That is
 * what it comes to one rung down.
 */
const lineAtAngle = (angle: number) =>
	withExpansion(
		makeTypedFn([point], lineType, through => [through as Vec, toward(angle, 1)], ['through']),
		([through]) => (through === undefined ? null : new CallAST(parse('line.at'), [through, lit(angle)]))
	)
const makeLineHorizontal = lineAtAngle(0)
const makeLineVertical = lineAtAngle(90)
/** Where two lines cross, as a place: nothing, where they go the same way and never do. */
const makeLineIntersection = makeTypedFn(
	[lineType, lineType],
	point,
	(a, b) => {
		const [[px, py], [ux, uy]] = a as StraightLine
		const [[qx, qy], [vx, vy]] = b as StraightLine
		const across = ux * vy - uy * vx
		if (Math.abs(across) < 1e-12) return UNIT
		const t = ((qx - px) * vy - (qy - py) * vx) / across
		return [px + ux * t, py + uy * t]
	},
	['a', 'b']
)
/** The place on the line through `through`, going `direction`, nearest `at`. */
const projectedOnto = (at: Vec, [through, direction]: StraightLine): Vec => {
	const length = direction[0] * direction[0] + direction[1] * direction[1]
	if (length === 0) return through
	const [vx, vy] = sub(at, through)
	const along = (vx * direction[0] + vy * direction[1]) / length
	return [through[0] + direction[0] * along, through[1] + direction[1] * along]
}
/**
 * The place on `line` nearest `point`: what is let go on a line stays on it, as near as it can be
 * to where it was, however the line moves. Taken to a place, it is the point that goes, there; taken
 * only across or only down, to where the line is that far across or down.
 */
const makeLineProject = withInverse(
	makeTypedFn([lineType, point], point, (line, at) => projectedOnto(at as Vec, line as StraightLine), ['line', 'point']),
	(index, result, args) => {
		if (index !== 1 || !Array.isArray(result)) return undefined
		const [through, direction] = args[0] as StraightLine
		const given = ([0, 1] as const).filter(i => result[i] !== UNSET)
		if (given.length === 2) return result
		const [i] = given
		if (i === undefined || Math.abs(direction[i]) < 1e-12) return undefined
		const along = ((result[i] as number) - through[i]) / direction[i]
		return [through[0] + direction[0] * along, through[1] + direction[1] * along]
	}
)
/**
 * The line the way `path` goes at the place `at` along it, both ways, for as far as there is:
 * of a straight one, all of it and on past its ends.
 */
const makeLineAlong = withOptional(
	makeTypedFn(
		// From its start, by default: of a straight path, the line is the same wherever it is taken.
		[pathType, number],
		lineType,
		(path, at) => {
			const { origin, angle } = pathRay(pathOf(path), { offset: (at ?? 0) as number })
			return [origin as Vec, toward(angle, 1)]
		},
		['path', 'at']
	),
	['at']
)
withMembers(lineType, {
	fromPoints: withDoc(makeLineFromPoints, 'The line through `from` and `to`, going that way.', 'Line Through Points'),
	at: withDoc(makeLineAt, 'The line `through` a place, going toward `angle`, in degrees.', 'Line at an Angle'),
	horizontal: withDoc(makeLineHorizontal, 'The level line `through` a place, as `line.at` at 0 degrees.', 'Horizontal Line'),
	vertical: withDoc(makeLineVertical, 'The upright line `through` a place, as `line.at` at 90 degrees.', 'Vertical Line'),
	intersection: withDoc(makeLineIntersection, 'The place where the lines `a` and `b` cross, if they do.', 'Intersection', ['cross', 'meet']),
	project: withDoc(makeLineProject, 'The place on `line` nearest `point`.', 'Project onto Line'),
	along: withDoc(
		makeLineAlong,
		'The line the way `path` goes at the place `at` along it, going on both ways: of a straight path, the whole of it and past its ends.',
		'Line Along a Path'
	),
})
/** A line to start from, which says how it is one, for it to have handles to take hold of. */
const lineOfType = withDefaultFrom(
	lineType,
	new RecordAST([['default', parse('(line.fromPoints [0 0] [0 100])')]]),
	{
		ast: new LetAST([], null),
		parent: buildPrelude(),
		bindings: new Map([['line', { ast: host(lineType), env: null }]]),
	}
).type
/** `at`, across `line`: as far from it on the other side, straight across. */
const reflectedAcross = (at: Vec, [through, direction]: StraightLine): Vec => {
	const length = direction[0] * direction[0] + direction[1] * direction[1]
	if (length === 0) return at
	const [vx, vy] = sub(at, through)
	const along = (vx * direction[0] + vy * direction[1]) / length
	const [fx, fy] = [through[0] + direction[0] * along, through[1] + direction[1] * along]
	return [2 * fx - at[0], 2 * fy - at[1]]
}
/**
 * The point across `line` from `point`: its mirror image, which comes to a point. Taken to a
 * place, it is the point that goes, as what is across a line is as far from it on the other side.
 */
const makeReflectPoint = withInverse(
	makeTypedFn([point, lineOfType], point, (at, line) => reflectedAcross(at as Vec, line as StraightLine), ['point', 'line']),
	(index, result, args) => (index === 0 ? reflectedAcross(result as Vec, args[1] as StraightLine) : undefined)
)

withMembers(vec2, {
	scale: makeTypedFn(
		[translationType, number],
		vec2,
		(a, s) => Vec2.scale(a as Vec, s as number),
		['a', 'by']
	),
	lerp: withDoc(makeLerp, 'The place `ratio` of the way from `a` to `b`: past `b` above 1, and back past `a` below 0.', 'Lerp', ['interpolate', 'mix', 'between']),
	midpoint: withDoc(makeMidpoint, 'The place halfway from `a` to `b`.', 'Midpoint', ['middle', 'center', 'half']),
	offset: withDoc(makePointOffset, 'The `point` moved `by` this much, which keeps that far from it as either moves.', 'Offset', ['move', 'shift', 'translate']),
	reflect: withDoc(makeReflectPoint, 'The `point` across `line`: its mirror image.', 'Reflect', ['flip', 'mirror']),
})

/** An arrow from where it starts, as a ray goes one way only. */
export const RAY_ICON = 'ph:arrow-up-right'
/**
 * A ray, going on for ever one way: where it starts, and which way it goes, in degrees. It is
 * what geome calls a Ray, and comes to the matrix whose x-axis goes along it.
 */
export const rayType = withTypeMeta(
	makeRecordType(
		new Map([
			['origin', withTypeMeta(point, new RecordAST([['title', lit('Origin')]]))],
			['angle', angleType],
		])
	),
	new RecordAST([
		['draw', lit('ray')],
		['icon', lit(RAY_ICON)],
		['name', lit('ray')],
		['summary', lit('Ray')],
	])
)
const makeRayFromPoints = makeTypedFn(
	[point, point],
	rayType,
	// Through where it starts, it goes the way it went before, which is along x
	(origin, through) => Ray.fromPoints(origin as Vec, through as Vec) ?? Ray.of(origin as Vec, 0),
	['origin', 'through']
)
const makeRayAt = withOptional(
	makeTypedFn(
		[point, angleType],
		rayType,
		(origin, angle) => Ray.of(origin as Vec, (angle ?? 0) as number),
		['origin', 'angle']
	),
	['angle']
)
const makeRayAlong = withOptional(
	makeTypedFn(
		[pathType, distanceType],
		rayType,
		(path, at) => pathRay(pathOf(path), { offset: (at ?? 0) as number }),
		['path', 'at']
	),
	['at']
)
withMembers(rayType, {
	fromPoints: withDoc(makeRayFromPoints, 'The ray from `origin`, going through `through`.', 'Ray Through Points'),
	at: withDoc(makeRayAt, 'The ray from `origin`, going toward `angle`, in degrees.', 'Ray at an Angle'),
	along: withDoc(makeRayAlong, 'The ray from the place `at` that far along `path`, going the way the path goes there.', 'Ray Along a Path'),
})
const booleanType = evaluate(parse('boolean'), buildPrelude()).value as TypeValue
/** What is across a line, which has to go some way for there to be an other side. */
const acrossIt = (fn: (path: Path, axis: readonly [Vec, Vec]) => Path) =>
	(path: unknown, across: unknown): PathValue => {
		const [through, direction] = across as StraightLine
		return new PathValue(
			direction[0] === 0 && direction[1] === 0
				? pathOf(path)
				: fn(pathOf(path), [through, add(through, direction)])
		)
	}
/** A line down the far side of `path`, that it is on the side of. */
const lineAlongside = (path: unknown): readonly unknown[] => {
	const [[, top], [right, bottom]] = bounds(pathOf(path))
	return [new CallAST(parse('line.fromPoints'), [toAst([right, top], null), toAst([right, bottom], null)])]
}
const makeMirror = withInitial(
	withOptional(
		makeTypedFn(
			[pathType, lineOfType, withDefault(booleanType, false)],
			pathType,
			// Flipped, it keeps the other side, as the line going the other way would, while the line stays as it is.
			(path, across, flip) => {
				const [through, direction] = across as StraightLine
				return acrossIt(mirror)(path, flip === true ? [through, [-direction[0], -direction[1]]] : across)
			},
			['path', 'line', 'flip']
		),
		['flip']
	),
	lineAlongside
)
const makeReflect = withInitial(
	makeTypedFn([pathType, lineOfType], pathType, acrossIt(reflect), ['path', 'line']),
	lineAlongside
)
/** A path to start from, where there is none yet, written as what it is rather than its data. */
const startingAs = (written: string, path: Path): TypeValue => {
	const plain = Object.create(pathType.plain ?? pathType, {
		default: { value: new PathValue(path) },
		defaultAst: { value: parse(written) },
	}) as TypeValue
	return pathType.meta ? withTypeMeta(plain, pathType.meta) : plain
}
/** How many mirrors meet, which are at least the one. */
const mirrorCount = countType(6, 1)
/** The most mirrors, as what is between them gets too thin to see well before that. */
const MOST_MIRRORS = 180
const mirrorsOf = (count: unknown): number =>
	Math.max(1, Math.min(Math.round(finite(count)), MOST_MIRRORS))
const makeKaleidoscope = withInitial(
	withOptional(
		makeTypedFn(
			[pathType, point, mirrorCount, angleType],
			pathType,
			(path, center, count, angle) =>
				new PathValue(kaleidoscope(pathOf(path), center as Vec, mirrorsOf(count), finite(angle))),
			['path', 'center', 'count', 'angle']
		),
		['angle']
	),
	(path: unknown) => [aroundOf(pathOf(path)).middle]
)
/** The corners of a shape that is all straight sides, for a tile to be. */
const cornersOfTile = (path: Path): Vec[] | null => {
	const [curve, ...others] = curvesOf(path)
	if (curve === undefined || others.length > 0 || !curve.closed) return null
	return curve.vertices.every(({ command }) => command === 'L')
		? curve.vertices.map(({ point }) => point as unknown as Vec)
		: null
}
const makeKaleidoscopeTile = withInitial(
	makeTypedFn(
		[
			pathType,
			startingAs('(path.rect [0 0] [100 100])', rectangle([0, 0], [100, 100])),
			withDefault(rectType, new RectValue([-100, -100], [300, 300])),
		],
		pathType,
		(path, cell, area) => {
			const corners = cornersOfTile(pathOf(cell))
			if (corners === null) return path
			const [from, to] = cornersOf(area as RectValue)
			try {
				return new PathValue(kaleidoscopeTile(pathOf(path), corners, [from, to]))
			} catch {
				// Not a shape whose reflections fit together, which it may be on the way to.
				return path
			}
		},
		['path', 'cell', 'area']
	),
	(path: unknown) => {
		const [[left, top], [right, bottom]] = bounds(pathOf(path))
		const [width, height] = [right - left, bottom - top]
		// What has no width or no height has as much of one as of the other, for there to be a tile.
		const [w, h] = [width || height || 100, height || width || 100]
		return [
			new CallAST(parse('path.rect'), [toAst([left, top], null), toAst([w, h], null)]),
			new CallAST(parse('rect'), [toAst([left - w, top - h], null), toAst([w * 3, h * 3], null)]),
		]
	}
)
const lengthOf = (value: number): TypeValue => withDefault(lengthType, value)
/** How far to either side, as a wave goes, where less than nothing is the other side first. */
const signedLengthOf = (value: number): TypeValue => withDefault(signedLengthType, value)
/** As many turns as a path can be given and still be drawn. */
const MOST_TURNS = 10000
const makeZigzag = withOptional(
	makeTypedFn(
		[pathType, signedLengthOf(5), lengthOf(20), withDefault(booleanType, false), withDefault(number, 0)],
		pathType,
		(path, amplitude, wavelength, smooth, phase) => {
			const along = pathOf(path)
			// As short as is said, of a length that is not too many turns: there are two to a wavelength.
			const shortest = (2 * pathLength(along)) / MOST_TURNS
			return new PathValue(
				zigzag(along, amplitude as number, Math.max(wavelength as number, shortest), {
					smooth: (smooth ?? false) as boolean,
					phase: (phase ?? 0) as number,
				})
			)
		},
		['path', 'amplitude', 'wavelength', 'smooth', 'phase']
	),
	['smooth', 'phase']
)
const makeWave = withOptional(
	makeTypedFn(
		[
			pathType,
			signedLengthOf(5),
			lengthOf(40),
			withDefault(angleType, 0),
			withDefault(angleType, 0),
			withDefault(point, [0, 0]),
			toleranceType,
		],
		pathType,
		(path, amplitude, wavelength, phase, angle, origin, tolerance) =>
			new PathValue(
				wave(pathOf(path), amplitude as number, wavelength as number, {
					phase: (phase ?? 0) as number,
					angle: (angle ?? 0) as number,
					origin: (origin ?? [0, 0]) as Vec,
					tolerance: toleranceOf(tolerance),
				})
			),
		['path', 'amplitude', 'wavelength', 'phase', 'angle', 'origin', 'tolerance']
	),
	['phase', 'angle', 'origin', 'tolerance']
)
const makeTwirl = withInitial(
	withOptional(
		makeTypedFn(
			[pathType, point, lengthType, withDefault(angleType, 90), toleranceType],
			pathType,
			(path, center, radius, angle, tolerance) =>
				new PathValue(
					twirl(pathOf(path), center as Vec, radius as number, angle as number, {
						tolerance: toleranceOf(tolerance),
					})
				),
			['path', 'center', 'radius', 'angle', 'tolerance']
		),
		['tolerance']
	),
	(path: unknown) => {
		const { middle, reach } = aroundOf(pathOf(path))
		return [middle, reach * 1.5]
	}
)
const makeBulge = withInitial(
	withOptional(
		makeTypedFn(
			[pathType, point, lengthType, withDefault(number, 0.5), toleranceType],
			pathType,
			(path, center, radius, strength, tolerance) =>
				new PathValue(
					bulge(pathOf(path), center as Vec, radius as number, strength as number, {
						tolerance: toleranceOf(tolerance),
					})
				),
			['path', 'center', 'radius', 'strength', 'tolerance']
		),
		['tolerance']
	),
	(path: unknown) => {
		const { middle, reach } = aroundOf(pathOf(path))
		return [middle, reach * 1.5]
	}
)
/** Which cells a shape fills: those it gets into, those it has the center of, or those it covers. */
const pixelateModeType = enumOf({
	center: 'ph:crosshair',
	overlap: 'ph:selection-all',
	full: 'ph:square-fill',
})
/** Where the outline of the cells has anchors: where it turns, or at every cell along it too. */
const pixelateAnchorsType = enumOf({
	corners: 'ph:corners-out',
	cells: 'ph:dots-nine',
})
/** How much of a QR code can be lost and it still reads: about 7, 15, 25 and 30 percent. */
const qrLevelType = withDefault(
	enumOf({
		L: 'ph:cell-signal-low',
		M: 'ph:cell-signal-medium',
		Q: 'ph:cell-signal-high',
		H: 'ph:cell-signal-full',
	}),
	'M'
)
/** Where the outline of a QR code has anchors: where it turns, at every module, or at every one but in the finders. */
const qrAnchorsType = enumOf({
	corners: 'ph:corners-out',
	cells: 'ph:dots-nine',
	cellsButFinders: 'ph:qr-code',
})
const makeQr = withOptional(
	makeTypedFn(
		[point, sideType, withDefault(stringType, 'https://glisp.app'), qrLevelType, qrAnchorsType],
		pathType,
		(origin, side, text, level, anchors) => {
			const modules = qrModules(String(text ?? ''), QR_LEVELS.includes(level as QrLevel) ? (level as QrLevel) : 'M')
			if (modules === null) return new PathValue(empty)
			const along = anchors === 'cells' || (anchors === 'cellsButFinders' && outsideFinders(modules.length))
			const loops = qrOutline(modules, origin as Vec, (side as number) / modules.length, along)
			return new PathValue(loops.length === 0 ? empty : merge(loops.map(loop => polygon(...(loop as Vec[])))))
		},
		['origin', 'size', 'text', 'level', 'anchors']
	),
	['level', 'anchors']
)
/** What is added before one character: where it is in the text, and how much, in thousandths of an em. */
export type Kern = readonly [index: number, amount: number]

/** Kerning as it is written, with nothing said twice and nothing said to be nothing, in the order of the text. */
export const kerningWritten = (kerning: ReadonlyMap<number, number>): Kern[] =>
	[...kerning].filter(([, amount]) => amount !== 0).sort(([a], [b]) => a - b)

const kerningOf = (written: unknown): Map<number, number> =>
	new Map(((written ?? []) as Kern[]).filter(pair => Array.isArray(pair) && pair.length >= 2).map(([index, amount]) => [index, amount]))

/** What text says and what it is set in, which is all of it but where it goes. */
interface Setting {
	readonly text: string
	readonly size: number
	readonly font: string
	readonly letterSpacing: number
	/** What is added before single characters, by where each is in the text. */
	readonly kerning: ReadonlyMap<number, number>
	/** Where along the axes of a variable font it is set, by tag: `{wght: 700}`. */
	readonly variation: Variation
	/** Which side its lines are set from. */
	readonly align: TextAlign
	/** What of it is level with where it is set from: of its box, for text in one. */
	readonly verticalAlign: VerticalAlign
}

const TEXT_ALIGNS = ['left', 'center', 'right'] as const
const VERTICAL_ALIGNS = ['baseline', 'top', 'capHeight', 'xHeight', 'middle', 'bottom'] as const
type VerticalAlign = (typeof VERTICAL_ALIGNS)[number]

/** Where along axes is said, of what was written: each axis that is given a number, in the order of its tags. */
const variationOf = (written: unknown): Variation =>
	written === null || typeof written !== 'object' || Array.isArray(written)
		? {}
		: Object.fromEntries(
				Object.entries(written)
					.filter((entry): entry is [string, number] => typeof entry[1] === 'number' && Number.isFinite(entry[1]))
					.sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
			)

/** What says how text is set, in the order it is written. */
const TEXT_STYLE_KEYS = ['size', 'font', 'letterSpacing', 'variation', 'align', 'verticalAlign'] as const
/** How large text is, and how it is level with where it is set from, where its style does not say: text in a box is smaller, from its top. */
interface StyleUnsaid {
	readonly size: number
	readonly verticalAlign: VerticalAlign
}
const TEXT_UNSAID: StyleUnsaid = { size: 48, verticalAlign: 'baseline' }
const BOX_UNSAID: StyleUnsaid = { size: 24, verticalAlign: 'top' }

/** What a style of text says, of what it is given: a record of some of it, or nothing. */
const styleGiven = (style: unknown): Readonly<Record<string, unknown>> =>
	style !== null && typeof style === 'object' && !Array.isArray(style) && !isTypeValue(style) ? (style as Record<string, unknown>) : {}

/**
 * How text is set, from what is given for it after where it goes, as `text` and `textBox` both take
 * it: what it says, how it is set, as a style of text, and what is added before single characters.
 * A part of the style that is not what it should be is as if it were not said.
 */
const settingOf = ([text, style, kerning]: readonly unknown[], unsaid: StyleUnsaid): Setting => {
	const { size, font, letterSpacing, variation, align, verticalAlign } = styleGiven(style)
	return {
		text: String(text ?? ''),
		size: typeof size === 'number' ? size : unsaid.size,
		font: typeof font === 'string' ? font : DEFAULT_FONT,
		letterSpacing: typeof letterSpacing === 'number' ? letterSpacing : 0,
		kerning: kerningOf(kerning),
		variation: variationOf(variation),
		align: TEXT_ALIGNS.includes(align as TextAlign) ? (align as TextAlign) : 'left',
		verticalAlign: VERTICAL_ALIGNS.includes(verticalAlign as VerticalAlign) ? (verticalAlign as VerticalAlign) : unsaid.verticalAlign,
	}
}

/**
 * Text as it is set: a path, as its outlines, which whatever takes a path reads it as, and
 * still the text it was set from, with its glyphs, for what goes by the character.
 */
export class TextValue extends PathValue {
	constructor(
		path: Path,
		/** The glyphs of the line, from its origin, or null if there was no font to set it in. */
		readonly glyphs: Glyphs | null,
		readonly origin: Vec,
		readonly setting: Setting
	) {
		super(path)
	}

	/** What of it is level with where it is set from, if nothing is said. */
	protected readonly verticalAlignUnsaid: VerticalAlign = 'baseline'

	/** What it says. */
	get text(): string {
		return this.setting.text
	}

	/**
	 * What is written of it after where it goes: what it says, its style, with nothing of what is as
	 * it is unsaid but its size and its font, and what is added before single characters, if anything.
	 */
	protected written(): AST[] {
		const { text, size, font, letterSpacing, kerning, variation, align, verticalAlign } = this.setting
		const kerned = kerningWritten(kerning)
		const style = new RecordAST([
			['size', lit(size)],
			['font', lit(font)],
			...(letterSpacing === 0 ? [] : [['letterSpacing', lit(letterSpacing)] as const]),
			...(Object.keys(variation).length === 0 ? [] : [['variation', toAst(variation, null)] as const]),
			...(align === 'left' ? [] : [['align', lit(align)] as const]),
			...(verticalAlign === this.verticalAlignUnsaid ? [] : [['verticalAlign', lit(verticalAlign)] as const]),
		])
		return [lit(text), style, ...(kerned.length === 0 ? [] : [toAst(kerned, null)])]
	}

	override [AS_SOURCE](): AST {
		return callOf('text', [toAst(this.origin, null), ...this.written()])
	}
}

export const isText = (value: unknown): value is TextValue => value instanceof TextValue

/**
 * What shows that text is selected or pointed at: the baseline of each of its lines, in place
 * of the outline of every letter, which is too much to look at.
 */
export function baselinesOf({ glyphs, origin: [x, y] }: Pick<TextValue, 'glyphs' | 'origin'>): Path | null {
	const lines = (glyphs?.lines ?? []).filter(({ width }) => width > 0)
	if (lines.length === 0) return null
	return merge(lines.map(each => line([x + each.x, y + each.y], [x + each.x + each.width, y + each.y])))
}

/** The name of a font, which is the one that comes with the app until another is said. */
const fontType = withTypeMeta(
	withDefault(stringType, DEFAULT_FONT),
	new RecordAST([
		['name', lit('font')],
		['icon', lit('ph:text-aa')],
		// Picked from the fonts there are, which the app lists.
		['choicesFrom', lit('fonts')],
	])
)

/** The outlines of text as set, moved to where it is set from: nothing, for none. */
const outlinesOf = (glyphs: Glyphs | null, [x, y]: Vec): Path => {
	if (glyphs === null) return empty
	return setOnce(outlinesSet, glyphs, `${x},${y}`, () => {
		const outlines = toPath(glyphs)
		return outlines.curves.length === 0 ? empty : transform(outlines as unknown as Path, [1, 0, 0, 1, x, y])
	})
}
const outlinesSet = new WeakMap<Glyphs, Map<string, Path>>()

/**
 * The font text is set in: the one named, or, while that is yet to come or not to be had, the one
 * that comes with the app. Undefined while there is nothing to set it in yet.
 */
const fontFor = ({ font: name, variation }: Setting): Font | undefined => {
	const font = fontNamed(name)
	// What the font named has no axis for says nothing, as it does of the font that stands in for it.
	return font === undefined ? fontNamed(DEFAULT_FONT) : varied(font, { ...font.variation, ...variation })
}

/**
 * What was set of late, by what it was set on and how. Setting text is shaping it, which takes
 * long, and the same text is set again whenever it is taken hold of, pointed at or measured.
 */
const SET_KEPT = 256
function setOnce<On extends object, Set>(kept: WeakMap<On, Map<string, Set>>, on: On, how: string, set: () => Set): Set {
	let byHow = kept.get(on)
	if (byHow === undefined) kept.set(on, (byHow = new Map()))
	if (byHow.has(how)) return byHow.get(how)!
	if (byHow.size >= SET_KEPT) byHow.clear()
	const made = set()
	byHow.set(how, made)
	return made
}
const howSet = ({ text, size, letterSpacing, kerning, align, verticalAlign }: Setting): string =>
	JSON.stringify([text, size, letterSpacing, kerningWritten(kerning), align, verticalAlign])
const typeStyleOf = (font: Font, { size, letterSpacing, kerning, align }: Setting) => ({ font, fontSize: size, letterSpacing, kerning, textAlign: align })

/**
 * How far down a line of text is set from where it is said to be, for what of it is level with
 * that: its baseline, the top or the bottom of all its lines or the middle of them, or as high
 * as its capitals or its small letters reach on the first.
 */
function downFor({ verticalAlign }: Setting, font: Font, set: Glyphs): number {
	const scale = set.ascent / font.ascender
	const below = (set.lines.length - 1) * set.lineHeight + set.descent
	switch (verticalAlign) {
		case 'top':
			return set.ascent
		case 'capHeight':
			return font.capHeight * scale
		case 'xHeight':
			return font.xHeight * scale
		case 'middle':
			return (set.ascent - below) / 2
		case 'bottom':
			return -below
		default:
			return 0
	}
}

/**
 * How far down the lines of a box are moved from its top, in a box `height` tall: to its middle
 * or its bottom, or for the capitals or the small letters of the first line to reach its top.
 */
function downInBox({ verticalAlign }: Setting, font: Font, set: Glyphs, height: number): number {
	const scale = set.ascent / font.ascender
	const tall = (set.lines.length - 1) * set.lineHeight + set.ascent + set.descent
	switch (verticalAlign) {
		case 'capHeight':
			return (font.capHeight - font.ascender) * scale
		case 'xHeight':
			return (font.xHeight - font.ascender) * scale
		case 'middle':
			return (height - tall) / 2
		case 'bottom':
			return height - tall
		default:
			return 0
	}
}

const linesSet = new WeakMap<Font, Map<string, Glyphs>>()

/** The line of text as it is set, or null while there is no font to set it in. */
function lineOf(setting: Setting): Glyphs | null {
	const font = fontFor(setting)
	return font === undefined
		? null
		: setOnce(linesSet, font, howSet(setting), () => {
				const set = layout(setting.text, typeStyleOf(font, setting))
				return moved(set, 0, downFor(setting, font, set))
			})
}

/** What is added before single characters of text: where each is in it, and how much, in thousandths of an em. */
const kerningType = withDefault(makeTupleType([], makeTupleType([number, number])), [])

/**
 * Where along the axes of a variable font text is set, by the tag of each: `{wght: 700 slnt: -10}`.
 * An axis that is not said is where the font has it, and one the font has not got says nothing.
 */
const variationType = withDefault(makeRecordType(new Map()), {})

/** Which side the lines of text are set from. */
const textAlignType = withDefault(
	enumOf({
		left: 'ph:text-align-left',
		center: 'ph:text-align-center',
		right: 'ph:text-align-right',
	}),
	'left'
)
/**
 * What of text is level with where it is set from: its baseline, the top, the middle or the
 * bottom of its lines, or as high as its capitals or its small letters reach. In a box, it is
 * the top, the middle or the bottom of the box that the lines are at, or the top of the box
 * that the capitals or the small letters of the first line reach.
 */
const verticalAlignType = enumOf({
	baseline: 'ph:text-a-underline',
	top: 'ph:align-top-simple',
	capHeight: 'ph:text-t',
	xHeight: 'ph:x',
	middle: 'ph:align-center-vertical-simple',
	bottom: 'ph:align-bottom-simple',
})

/**
 * How text is set, as a record that says some of it or none: how large, in what font, with how much
 * after each character, where along the axes of a variable font, and from which side and level.
 * It is a value of its own, to be called something and referred to by any text, as a paint is.
 */
/** What a part of a style of text is shown as, and says of itself to whoever points at it. */
const styled = (type: TypeValue, icon: string, doc: string): TypeValue =>
	withTypeMeta(type, new RecordAST([...(type.meta?.fields ?? []).filter(field => 'kind' in field || (field[0] !== 'icon' && field[0] !== 'doc')), ['icon', lit(icon)], ['doc', lit(doc)]]))
export const textStyleType = withTypeMeta(
	makeRecordType(
		new Map<string, TypeValue>([
			['size', styled(withDefault(sideType, TEXT_UNSAID.size), 'mdi:format-size', 'How large the text is: the height of an em of its font.')],
			['font', styled(fontType, 'ph:text-aa', 'The font the text is set in, by its name.')],
			['letterSpacing', styled(numberOf(0), 'mdi:format-letter-spacing', 'How much is added after each character.')],
			['variation', styled(variationType, 'ph:sliders-horizontal', 'Where along the axes of a variable font the text is set, by the tag of each, as `{wght: 700}`.')],
			['align', styled(textAlignType, 'ph:text-align-left', 'Which side the lines of the text are set from.')],
			['verticalAlign', styled(verticalAlignType, 'ph:align-top-simple', 'What of the text is level with where it is set from.')],
		]),
		new Set<string>(TEXT_STYLE_KEYS)
	),
	new RecordAST([
		['icon', lit('ph:text-aa')],
		['name', lit('text style')],
		['summary', lit('Text Style')],
	])
)
/** The same type, which any record is let into, a part of it that is not what it should be being as if unsaid. */
const textStyleGivenType = Object.create(textStyleType, {
	fits: { value: (value: unknown) => value !== null && typeof value === 'object' && !Array.isArray(value) && !isTypeValue(value) },
	// Unsaid, it says nothing, for what takes it to go by what it would be itself: text in a box is smaller.
	default: { value: {} },
}) as TypeValue
/** What text takes after where it goes, and which of that need not be said. */
const settingTypes = [withDefault(stringType, 'Text'), textStyleGivenType, kerningType]
const SETTING_NAMES = ['text', 'style', 'kerning']
const SETTING_OPTIONAL = ['style', 'kerning']

const makeText = withOptional(
	makeTypedFn(
		[point, ...settingTypes],
		pathType,
		(origin, ...rest) => {
			const setting = settingOf(rest, TEXT_UNSAID)
			const glyphs = lineOf(setting)
			return new TextValue(outlinesOf(glyphs, origin as Vec), glyphs, origin as Vec, setting)
		},
		['origin', ...SETTING_NAMES]
	),
	SETTING_OPTIONAL
)
/** Text set in a box, which is the inside of a path: its lines break to stay in it. */
export class TextBoxValue extends TextValue {
	constructor(
		path: Path,
		glyphs: Glyphs | null,
		readonly outline: unknown,
		origin: Vec,
		setting: Setting
	) {
		super(path, glyphs, origin, setting)
	}

	protected override readonly verticalAlignUnsaid: VerticalAlign = 'top'

	override [AS_SOURCE](): AST {
		return callOf('textBox', [toAst(this.outline, null), ...this.written()])
	}
}

/** How finely an outline is taken for straight, to find where the lines of text in it can go. */
const BOX_TOLERANCE = 0.25

/**
 * Where a line can go inside `outline`, for a line from `top` to `bottom`: the widest stretch
 * that is inside all the way down it, going by where a level line crosses the outline an odd
 * number of times.
 */
function roomIn(loops: readonly (readonly Vec[])[], top: number, bottom: number): Room | null {
	/** The stretches of a level line at `y` that are inside. */
	const insideAt = (y: number): [number, number][] => {
		const crossings: number[] = []
		for (const loop of loops) {
			for (const [i, [x1, y1]] of loop.entries()) {
				const [x2, y2] = loop[(i + 1) % loop.length]!
				if (y1 <= y !== y2 <= y) crossings.push(x1 + ((y - y1) * (x2 - x1)) / (y2 - y1))
			}
		}
		crossings.sort((a, b) => a - b)
		const stretches: [number, number][] = []
		for (let i = 0; i + 1 < crossings.length; i += 2) stretches.push([crossings[i]!, crossings[i + 1]!])
		return stretches
	}
	// Inside at each of a few levels down the line, which is as good as all the way for an outline
	// that does not turn within the height of a line.
	const LEVELS = 5
	let common = insideAt(top)
	for (let i = 1; i < LEVELS; i++) {
		const next = insideAt(top + ((bottom - top) * i) / (LEVELS - 1))
		common = common.flatMap(([a, b]) =>
			next.flatMap(([c, d]): [number, number][] => (Math.max(a, c) < Math.min(b, d) ? [[Math.max(a, c), Math.min(b, d)]] : []))
		)
	}
	const [widest] = common.sort(([a, b], [c, d]) => d - c - (b - a))
	return widest === undefined ? null : { x: widest[0], width: widest[1] - widest[0] }
}

/** Text as set in a box: its lines, from the top of what is around the outline. */
interface BoxSet {
	readonly glyphs: Glyphs
	readonly top: number
}
const boxesSet = new WeakMap<Path, Map<string, BoxSet | null>>()
/** A number for each font there is, to tell them apart in what a box was set by. */
const fontNumbers = new WeakMap<Font, number>()
let fontCount = 0
const numberOfFont = (font: Font): number => fontNumbers.get(font) ?? (fontNumbers.set(font, ++fontCount), fontCount)

/** The text of a box as it is set, from the top of what is around the outline, or null while there is no font. */
function boxLinesOf(outline: Path, setting: Setting): BoxSet | null {
	const font = fontFor(setting)
	if (font === undefined || !(setting.size > 0)) return null
	return setOnce(boxesSet, outline, `${numberOfFont(font)}:${howSet(setting)}`, () => {
		const [[, top], [, bottom]] = bounds(outline)
		if (!Number.isFinite(top)) return null
		const loops = curvesOf(flatten(outline, BOX_TOLERANCE))
			.filter(({ closed, vertices }) => closed && vertices.length > 2)
			.map(({ vertices }) => vertices.map(({ point }) => point as unknown as Vec))
		const set = layoutIn(setting.text, typeStyleOf(font, setting), (from, to) => roomIn(loops, top + from, top + to), bottom - top)
		return { glyphs: moved(set, 0, downInBox(setting, font, set, bottom - top)), top }
	})
}

const makeTextBox = withOptional(
	makeTypedFn(
		[pathType, ...settingTypes],
		pathType,
		(outline, ...rest) => {
			const setting = settingOf(rest, BOX_UNSAID)
			const set = boxLinesOf(pathOf(outline), setting)
			const origin: Vec = [0, set?.top ?? 0]
			return new TextBoxValue(outlinesOf(set?.glyphs ?? null, origin), set?.glyphs ?? null, outline, origin, setting)
		},
		['outline', ...SETTING_NAMES]
	),
	SETTING_OPTIONAL
)
const makePixelate = withInitial(
	withOptional(
		makeTypedFn(
			[pathType, withDefault(rectType, new RectValue([0, 0], [10, 10])), pixelateModeType, pixelateAnchorsType],
			pathType,
			(path, cell, mode, anchors) => {
				try {
					return new PathValue(
						pixelate(pathOf(path), cornersOf(cell as RectValue) as [Vec, Vec], {
							mode: (mode ?? 'center') as PixelateMode,
							anchors: (anchors ?? 'corners') as PixelateAnchors,
						})
					)
				} catch {
					// A cell with no size, or too small for how far the shape goes, which it may be on the way to.
					return path
				}
			},
			['path', 'cell', 'mode', 'anchors']
		),
		['mode', 'anchors']
	),
	(path: unknown) => {
		const [[left, top], [right, bottom]] = bounds(pathOf(path))
		const side = Math.max(right - left, bottom - top) / 16 || 10
		return [new CallAST(parse('rect'), [toAst([left, top], null), toAst([side, side], null)])]
	}
)
const makeDash = withOptional(
	makeTypedFn(
		[pathType, withDefault(makeTupleType([], number), [10, 5]), withDefault(number, 0)],
		pathType,
		(path, pattern, offset) =>
			new PathValue(dash(pathOf(path), pattern as number[], { offset: (offset ?? 0) as number })),
		['path', 'pattern', 'offset']
	),
	['offset']
)
/** As many times as a matrix can be applied and still be drawn, either way. */
const MOST_TIMES = 1000
const timesType = (times: number): TypeValue =>
	withTypeMeta(withDefault(intType, times), new RecordAST([['step', lit(1)]]))
/** `path` with `m` applied each whole number of times from `from` to `to`, going back by its inverse. */
function replicated(path: Path, m: Mat, from: number, to: number): Path {
	const times = (n: number): number => Math.max(-MOST_TIMES, Math.min(Math.round(n), MOST_TIMES))
	const first = Math.min(times(from), times(to))
	const last = Math.max(times(from), times(to))
	const inverse = first < 0 ? (Mat2d.invert(m) as unknown as Mat | null) : null
	const after = (a: Mat, b: Mat): Mat => Mat2d.mul(a, b) as unknown as Mat
	const I = Mat2d.I as unknown as Mat
	const copies: Path[] = []
	// Outward from the path itself, each from the one before it.
	for (let n = 0, at = I; n <= last; n++, at = after(at, m)) {
		if (n >= first) copies.push(transform(path, at))
	}
	if (inverse !== null) {
		for (let n = 1, at = inverse; n <= -first; n++, at = after(at, inverse)) {
			if (-n <= last) copies.unshift(transform(path, at))
		}
	}
	return merge(copies)
}
/** The same matrix, starting as what is easiest to read of one: moving a little to the right. */
const nextCopyType = withDefaultFrom(
	mat2d,
	new RecordAST([['default', parse('(mat2d.trs [50 0])')]]),
	{
		ast: new LetAST([], null),
		parent: buildPrelude(),
		bindings: new Map([['mat2d', { ast: host(mat2d), env: null }]]),
	}
).type
const makeReplicate = makeTypedFn(
	[pathType, nextCopyType, timesType(0), timesType(3)],
	pathType,
	(path, by, from, to) =>
		new PathValue(replicated(pathOf(path), by as Mat, from as number, to as number)),
	['path', 'by', 'from', 'to']
)
/** `a`, as many steps as it is given between, and `b`, as one path. */
const makeBlendSteps = makeTypedFn(
	[
		pathType,
		pathType,
		countType(3),
	],
	pathType,
	(a, b, steps) => {
		const [from, to] = [pathOf(a), pathOf(b)]
		const between = Math.max(0, Math.min(Math.round(steps as number), MOST_TIMES))
		return new PathValue(merge([from, ...blendSeries(from, to, between), to]))
	},
	['a', 'b', 'steps']
)
/** How copies go along a path: by itself, it is whatever has no copy on top of another. */
const repeatAlignType = enumOf({
	auto: 'mdi:auto-fix',
	uniform: 'mdi:distribute-horizontal-center',
	start: 'mdi:align-horizontal-left',
	center: 'mdi:align-horizontal-center',
	end: 'mdi:align-horizontal-right',
})
const makeRepeatAlong = withOptional(
	makeTypedFn(
		[
			startingAs('(path.circle [0 0] 100)', circle([0, 0], 100)),
			startingAs('(path.circle [0 0] 10)', circle([0, 0], 10)),
			countType(10),
			withDefault(number, 0),
			withDefault(booleanType, true),
			repeatAlignType,
			withDefault(nonNegativeType, 0),
		],
		pathType,
		(along, stamp, count, offset, rotate, align, spacing) => {
			const path = pathOf(along)
			const shape = pathOf(stamp)
			const [[left, top], [right, bottom]] = bounds(shape)
			// A shape is drawn somewhere, and it is its middle that goes on the path.
			const centered = Number.isFinite(left)
				? transform(shape, Mat2d.fromTranslation([-(left + right) / 2, -(top + bottom) / 2]))
				: shape
			const closes = path.curves.length === 1 && path.curves[0]!.closed
			return new PathValue(
				repeatAlong(path, centered, {
					count: Math.min(Math.round((count ?? 10) as number), MOST_TIMES),
					// As far as it takes each, of a length that is not too many of them.
					...(((spacing ?? 0) as number) > 0
						? { spacing: Math.max(spacing as number, pathLength(path) / MOST_TIMES) }
						: {}),
					offset: (offset ?? 0) as number,
					rotate: (rotate ?? true) as boolean,
					align: ((align ?? 'auto') === 'auto' ? (closes ? 'start' : 'uniform') : align) as RepeatAlongOptions['align'],
				})
			)
		},
		['path', 'stamp', 'count', 'offset', 'rotate', 'align', 'spacing']
	),
	['count', 'offset', 'rotate', 'align', 'spacing']
)
const makeShadow = makeTypedFn(
	[pathType, withDefault(translationType, [40, 40])],
	pathType,
	(path, by) => {
		const [x, y] = by as Vec
		const length = Math.hypot(x, y)
		const casting = pathOf(path)
		return new PathValue(length === 0 ? casting : heavyPath('shadow', [casting, [x, y], length], casting))
	},
	['path', 'by']
)
const makeShadowFrom = withInitial(
	makeTypedFn(
		[pathType, point, withDefault(number, 2)],
		pathType,
		(path, light, scale) => {
			const casting = pathOf(path)
			return new PathValue(heavyPath('shadowFrom', [casting, light as Vec, scale as number], casting))
		},
		['path', 'light', 'scale']
	),
	(path: unknown) => {
		const [[left, top]] = bounds(pathOf(path))
		return [[left - 40, top - 40]]
	}
)
/** How far a ray that hits nothing goes on, past anywhere to look. */
const RAY_REACH = 20000
const makeRay = withInitial(
	makeTypedFn(
		[pathType, point, point],
		pathType,
		(path, from, through) => {
			const start = from as Vec
			const way = sub(through as Vec, start)
			if (way[0] === 0 && way[1] === 0) return new PathValue(empty)
			const hit = raycast(pathOf(path), start, way)[0]
			const by = RAY_REACH / Math.hypot(way[0], way[1])
			return new PathValue(
				line(start, hit?.point ?? [start[0] + way[0] * by, start[1] + way[1] * by])
			)
		},
		['path', 'from', 'through']
	),
	(path: unknown) => {
		const [[left, top], [right, bottom]] = bounds(pathOf(path))
		const y = (top + bottom) / 2
		return [
			[left - 40, y],
			[(left + right) / 2, y],
		]
	}
)
const makeSubdivide = makeTypedFn(
	[
		pathType,
		countType(2, 1),
	],
	pathType,
	(path, division) => new PathValue(subdivide(pathOf(path), Math.min(division as number, MOST_TIMES))),
	['path', 'division']
)
/**
 * As near a curve as its straight lines are kept, at the nearest: with nothing allowed between
 * them, a curve would be cut in two again and again for as long as it could be, which is millions
 * of points, and nothing to see for it.
 */
const FINEST_FLAT = 0.001
const flatTolerance = (tolerance: unknown): number => Math.max(FINEST_FLAT, Math.abs(finite(tolerance ?? 1)))

const makeFlatten = withExpansion(
	makeTypedFn(
		[pathType, withDefault(number, 1)],
		pathType,
		(path, tolerance) => new PathValue(flatten(pathOf(path), flatTolerance(tolerance))),
		['path', 'tolerance']
	),
	// The straight lines it comes to, through their points: a polygon, where it goes back to where it
	// began. A path of more than one curve is no one of them.
	([path, tolerance], { value }) => {
		if (path === undefined) return null
		const flat = flatten(pathOf(value(path)), flatTolerance(tolerance === undefined ? 1 : value(tolerance)))
		const [curve, ...others] = flat.curves
		if (curve === undefined || others.length > 0 || curve.vertices.length < 2) return null
		const exact = (n: number) => Math.round(n * 1000) / 1000
		const points = curve.vertices.map(({ point }) => toAst([exact(point[0]), exact(point[1])], null))
		return callOf(curve.closed ? 'polygon' : 'polyline', points)
	}
)
const makeReverse = makeTypedFn([pathType], pathType, path => new PathValue(reverse(pathOf(path))), ['path'])
const makeToCubicBezier = makeTypedFn([pathType], pathType, path => new PathValue(toCubicBezier(pathOf(path))), ['path'])
/** As few points as come within `tolerance` of it, with curves between them. */
const makeSimplify = makeTypedFn(
	[pathType, withDefault(number, 1)],
	pathType,
	(path, tolerance) => new PathValue(simplify(pathOf(path), { tolerance: Math.max(tolerance as number, 1e-3) })),
	['path', 'tolerance']
)
/** How far along a path a place on it is, from 0 at its start to 1 at its end, by length. */
const unitOf = (path: Path, at: Vec): number => {
	const total = pathLength(path)
	const found = nearest(path, at)
	if (found === null || total === 0) return 0
	return Math.min(1, Math.max(0, pathLength(trim(path, 0, found.location, false)) / total))
}
const clampedUnit = (n: unknown): number => Math.min(1, Math.max(0, finite(n)))
const makeTrim = withOptional(
	makeTypedFn(
		[pathType, withDefault(percentType, 0), withDefault(percentType, 1)],
		pathType,
		// From further along than it goes to, a closed path goes on round past where it starts.
		(path, start, end) => new PathValue(trim(pathOf(path), clampedUnit(start ?? 0), clampedUnit(end ?? 1))),
		['path', 'start', 'end']
	),
	['start', 'end']
)
/** Each open curve closed, by a straight line from where it ends back to where it starts. */
const makeClose = makeTypedFn([pathType], pathType, path => new PathValue(close(pathOf(path))), ['path'])
/** Half a circle from `start` round to `end`, and straight back, unless it is left open. */
const makeSemicircle = withOptional(
	makeTypedFn(
		[point, point, withDefault(booleanType, true)],
		pathType,
		(start, end, closed) => new PathValue(semicircle(start as Vec, end as Vec, closed as boolean)),
		['start', 'end', 'closed']
	),
	['closed']
)
/** Through the same anchors, with no corner at any of them: each has its handles from where its neighbours are. */
const makeBalloon = withOptional(
	makeTypedFn(
		[pathType, withDefault(ratioType, 1)],
		pathType,
		(path, tension) => new PathValue(balloon(pathOf(path), { tension: Math.max(0, typeof tension === 'number' ? tension : 1) })),
		['path', 'tension']
	),
	['tension']
)
const makeSmooth = withOptional(
	makeTypedFn(
		[pathType, withDefault(percentType, 0.5)],
		pathType,
		(path, factor) => new PathValue(smooth(pathOf(path), { factor: clampedUnit(factor) })),
		['path', 'factor']
	),
	['factor']
)
/** Its curves as arcs of circles, each within `tolerance` of where the curve was. */
const makeArcify = withOptional(
	makeTypedFn(
		[pathType, withDefault(number, 0.05)],
		pathType,
		(path, tolerance) => new PathValue(arcify(pathOf(path), { tolerance: Math.max(finite(tolerance), 1e-3) })),
		['path', 'tolerance']
	),
	['tolerance']
)
/** Without what adds nothing to its shape: points on top of each other, or in a line with their neighbours. */
const makeCleanup = withOptional(
	makeTypedFn(
		[pathType, withDefault(number, 1e-6)],
		pathType,
		(path, tolerance) => new PathValue(cleanup(pathOf(path), { tolerance: Math.max(finite(tolerance), 0) })),
		['path', 'tolerance']
	),
	['tolerance']
)
/** Which parts count as inside, where a path goes over itself: all it goes round, or every other one. */
const fillRuleType = enumOf({
	nonzero: 'ph:square-fill',
	evenodd: 'ph:checkerboard',
})
/** The same area, as outlines that do not cross or lie over each other. */
const makeNormalizeWinding = withOptional(
	makeTypedFn(
		[pathType, fillRuleType],
		pathType,
		(path, fillRule) => new PathValue(normalizeWinding(pathOf(path), { fillRule: (fillRule ?? 'nonzero') as 'nonzero' | 'evenodd' })),
		['path', 'fillRule']
	),
	['fillRule']
)
/** How a path is fitted into an area: all of it inside, all of the area covered, or stretched to its sides. */
const fitModeType = enumOf({
	contain: 'ph:arrows-in',
	cover: 'ph:arrows-out',
	stretch: 'ph:arrows-out-line-horizontal',
})
/** Scaled and moved into `area`, by `mode`, and where there is room left, as far across and down it as it says. */
const makeFitInto = withOptional(
	makeTypedFn(
		[pathType, withDefault(rectType, new RectValue([0, 0], [100, 100])), fitModeType, withDefault(percentType, 0.5), withDefault(percentType, 0.5)],
		pathType,
		(path, area, mode, alignX, alignY) => {
			const { origin, size } = area as RectValue
			return new PathValue(
				fitInto(pathOf(path), [origin, add(origin, size)], {
					mode: (mode ?? 'contain') as 'contain' | 'cover' | 'stretch',
					align: [clampedUnit(alignX), clampedUnit(alignY)],
				})
			)
		},
		['path', 'area', 'mode', 'alignX', 'alignY']
	),
	['mode', 'alignX', 'alignY']
)
/** The middle of what a path has inside it, by how much of it is where. */
const makeCentroid = makeTypedFn([pathType], point, path => (centroid(pathOf(path)) ?? [0, 0]) as Vec, ['path'])
/** Places scattered, which a point cloud is drawn as: one dot of each size here and there. */
export const POINT_CLOUD_ICON = 'tabler:grain'

/**
 * A point cloud: as many places as there are, in an order that says nothing of how they are joined,
 * as a path's would. Each is drawn as a point is, and all of them are of the one row.
 */
export const pointCloudType = withTypeMeta(
	makeTupleType([], point),
	new RecordAST([
		['name', lit('PointCloud')],
		['summary', lit('Point Cloud')],
		['item', lit('point')],
		['icon', lit(POINT_CLOUD_ICON)],
	])
)
/** What a hull goes around: a path or a place, or several of either, as a point cloud is. */
const hulledType = withTypeMeta(
	makeUnionType([pathType, point, makeTupleType([], pathType), pointCloudType]),
	// Any of these may be among what it goes around: it is not for one of them to be chosen over another.
	new RecordAST([['choices', lit(false)]])
)

const isPlace = (value: unknown): value is Vec =>
	Array.isArray(value) && value.length === 2 && value.every(part => typeof part === 'number')

/** The paths and the places in what a hull is given, however they are put together. */
function hulledIn(values: readonly unknown[]): { paths: Path[]; places: Vec[] } {
	const paths: Path[] = []
	const places: Vec[] = []
	const visit = (value: unknown): void => {
		if (isPlace(value)) places.push(value)
		else if (Array.isArray(value)) value.forEach(visit)
		else if (value instanceof PathValue || value instanceof RectValue) paths.push(pathOf(value))
	}
	values.forEach(visit)
	return { paths, places }
}

const makeConvexHull = makeTypedFn(
	[],
	pathType,
	(...given) => {
		const { paths, places } = hulledIn(given)
		// Places are gone around as the corners of a line through them would be.
		// One place by itself is no line to go around, so it is joined to somewhere on a path, which
		// is in the hull as it is and leaves it the same.
		const onPath = paths.flatMap(({ curves }) => curves.flatMap(({ vertices }) => vertices.slice(0, 1).map(({ point }) => point as unknown as Vec)))[0]
		const joined = places.length === 1 && onPath !== undefined ? [...places, onPath] : places
		const all = places.length === 0 ? paths : [...paths, polyline(...joined)]
		return new PathValue(all.length === 0 ? empty : convexHull(merge(all)))
	},
	[],
	hulledType,
	'path'
)

/** Paths to find the crossings of: one, or several as a vector of them. */
const crossedType = withTypeMeta(
	makeUnionType([makeTupleType([], pathType), pathType]),
	new RecordAST([['choices', lit(false)]])
)
/**
 * Where paths cross each other, each pair of them in turn, as places with nothing said of which
 * paths they are on. With `self`, where each crosses itself comes before what it crosses of the others.
 */
const makeIntersections = withOptional(
	makeTypedFn(
		[crossedType, withDefault(booleanType, false)],
		pointCloudType,
		(given, self) => {
			const { paths } = hulledIn([given])
			return paths.flatMap((path, i) => [
				...(self === true ? selfIntersections(path) : []),
				...paths.slice(i + 1).flatMap(other => intersections(path, other)),
			]).map(({ point: [x, y] }) => [x, y] as Vec)
		},
		['paths', 'self']
	),
	['self']
)

withMembers(rectType, {
	new: withDoc(makeArea, 'An area from its `origin`, of this `size`, such as a page to export.', 'Area'),
})
// What a rect is made of is where it is and how big, which is what calling it takes
withConstructor(rectType, makeArea)

// -----------------------------------------------------------------------------
// An artboard: a page on the canvas, with what is on it measured from its corner
// -----------------------------------------------------------------------------

const ARTBOARD_FILL = '#ffffff'

/**
 * A page of the canvas: an `area`, filled, holding `layers` that are measured from its
 * top left corner, so that it goes where it is moved with all of them, and what goes past
 * its edge is cut off there if it `clip`s.
 */
export class ArtboardValue {
	constructor(
		readonly area: RectValue,
		readonly layers: readonly unknown[],
		readonly fill: string,
		readonly clip: boolean
	) {}
}

export const isArtboard = (value: unknown): value is ArtboardValue => value instanceof ArtboardValue

/** Where what is on an artboard is measured from, on the canvas. */
export const artboardMatrix = ({ area }: ArtboardValue): Mat => [1, 0, 0, 1, area.origin[0], area.origin[1]]

export const ARTBOARD_ICON = 'mdi:artboard'

export const artboardType = withTypeMeta(
	said(
		makeType('artboard', isArtboard, new ArtboardValue(new RectValue([0, 0], [100, 100]), [], ARTBOARD_FILL, true)),
		'artboard',
		ARTBOARD_ICON
	),
	// Gone into, an artboard is what is on it.
	new RecordAST([['holds', lit('layers')]])
)

/** A sketch, before it is defined below: what an artboard holds is one, and a sketch holds artboards. */
let sketchType: TypeValue | null = null
const sketchRef = makeLazyType('Sketch', () => sketchType)
/**
 * A sketch as an artboard takes one: the same, which anything at all is let into, a number or a
 * function among what it draws, as a name for what the rest goes by. Only what can be drawn is.
 */
let sketchGiven: TypeValue | null = null
const sketchGivenRef = makeLazyType('Sketch', () => sketchGiven)

/** Whether `fn` makes an artboard, whose argument at 1 is what is on it. */
export const makesArtboard = (fn: unknown): boolean => fn === makeArtboard

/** Which of the arguments of an artboard holds what is on it. */
export const ARTBOARD_LAYERS = 1

const makeArtboard = withDoc(
	withOptional(
		makeTypedFn(
			[rectType, sketchGivenRef, colorOf(ARTBOARD_FILL), withDefault(booleanType, true)],
			artboardType,
			(area, layers, fill, clip) =>
				new ArtboardValue(area as RectValue, (layers as unknown[]) ?? [], fill as string, clip as boolean),
			['area', 'layers', 'fill', 'clip']
		),
		['layers', 'fill', 'clip']
	),
	'A page of the canvas, over an `area` filled with `fill`, holding `layers` that are measured from its top left corner, and cut off at its edge if it `clip`s. It is exported by itself as that area.',
	'Artboard'
)

/**
 * What is on a sketch, as far as a canvas goes: a path, styled or not, a guide, an artboard, or
 * a sketch of its own. A sketch is a vector of these, so what a program draws (`main`), what an
 * artboard holds, and a group are all one type, and go the same way.
 */
const sketchShape = makeTupleType(
	[],
	withTypeMeta(
		makeUnionType([pathType, styledType, point, lineType, rayType, rectType, artboardType, sketchRef]),
		// Any of these may be on a sketch: it is not for one of them to be chosen over another.
		new RecordAST([['choices', lit(false)]])
	)
)
const sketchMeta = new RecordAST([
	['name', lit('Sketch')],
	['summary', lit('Sketch')],
	['item', lit('shape')],
	['icon', lit('ph:tree-view')],
])
sketchType = withTypeMeta(sketchShape, sketchMeta)
/** Anything at all, which is what a function gives that says no more of it than what it is given. */
const ANYTHING = evaluate(parse('_'), buildPrelude()).value as TypeValue
const anyVector = makeTupleType([], ANYTHING)
sketchGiven = withTypeMeta(
	Object.create(sketchShape, {
		fits: { value: (value: unknown) => Array.isArray(value) },
		includes: { value: () => [anyVector] },
	}) as TypeValue,
	sketchMeta
)

/** What bounds are asked of: a path, styled or not, an artboard, or any number of these together, as a group is. */
const boundedType = makeUnionType([pathType, styledType, artboardType, sketchType])

/**
 * The paths that `value` is drawn as, each where it is on the canvas: its own, or those of all
 * it holds. What is on an artboard is from its corner, and no further than its edge if it is cut
 * off there. What has no extent, as a guide or a number, is none.
 */
function pathsWithin(value: unknown, at: Mat = [1, 0, 0, 1, 0, 0]): Path[] {
	const placed = (path: Path): Path => (at[4] === 0 && at[5] === 0 ? path : transform(path, at))
	if (value instanceof StyledValue) return pathsWithin(value.path, at)
	if (value instanceof ArtboardValue) {
		const area = placed(pathOf(value.area))
		return value.clip ? [area] : [area, ...pathsWithin(value.layers, Mat2d.multiply(at, artboardMatrix(value)))]
	}
	if (Array.isArray(value)) return value.flatMap(part => pathsWithin(part, at))
	// Text is around its lines, as far as each goes on and as tall as its font is, whatever of
	// that its letters fill: the same for an x as for a g.
	const lines = value instanceof TextValue ? value.glyphs : null
	if (lines !== null && lines.lines.length > 0) {
		const [x, y] = (value as TextValue).origin
		const left = Math.min(...lines.lines.map(line => line.x))
		const right = Math.max(...lines.lines.map(line => line.x + line.width))
		const top = lines.lines[0]!.y - lines.ascent
		const bottom = lines.lines.at(-1)!.y + lines.descent
		return [placed(rectangle([x + left, y + top], [x + right, y + bottom]))]
	}
	return isPath(value) || value instanceof RectValue ? [placed(pathOf(value))] : []
}

const makeBounds = makeTypedFn(
	[boundedType],
	rectType,
	value => {
		const boxes = pathsWithin(value)
			.map(path => bounds(path))
			// A path with nothing on it has no bounds to speak of.
			.filter(([[left]]) => Number.isFinite(left))
		// With nothing in it, it is nowhere.
		if (boxes.length === 0) return new RectValue([0, 0], [0, 0])
		const left = Math.min(...boxes.map(([[x]]) => x))
		const top = Math.min(...boxes.map(([[, y]]) => y))
		const right = Math.max(...boxes.map(([, [x]]) => x))
		const bottom = Math.max(...boxes.map(([, [, y]]) => y))
		return new RectValue([left, top], [right - left, bottom - top])
	},
	['shape']
)

/**
 * What is shown whole among layers, with what it is made from under it, rather than left to an
 * inspector: a sketch lists all it holds, and anything else what is of these in it.
 */
export const SHOWN_WHOLE: readonly TypeValue[] = [pathType, styledType, artboardType, sketchType]


// -----------------------------------------------------------------------------
// What the brushes draw, each of which comes to the same however often it is worked out
// -----------------------------------------------------------------------------

const placesType = pointCloudType

/** Where a Dubins path stops on the way, the way it goes through there, and how tightly it came there if it says. */
type DubinsStop = readonly [Vec, number, number?]
const dubinsStopsType = makeTupleType(
	[],
	makeTupleType(
		[
			withTypeMeta(point, new RecordAST([['title', lit('At')]])),
			withTypeMeta(angleType, new RecordAST([['title', lit('Angle')]])),
		],
		withTypeMeta(number, new RecordAST([['title', lit('Radius')]]))
	)
)
/** A stop as what can be worked on: an x, a y, an angle, and a radius if it has one. */
const flatStop = ([[x, y], angle, ...rest]: DubinsStop): number[] => [x, y, angle, ...(rest as number[])]
const nestedStop = ([x = 0, y = 0, angle = 0, ...rest]: readonly number[]): DubinsStop =>
	[[x, y], angle, ...rest] as unknown as DubinsStop
/** A circle that a belt goes around: where it is, how large, and which way around, clockwise as the canvas goes down. */
type BeltCircle = readonly [center: Vec, radius: number, clockwise: boolean]
const beltCirclesType = makeTupleType(
	[],
	makeTupleType([
		withTypeMeta(point, new RecordAST([['title', lit('Center')]])),
		withTypeMeta(lengthType, new RecordAST([['title', lit('Radius')]])),
		withTypeMeta(booleanType, new RecordAST([['title', lit('Clockwise')]])),
	])
)
const manyStyled = makeTupleType([], styledType)

const lerped = (a: number, b: number, t: number): number => a + (b - a) * t
const merged = (paths: readonly Path[]): PathValue =>
	new PathValue(paths.length === 0 ? empty : merge([...paths]))

/**
 * Where a path goes through, and how it comes in and goes out of there: a place by itself,
 * which a path goes straight in and out of, or one with handles, which it curves toward.
 * A handle not said is none, so a curve on one side only is said by one handle.
 */
/** How far to the side of its anchor a handle starts. */
const HANDLE_START = 100
/** An anchor with its two handles, as it is drawn on a path. */
const ANCHOR_WITH_HANDLES_ICON = 'tabler:vector-bezier-2'
const anchorWithHandles = withTypeMeta(
	makeRecordType(
		new Map([
			['at', point],
			['in', point],
			['out', point],
		]),
		new Set(['in', 'out'])
	),
	new RecordAST([
		['name', lit('handles')],
		['icon', lit(ANCHOR_WITH_HANDLES_ICON)],
	])
)
// A handle starts as far to one side of its anchor as the other starts to the other side.
withFieldStarts(anchorWithHandles, anchor => {
	const at = pointOf((anchor as { at?: unknown } | null)?.at)
	return at === null ? {} : { in: [at[0] - HANDLE_START, at[1]], out: [at[0] + HANDLE_START, at[1]] }
})
const anchorType = makeUnionType([point, anchorWithHandles])
// An anchor put among them starts halfway between where those it goes between are.
const anchorsType = withInsertedStart(makeTupleType([], anchorType), (anchors, at) =>
	halfwayBetween(
		anchors.map(anchor => partsOfAnchor(anchor).at),
		at
	)
)

/** An anchor as its place and handles, whichever way it is written. */
export interface AnchorParts {
	readonly at: Vec
	readonly in?: Vec
	readonly out?: Vec
}

export const partsOfAnchor = (anchor: unknown): AnchorParts =>
	Array.isArray(anchor) ? { at: anchor as unknown as Vec } : (anchor as AnchorParts)

const placeInD = ([x, y]: Vec): string => `${Number(x.toFixed(4))},${Number(y.toFixed(4))}`

/**
 * An SVG path's data, through `anchors` in turn, and back to the first if `closed`: each place as
 * `place` writes it, which is to be read, unless it is for what the path is.
 */
export function dOfAnchorValues(anchors: readonly unknown[], closed: boolean, place = placeInD): string {
	const all = anchors.map(partsOfAnchor)
	const [first] = all
	if (first === undefined) return ''
	const stops = closed ? [...all.slice(1), first] : all.slice(1)
	let from = first
	const parts = [`M ${place(first.at)}`]
	for (const to of stops) {
		parts.push(
			from.out === undefined && to.in === undefined
				? `L ${place(to.at)}`
				: `C ${place(from.out ?? from.at)} ${place(to.in ?? to.at)} ${place(to.at)}`
		)
		from = to
	}
	if (closed) parts.push('Z')
	return parts.join(' ')
}

const pathOfAnchors = (anchors: readonly unknown[], closed: boolean): PathValue => {
	// As exactly as they are, as what the path is is not to be read.
	const d = dOfAnchorValues(anchors, closed, ([x, y]) => `${x},${y}`)
	return d === '' ? new PathValue(empty) : new PathValue(fromD(d))
}

/** A path through anchors, each of which can be worked on as it is, and its next rung is its data. */
const makeAnchors = withExpansion(
	withOptional(
		makeTypedFn(
			[anchorsType, booleanType],
			pathType,
			(anchors, closed) => pathOfAnchors(anchors as unknown[], closed as boolean),
			['anchors', 'closed']
		),
		['closed']
	),
	([anchors, closed], { value }) =>
		anchors === undefined
			? null
			: callOf('d', [lit(dOfAnchorValues(value(anchors) as unknown[], closed === undefined ? false : value(closed) === true))])
)

// -----------------------------------------------------------------------------
// One rung up: what a call could be written as, each that comes to the same, which the language
// checks. Each is said by the function that is called, as what it expands to is.
// -----------------------------------------------------------------------------

/** The two numbers of a point a value is, if it is one. */
const pointOf = (value: unknown): Vec | null =>
	Array.isArray(value) && value.length === 2 && value.every(n => typeof n === 'number') ? (value as unknown as Vec) : null

/**
 * A place put among those a path goes through starts halfway between those it is put between, and
 * one put at the end halfway back to the first, as a polygon goes round to it.
 */
const halfwayBetween = (places: readonly unknown[], at: number): unknown => {
	const [before, after] = [pointOf(places.at((at - 1) % places.length)), pointOf(places[at % places.length])]
	return before === null || after === null ? undefined : [(before[0] + after[0]) / 2, (before[1] + after[1]) / 2]
}
withInsertedStart(makePolygon, halfwayBetween)
withInsertedStart(makePolyline, halfwayBetween)

/**
 * Four places that are the corners of a box that goes neither way round, in turn from any of them
 * and either way: a rect, from the one top left, as written there if it is.
 */
withAbstraction(makePolygon, (points, { value }) => {
	if (points.length !== 4 || points.some(point => point === undefined)) return []
	const corners = points.map(point => pointOf(value(point!)))
	if (corners.some(corner => corner === null)) return []
	const at = corners as Vec[]
	// Each goes to the next straight across or straight down, by turns.
	const alongSides = at.every((p, i) => {
		const [q, r] = [at[(i + 1) % 4]!, at[(i + 2) % 4]!]
		const across = p[1] === q[1] && p[0] !== q[0]
		const down = p[0] === q[0] && p[1] !== q[1]
		return (across && q[0] === r[0] && q[1] !== r[1]) || (down && q[1] === r[1] && q[0] !== r[0])
	})
	if (!alongSides) return []
	const [left, top] = [Math.min(...at.map(([x]) => x)), Math.min(...at.map(([, y]) => y))]
	const [right, bottom] = [Math.max(...at.map(([x]) => x)), Math.max(...at.map(([, y]) => y))]
	const topLeft = at.findIndex(([x, y]) => x === left && y === top)
	return [callOf('rect', [points[topLeft]!, toAst([right - left, bottom - top], null)])]
})

/** What says both of two numbers that are the same: what is written twice for them, if it is, or else the number. */
const oneForBoth = (written: AST, value: number): AST => {
	const bare = withoutMeta(written)
	const twice = bare.kind === 'vec' && bare.elements.length === 2 && print(bare.elements[0]!) === print(bare.elements[1]!)
	return twice ? bare.elements[0]! : lit(value)
}

/** As wide as it is high: what says how wide, if it says both as one, or else the number. */
withAbstraction(makeRect, ([origin, size], { value }) => {
	const extent = size === undefined ? null : pointOf(value(size))
	if (origin === undefined || size === undefined || extent === null || extent[0] !== extent[1]) return []
	return [callOf('square', [origin, oneForBoth(size, extent[0])])]
})

/** As far each way, and so as it is however it is turned. */
withAbstraction(makeEllipse, ([center, radius, angle], { value }) => {
	const radii = radius === undefined ? null : pointOf(value(radius))
	if (center === undefined || radius === undefined || radii === null || radii[0] !== radii[1]) return []
	if (angle !== undefined && value(angle) !== 0) return []
	return [callOf('circle', [center, oneForBoth(radius, radii[0])])]
})

/** Through three places on it, a quarter apart, by the two ends of a diameter across it, or touching a line. */
withAbstraction(makeCircle, ([center, radius], { value }) => {
	const at = center === undefined ? null : pointOf(value(center))
	const r = radius === undefined ? null : value(radius)
	if (at === null || typeof r !== 'number' || r <= 0) return []
	const [x, y] = at
	const place = (p: Vec) => toAst(p, null)
	return [
		callOf('circleThrough', [place([x + r, y]), place([x, y + r]), place([x - r, y])]),
		callOf('circleFromDiameter', [place([x - r, y]), place([x + r, y])]),
		// Touching what goes across its top, there, and through its bottom.
		callOf('circleTangent', [place([x, y - r]), place([x, y + r]), toAst([[x, y - r], [1, 0]], null)]),
	]
})

/**
 * Each run of data as anchors with their handles, which can be worked on, and as a polyline or a
 * polygon where it is only straight lines: several, as a compound path of them. Not for an arc,
 * which anchors could only come near.
 */
withAbstraction(makeD, ([data], { value }) => {
	const d = data === undefined ? null : value(data)
	if (typeof d !== 'string') return []
	const curves = curvesOf(fromD(d))
	if (curves.length === 0 || curves.some(({ vertices }) => vertices.length < 2)) return []
	const runs = curves.map(upOfCurve)
	const whole = (calls: readonly (AST | null)[]): AST | null =>
		calls.some(call => call === null) ? null : calls.length === 1 ? calls[0]! : callOf('compound', calls as AST[])
	return [whole(runs.map(run => run.anchors)), whole(runs.map(run => run.straight))].filter((call): call is AST => call !== null)
})

/** A run of a path as anchors, and as a polyline or a polygon if it is only straight lines: null for what it cannot be. */
function upOfCurve({ vertices, closed }: Curve): { anchors: AST | null; straight: AST | null } {
	// The first says how the path comes back to it, which only a closed one does.
	if (vertices.slice(closed ? 0 : 1).some(({ command }) => command !== 'L' && command !== 'C')) return { anchors: null, straight: null }
	const into = (i: number) => (vertices[i]!.command === 'C' ? (vertices[i]!.args as unknown as [Vec, Vec]) : null)
	const anchors = vertices.map(({ point }, i) => {
		const last = i === vertices.length - 1
		const coming = i > 0 || closed ? into(i) : null
		const going = !last ? into(i + 1) : closed ? into(0) : null
		const handles = { ...(coming ? { in: coming[1] } : {}), ...(going ? { out: going[0] } : {}) }
		return Object.keys(handles).length === 0 ? (point as unknown as Vec) : { at: point as unknown as Vec, ...handles }
	})
	// Only straight lines, from one place to the next, as a polyline goes, or a polygon goes round.
	const straight = vertices.slice(closed ? 0 : 1).every(({ command }) => command === 'L')
	return {
		anchors: callOf('anchors', [toAst(anchors, null), ...(closed ? [lit(true)] : [])]),
		straight: straight ? callOf(closed ? 'polygon' : 'polyline', vertices.map(({ point }) => toAst(point, null))) : null,
	}
}

const makeDubinsChain = makeTypedFn(
	[dubinsStopsType, withDefault(lengthType, 20)],
	pathType,
	(stops, radius) => {
		const all = (stops as DubinsStop[]).map(flatStop)
		return merged(
			all.slice(1).map((stop, i) => {
				// As tightly as the stop it is coming to says, or else as all of them do.
				const [ax = 0, ay = 0, aAngle = 0] = all[i]!
				const [bx = 0, by = 0, bAngle = 0, bRadius = radius as number] = stop
				return dubins([ax, ay], aAngle, [bx, by], bAngle, Math.max(bRadius, 1e-3))
			})
		)
	},
	['stops', 'radius']
)

const makeBelt = makeTypedFn(
	[beltCirclesType, withDefault(booleanType, false)],
	pathType,
	(circles, closed) =>
		new PathValue(
			belt(
				(circles as BeltCircle[]).map(([center, radius, clockwise]) => ({ center, radius, clockwise })),
				{ closed: closed === true }
			)
		),
	['circles', 'closed']
)

const painted = (path: Path, fill: string): StyledValue =>
	new StyledValue(new PathValue(path), { ...NO_PAINT, fill })

/** How far apart the parts of what is divided are, which is not at all until it is said. */
const gapType = withDefault(lengthType, 0)
/** No more than this many places are divided between or joined, however many are given. */
const MOST_DIVIDED = 5000

/**
 * What `name` makes of `outline` and `places`, as one path of all its parts, a curve or more for
 * each: nothing until it is worked out.
 */
const dividedBy = (name: 'voronoi' | 'delaunay', outline: unknown, places: unknown, gap: unknown): PathValue => {
	const all = (places as Vec[]).slice(0, MOST_DIVIDED)
	// Places go as a line through them, so that how many there are counts as how much work it is.
	return new PathValue(all.length === 0 ? empty : heavyPath(name, [pathOf(outline), polyline(...all), Math.max(0, finite(gap))], empty))
}

const makeVoronoi = withOptional(
	makeTypedFn(
		[pathType, pointCloudType, gapType],
		pathType,
		(outline, places, gap) => dividedBy('voronoi', outline, places, gap),
		['outline', 'points', 'gap']
	),
	['gap']
)
const makeDelaunay = withOptional(
	makeTypedFn(
		[pathType, pointCloudType, gapType],
		pathType,
		(outline, places, gap) => dividedBy('delaunay', outline, places, gap),
		['outline', 'points', 'gap']
	),
	['gap']
)

/** What a field is drawn as: ways to go, here and there. */
export const FIELD_ICON = 'tabler:wind'

/** A place moved nowhere, which is what a field does until it says, written as what gives it. */
const stayed = Object.assign((place: unknown): unknown => place, {
	[AS_SOURCE]: (): AST => parse('Field.identity'),
})

/**
 * A field: where any place on the canvas goes to, which is what a path or a point cloud is
 * distorted by. A function of a point that gives a point is one, whatever it is called.
 */
export const fieldType = withTypeMeta(
	withDefault(makeFunctionType([point], point, { paramNames: ['p'] }), stayed),
	new RecordAST([
		['name', lit('Field')],
		['summary', lit('Field')],
		['icon', lit(FIELD_ICON)],
	])
)

/** Where `field` has `place` go to: where it was, when what the field gives is no place at all. */
const movedBy = (field: unknown, place: Vec): Vec => {
	if (typeof field !== 'function') return place
	const to = (field as (place: Vec) => unknown)(place)
	return Array.isArray(to) && to.length === 2 && Number.isFinite(to[0]) && Number.isFinite(to[1]) ? (to as unknown as Vec) : place
}

/**
 * What `value` moves a place by, if it is a field, as what it is of says it is: for where places
 * go to be shown without anything being distorted by it. Null for anything else.
 */
export function fieldOf(value: unknown, type: TypeValue | null | undefined): ((place: Vec) => Vec) | null {
	const name = type?.meta?.get('name')
	// The field that moves nothing is one by itself, wherever it is written.
	const said = (name?.kind === 'lit' && name.value === 'Field') || value === stayed
	return said && typeof value === 'function' ? place => movedBy(value, place) : null
}

/** A path is cut in two no more than this many times over, to follow a field that turns sharply. */
const DEEPEST_DISTORTED = 6

/** A flow is followed in no more than this many steps, however many are asked for. */
const MOST_STEPS = 64

/** What can be distorted: a path, or the places of a point cloud. */
const distortedType = withTypeMeta(
	withDefault(makeUnionType([pathType, pointCloudType]), new PathValue(empty)),
	new RecordAST([['choices', lit(false)]])
)
/** What is distorted comes out as what went in, a path as a path and places as places. */
const DISTORTED = makeTypeVar('T')
/** How long a flow is followed: once, as far as the field moves a place, until it is said. */
const amountType = withDefault(number, 1)

/**
 * A path or a point cloud, each place of it moved to where a field has it go: at once, or along
 * the flow of the field in `steps`, for as long as `amount`. A path is fitted by pave between.
 */
const makeDistort = withSignature(
	withOptional(
		makeTypedFn(
			[distortedType, fieldType, amountType, countType(1, 1), toleranceType],
			ANYTHING,
			(of, field, amount, steps, tolerance) => {
				const moved = flow(place => movedBy(field, place as Vec) as never, finite(amount), Math.min(steps as number, MOST_STEPS))
				if (!(of instanceof PathValue)) return (of as Vec[]).map(place => moved(place as never) as unknown as Vec)
				return new PathValue(
					distort(of.path, moved as never, { tolerance: Math.max(toleranceOf(tolerance), 0.05), maxDepth: DEEPEST_DISTORTED })
				)
			},
			['of', 'field', 'amount', 'steps', 'tolerance']
		),
		['amount', 'steps', 'tolerance']
	),
	makeFunctionType([DISTORTED, fieldType, amountType, countType(1, 1), toleranceType], DISTORTED, {
		paramNames: ['of', 'field', 'amount', 'steps', 'tolerance'],
		generics: ['T'],
	})
)

/** No more than this many copies are made of a path, however many places there are. */
const MOST_COPIED = 5000

/** A path copied to each place of a point cloud, as one path. */
const makeCopyTo = makeTypedFn(
	[pathType, pointCloudType],
	pathType,
	(path, places) => new PathValue(copyTo(pathOf(path), (places as Vec[]).slice(0, MOST_COPIED))),
	['path', 'points']
)

/** A field, as a value: a function of a place, which the canvas has nothing to write as. */
const asField = (field: (place: Vec) => Vec): unknown => (place: unknown) => field(place as Vec)

/** No more than this many layers of noise are summed, however many are asked for. */
const MOST_OCTAVES = 6

/** A field that goes along the curl of a noise, as pave makes it, by what `seed` gives one after another. */
const makeCurlNoise = withOptional(
	makeTypedFn(
		[signedLengthOf(20), lengthOf(100), seedType, countType(1, 1), withDefault(point, [0, 0])],
		fieldType,
		(amplitude, scale, seed, octaves, offset) => {
			let i = 0
			return asField(
				curlNoise(finite(amplitude), finite(scale), {
					random: () => randomAt(seed, i++),
					octaves: Math.min(octaves as number, MOST_OCTAVES),
					offset: offset as Vec,
				}) as never
			)
		},
		['amplitude', 'scale', 'seed', 'octaves', 'offset']
	),
	['seed', 'octaves', 'offset']
)
const makeWaveField = withOptional(
	makeTypedFn(
		[signedLengthOf(5), lengthOf(40), withDefault(angleType, 0), withDefault(angleType, 0), withDefault(point, [0, 0])],
		fieldType,
		(amplitude, wavelength, phase, angle, origin) =>
			asField(
				waveField(amplitude as number, wavelength as number, {
					phase: (phase ?? 0) as number,
					angle: (angle ?? 0) as number,
					origin: (origin ?? [0, 0]) as Vec,
				}) as never
			),
		['amplitude', 'wavelength', 'phase', 'angle', 'origin']
	),
	['phase', 'angle', 'origin']
)
const makeTwirlField = makeTypedFn(
	[point, withDefault(lengthType, 100), withDefault(angleType, 90)],
	fieldType,
	(center, radius, angle) => asField(twirlField(center as Vec, radius as number, angle as number) as never),
	['center', 'radius', 'angle']
)
const makeBulgeField = makeTypedFn(
	[point, withDefault(lengthType, 100), withDefault(number, 0.5)],
	fieldType,
	(center, radius, strength) => asField(bulgeField(center as Vec, radius as number, strength as number) as never),
	['center', 'radius', 'strength']
)

withMembers(fieldType, {
	// The field that moves nothing, which is what there is to start from: a field itself, and nothing that makes one.
	identity: stayed,
	curlNoise: withDoc(makeCurlNoise, 'A field that carries places along the swirls of a noise, about as far as `amplitude` where it goes fastest, each swirl about as large as `scale`: nothing gathers or thins out, as in a flow of water. Another `seed` is another noise, and `octaves` of it are summed, each twice as fine.', 'Curl Noise', ['turbulence', 'flow', 'swirl', 'fluid', 'perlin']),
	wave: withDoc(makeWaveField, 'A field that moves places by a wave of this `amplitude` and `wavelength`.', 'Wave Field', ['wiggle', 'ripple', 'sine']),
	twirl: withDoc(makeTwirlField, 'A field that turns places around `center` by `angle` in degrees, less so out to `radius`.', 'Twirl Field', ['swirl', 'twist']),
	bulge: withDoc(makeBulgeField, 'A field that pushes places out from `center` by `strength`, less so out to `radius`.', 'Bulge Field', ['pinch', 'inflate', 'bloat', 'pucker']),
})

/** No more than this many places are scattered, however many are asked for. */
const MOST_SCATTERED = 10000

/** No more than this many times are places pushed apart, however many are asked for. */
const MOST_RELAXED = 100

/** Places inside `path`, as pave scatters them, by what `seed` gives one after another. */
const makeScatter = withOptional(
	makeTypedFn(
	[pathType, countType(20), seedType, countType(0)],
	placesType,
	(value, count, seed, relax) => {
		let i = 0
		return scatter(pathOf(value), Math.min(count as number, MOST_SCATTERED), {
			random: () => randomAt(seed, i++),
			relax: Math.min(relax as number, MOST_RELAXED),
		}) as unknown as Vec[]
	},
	['path', 'count', 'seed', 'relax']
	),
	['seed', 'relax']
)

const makeSpray = withDoc(
	makeTypedFn(
		[placesType, seedType, numberOf(5), numberOf(20), numberOf(40), colorType, colorType],
		manyStyled,
		(places, seed, smallest, largest, scatter, fill, fill2) =>
			(places as Vec[]).map(([x, y], i) => {
				const random = (what: string): number => randomAt([seed as never, what], i)
				const s = scatter as number
				// Evenly over a disc, so that it is as far as a circle says in any direction.
				const out = Math.sqrt(random('out')) * s
				const around = random('around') * Math.PI * 2
				const at: Vec = [x + Math.cos(around) * out, y + Math.sin(around) * out]
				const radius = lerped(smallest as number, largest as number, random('radius'))
				return painted(circle(at, radius), mixed(fill, fill2, random('color')) as string)
			}),
		['places', 'seed', 'smallest', 'largest', 'scatter', 'fill', 'fill2']
	),
	'Dots scattered within `scatter` of each of `places`, as `seed` has it, between `smallest` and `largest`, and between the colors `fill` and `fill2`.',
	'Spray'
)

const makeTriangleStrip = withDoc(
	makeTypedFn(
		[placesType, seedType, colorType, colorType],
		manyStyled,
		(places, seed, fill, fill2) => {
			const all = places as Vec[]
			return all.slice(2).map((c, i) =>
				painted(polygon(all[i]!, all[i + 1]!, c), mixed(fill, fill2, randomAt(seed, i)) as string)
			)
		},
		['places', 'seed', 'fill', 'fill2']
	),
	'A triangle of each three of `places` in a row, as `seed` has it between the colors `fill` and `fill2`.',
	'Triangle Strip'
)

withMembers(pathType, {
	belt: withDoc(makeBelt, 'A rope wound around each of `circles` in order and pulled tight: each a center, a radius, and whether it goes around it clockwise. Between two it is the straight line that touches both, crossing over where it goes around them opposite ways. It goes on around to the first if `closed`.', 'Belt', ['rope', 'pulley', 'wrap', 'wind', 'tangent circles', 'string']),
	dubinsChain: withDoc(makeDubinsChain, 'The shortest way between each two of `stops`, each a place, the way it is going, and how tightly it can turn on the way to there, or else as tightly as `radius`.', 'Dubins Chain'),
	voronoi: withDoc(makeVoronoi, 'The `outline` divided between `points`, as one path: a part for each, of what is nearer to it than to any other of them, with a `gap` between them if it says.', 'Voronoi', ['cells', 'tessellation', 'diagram', 'divide']),
	delaunay: withDoc(makeDelaunay, 'Triangles joining `points`, as near to even as they can be, of those that are inside `outline`, as one path, with a `gap` between them if it says.', 'Delaunay', ['triangulation', 'triangulate', 'triangles', 'mesh']),
	copyTo: withDoc(makeCopyTo, 'A copy of `path` at each of `points`, as one path: what it has at `[0 0]` comes to be at the point.', 'Copy to Points', ['instance', 'stamp', 'clone', 'duplicate', 'scatter']),
	scatter: withDoc(makeScatter, 'This many places inside `path`, wherever chance has them, as `seed` has it, then pushed apart `relax` times, for them to be more evenly spaced. Asking for more keeps the ones there were, unless they are pushed apart.', 'Scatter', ['random points', 'point cloud', 'sample', 'sprinkle', 'distribute']),
	area: withDoc(makeAreaOfPath, 'How much `path` has inside it, whichever way round it goes.', 'Area'),
	length: withDoc(makeLengthOfPath, 'How long `path` is, along all of it.', 'Length', ['perimeter', 'circumference', 'arc length']),
	bounds: withDoc(makeBounds, 'The area that `shape` just fits in: a path, or all of a group of them together.', 'Bounds', ['bounding box', 'bbox', 'extent']),
	offset: withDoc(makeOffset, 'The outline of `path`, this `distance` out from it, or in, if that is below 0, going around corners by `join`.', 'Offset', ['inset', 'outset', 'expand', 'contract', 'grow', 'shrink']),
	offsetStroke: withDoc(makeOffsetStroke, 'The outline of a line along `path`, this `width`, ending by `cap` and going around corners by `join`.', 'Offset Stroke', ['outline stroke', 'expand stroke', 'stroke to path']),
	roundCorners: withDoc(makeRoundCorners, 'The same `path`, with its corners rounded by `radius`.', 'Round Corners', ['fillet', 'rounded', 'corner radius']),
	chamfer: withDoc(makeChamfer, 'The same `path`, with its corners cut off `distance` back along each side.', 'Chamfer', ['bevel', 'cut corners']),
	cornerCubic: withDoc(makeCornerCubic, 'The same `path`, with each corner a curve from `trim` back along one side to as far along the other. Its handles reach as far as `handle`: 0 is a straight cut, 0.55 near to round at a right angle, 1 a tip, and past 2 a loop.', 'Curve Corners', ['rounded', 'smooth corners', 'loop', 'bezier corner']),
	cornerShape: withDoc(makeCornerShape, 'The same `path`, with each corner cut `trim` back along its sides and drawn by `shape`: 0 is a straight cut, 1 round, 2 a squircle, and below 0 it is drawn in.', 'Shape Corners', ['squircle', 'superellipse', 'scoop', 'notch', 'smooth corners', 'continuous corners']),
	balloon: withDoc(makeBalloon, 'The `path` swollen between its corners, like a bun: each side, from one corner to the next, has a single point in its middle, with handles reaching both ways as far as stays nearest to what was there, and the corners are gone. The handles are `tension` times as long.', 'Balloon', ['bun', 'puff', 'inflate', 'swell', 'pillow', 'squircle']),
	smooth: withDoc(makeSmooth, 'The `path` through the same points with no corner at any of them. By `factor`, the handles of a point between neighbours at different distances are more unequal, which keeps it from overshooting.', 'Smooth', ['catmull-rom', 'round', 'curve']),
	arcify: withDoc(makeArcify, 'The `path` with its curves as arcs of circles, within `tolerance` of where they were.', 'Arcify', ['biarc', 'arcs', 'circular']),
	cleanup: withDoc(makeCleanup, 'The `path` without what adds nothing to its shape: points nearer than `tolerance` to each other, or to the line through their neighbours.', 'Clean Up', ['remove redundant points', 'tidy']),
	normalizeWinding: withDoc(makeNormalizeWinding, 'The area `path` fills by `fillRule`, as outlines that do not cross or lie over each other.', 'Normalize Winding', ['remove overlap', 'resolve self-intersections', 'fill rule']),
	fitInto: withDoc(makeFitInto, 'The `path`, scaled and moved into `area`: all of it inside (`contain`), all of the area covered (`cover`), or stretched to its sides (`stretch`). Where there is room left, it is as far across it as `alignX` and down it as `alignY`.', 'Fit Into', ['object-fit', 'contain', 'cover', 'scale to fit']),
	intersections: withDoc(makeIntersections, 'The places where `paths` cross or touch each other. With `self`, also where each of them crosses itself.', 'Intersections', ['crossings', 'intersection points', 'self-intersections', 'meet']),
	centroid: withDoc(makeCentroid, 'The middle of what `path` has inside it.', 'Centroid', ['center of mass', 'barycenter', 'center of gravity']),
	mirror: withDoc(makeMirror, 'The `path`, and what it is across `line`, as one, on the side of `line` its way keeps, or the other side with `flip`.', 'Mirror', ['symmetry', 'reflect', 'flip']),
	reflect: withDoc(makeReflect, 'What `path` is across `line`.', 'Reflect', ['flip', 'mirror']),
	kaleidoscope: withDoc(makeKaleidoscope, 'What of `path` is in the wedge from `angle` in degrees around `center`, reflected back and forth around it between as many mirrors as `count`.', 'Kaleidoscope'),
	kaleidoscopeTile: withDoc(makeKaleidoscopeTile, 'What of `path` is in `cell`, reflected back and forth across its sides, as far as it takes to cover `area`. A `cell` is a rectangle, or a triangle of 60-60-60, 45-45-90 or 30-60-90 degrees, the only shapes whose reflections fit together.', 'Kaleidoscope Tile'),
	zigzag: withDoc(makeZigzag, 'The `path`, going from side to side by `amplitude`, once every `wavelength` along it.', 'Zigzag', ['sawtooth']),
	wave: withDoc(makeWave, 'The `path`, moved by a wave of this `amplitude` and `wavelength`.', 'Wave', ['wiggle', 'ripple', 'sine']),
	twirl: withDoc(makeTwirl, 'The `path`, turned around `center` by `angle` in degrees, less so out to `radius`.', 'Twirl', ['swirl', 'twist']),
	bulge: withDoc(makeBulge, 'The `path`, pushed out from `center` by `strength`, less so out to `radius`.', 'Bulge', ['pinch', 'inflate', 'bloat', 'pucker']),
	pixelate: withDoc(makePixelate, 'The `path` as cells of a grid, which is `cell` repeated on all sides. Each `mode` fills different ones: those with their center inside (`center`), those it gets into at all (`overlap`), or those wholly inside (`full`). The outline has `anchors` only where it turns (`corners`), or at every cell along it (`cells`).', 'Pixelate', ['mosaic', 'rasterize']),
	dash: withDoc(makeDash, 'The parts of `path` that a line with this `pattern` of dashes and gaps would draw.', 'Dash', ['dashed', 'dotted']),
	subdivide: withDoc(makeSubdivide, 'The same `path`, with each segment made into `division` of them.', 'Subdivide', ['divide', 'add anchors', 'resample']),
	flatten: withDoc(makeFlatten, 'The `path` in straight lines, as close to it as `tolerance`.', 'Flatten', ['polygonize', 'straighten']),
	simplify: withDoc(makeSimplify, 'The `path` with as few points as keep it within `tolerance` of where it was.', 'Simplify', ['reduce', 'decimate', 'smooth']),
	toCubicBezier: withDoc(makeToCubicBezier, 'The same `path`, with every line and arc of it written as a cubic curve, so that each has handles. An arc is as many curves as stay near it.', 'To Cubic Bézier', ['bezier', 'curves', 'convert to curves', 'unarc', 'handles']),
	reverse: withDoc(makeReverse, 'The same `path`, going the other way.', 'Reverse', ['flip direction', 'invert']),
	trim: withDoc(makeTrim, 'The part of `path` from `start` to `end` of the way along it, by length. On a closed path, from past `end` goes round past its start.', 'Trim', ['trim path', 'cut', 'slice']),
	close: withDoc(makeClose, 'The same `path`, with each of its curves that is open closed by a straight line from its last point back to its first.', 'Close'),
	convexHull: withDoc(makeConvexHull, 'The least convex shape that all of them fit in, as a band around them would be: paths, places, or several of either, as a point cloud is.', 'Convex Hull', ['hull']),
	shadow: withDoc(makeShadow, 'What `path` passes over, going as far as `by`, as a shadow from a far off light.', 'Shadow', ['extrude', 'sweep']),
	shadowFrom: withDoc(makeShadowFrom, 'The shadow of `path` from a `light` at a place, reaching `scale` times as far from it.', 'Shadow from a Light'),
	ray: withDoc(makeRay, 'A line `from` a place `through` another, as far as where it first hits `path`.', 'Ray'),
	compound: withDoc(makeCompound, 'All of them as one path, side by side, with none of them changed: where they overlap, they go on overlapping.', 'Compound Path', ['combine', 'group']),
	fuse: withDoc(makeFuse, 'Open paths as one, each going on from where another ends: an end at the end of another becomes one point with it, and what comes back to where it starts is closed. What meets nothing stays as it is.', 'Fuse', ['join', 'connect', 'weld', 'close']),
	unite: withDoc(makeUnite, 'What is inside of any of them.', 'Unite', ['union', 'merge', 'add', 'or']),
	subtract: withDoc(makeSubtract, 'What is inside of `subject`, and not inside of `tool` or any of `tools`.', 'Subtract', ['difference', 'minus', 'cut', 'punch']),
	intersect: withDoc(makeIntersect, 'What is inside of all of them.', 'Intersect', ['intersection', 'and', 'crop']),
	exclude: withDoc(makeExclude, 'What is inside of one of them, and not where an even number overlap.', 'Exclude', ['xor', 'exclusion', 'symmetric difference']),
	blend: withDoc(makeBlend, 'What is between `a` and `b`, as far from `a` as `ratio` says.', 'Blend', ['morph', 'interpolate', 'tween']),
	blendSteps: withDoc(makeBlendSteps, 'The shapes from `a` to `b`, with as many `steps` evenly between them.', 'Blend Steps', ['morph', 'tween']),
	repeatAlong: withDoc(makeRepeatAlong, 'As many copies of `stamp` as `count` says, each with its middle on `path`, starting `offset` along it, turned the way it goes if `rotate` says.', 'Repeat Along', ['scatter', 'distribute', 'array']),
	// A path of nothing: what a path is where none is given.
	empty: new PathValue({ curves: [] } as unknown as Path),
	d: withParams(withDoc(makeD, 'A path from its data, as an SVG path has it.', 'Path Data', ['svg']), { d: 'Data' }),
	anchors: withDoc(makeAnchors, 'A path through `anchors` in turn, and back to the first if `closed`. Each is a place, or a place with handles, `in` and `out`, that the path curves toward on either side of it.', 'Path by Anchors'),
	circle: withDoc(makeCircle, 'A circle around `center`, as far out as `radius`.', 'Circle'),
	circleFromDiameter: withDoc(makeCircleFromDiameter, 'The circle with `a` and `b` at either end of a line through its center.', 'Circle from Diameter'),
	circleThrough: withDoc(makeCircleThrough, 'The circle through `a`, `b` and `c`.', 'Circle through Points'),
	circleTangent: withDoc(
		makeCircleTangent,
		'The circle through `a` and `b` that touches `tangent` at whichever of them is on it, or nearer it. A line between them, for both on it.',
		'Circle by Points and a Tangent'
	),
	ellipseFromFoci: withDoc(makeEllipseFromFoci, 'An ellipse around `focus1` and `focus2`, going `through` a point, which says how large it is, as an ellipse is where the distances to its foci come to the same.', 'Ellipse from Foci'),
	ellipse: withDoc(makeEllipse, 'An ellipse around `center`, with a `radius` along each of its axes, turned by `angle`, in degrees.', 'Ellipse', ['oval']),
	rect: withDoc(makeRect, 'A rectangle from its `origin`, of this `size`.', 'Rectangle', ['box']),
	square: withDoc(makeSquare, 'A square from its `origin`, with sides of this `size`.', 'Square'),
	qr: withDoc(makeQr, 'The QR code of `text`, from its `origin`, this `size` across.', 'QR Code', ['barcode']),
	text: withDoc(makeText, 'The outlines of `text`, set from `origin` on its baseline, at this `size`, in `font`, with `letterSpacing` after each character. `kerning` adds before single characters: where each is in the text, and how much, in thousandths of an em.', 'Text', ['type', 'label']),
	textBox: withDoc(makeTextBox, 'The outlines of `text` set inside `outline`, at this `size`, in `font`: its lines break to stay inside, and what there is no room for is left out. `kerning` adds before single characters: where each is in the text, and how much, in thousandths of an em.', 'Text Box', ['area type', 'paragraph']),
	line: withDoc(makeLine, 'A straight line from `start` to `end`.', 'Line', ['segment']),
	polyline: withDoc(makePolyline, 'Straight lines through each of the points, in turn.', 'Polyline'),
	polygon: withDoc(makePolygon, 'Straight lines through each of the points, and back.', 'Polygon'),
	ngon: withDoc(makeNgon, 'A regular polygon around `center`, with as many sides as `sides`, and its first vertex toward `angle`, in degrees.', 'Regular Polygon', ['ngon', 'hexagon', 'pentagon', 'triangle']),
	star: withDoc(makeStar, 'A star around `center`, of as many `points`, going between `outerRadius` and `innerRadius`, with its first point toward `angle`, in degrees.', 'Star'),
	grid: withDoc(makeGrid, 'A rectangle from its `origin`, of this `size`, with the lines that divide it into this many `columns` and `rows`.', 'Grid'),
	roundRect: withDoc(makeRoundRect, 'A rectangle from its `origin`, of this `size`, with corners rounded by `radius`.', 'Rounded Rectangle', ['round rect', 'rounded box']),
	capsule: withDoc(makeCapsule, 'What is within `radius` of the line from `start` to `end`: a line with round ends.', 'Capsule', ['pill', 'stadium']),
	superellipse: withDoc(makeSuperellipse, 'Between shapes around `center`, by `shape`: 0 is a diamond, 1 an ellipse, 2 a squircle, and more comes toward a rectangle. Less than 0 has its sides drawn in.', 'Superellipse', ['squircle', 'diamond']),
	arc: withDoc(makeArc, 'Part of a circle around `center`, from the angle `start` to `end`, in degrees.', 'Arc'),
	arcThrough: withDoc(makeArcThrough, 'The arc from `start` to `end` that goes through `through`, or a line, for the three in a line.', 'Arc through Points'),
	fan: withDoc(makeFan, 'What is between `innerRadius` and `outerRadius` around `center`, from the angle `start` to `end`, in degrees.', 'Fan', ['sector', 'wedge', 'pie', 'annulus', 'donut']),
	formula: withDoc(makeFormula, 'Where `f` goes as `t` goes from `from` to `to`: a function of a number that gives a point, drawn as curves through `count` pieces of the way.', 'Formula', ['parametric', 'curve', 'function', 'plot', 'lissajous']),
	spiral: withDoc(makeSpiral, 'A line going around `center` as many `turns`, from `startRadius` out to `endRadius`.', 'Spiral'),
	clothoid: withDoc(makeClothoid, 'A line from `start`, going at `angle` in degrees, that bends steadily more along its `length`, from `startCurvature` to `endCurvature`. One over a curvature is the radius of the bend.', 'Clothoid', ['euler spiral', 'cornu']),
	cubic: withDoc(makeCubic, 'A curve from `start` to `end`, drawn toward `control1` and `control2`.', 'Cubic Curve', ['bezier']),
	quadratic: withDoc(makeQuadratic, 'A curve from `start` to `end`, drawn toward `control`.', 'Quadratic Curve', ['bezier', 'parabola']),
	semicircle: withDoc(makeSemicircle, 'Half a circle from `start` round to `end`, and straight back if it is `closed`.', 'Semicircle', ['half circle']),
	transform: withDoc(makeTransformed, 'The same `path`, moved, turned and scaled `by` a matrix.', 'Transform'),
	replicate: withDoc(makeReplicate, 'Copies of `path`, with the matrix `by` applied each number of times `from` this `to` this. 0 is the `path` itself, and below 0 goes the other way.', 'Replicate', ['repeat', 'array', 'duplicate', 'copies']),
})

/** What an argument would have to be, `route` going down through calls to it. */
export interface Change {
	readonly route: readonly number[]
	readonly value: unknown
	/** The row it is of, if that is not the one it is applied to, for what goes across several. */
	readonly row?: string
}

const change = (arg: number, value: unknown): Change => ({ route: [arg], value })

/** How nearly in line two directions have to be, for a curve to be going straight through. */
const IN_LINE = 0.01

/**
 * Where the control across `at` from one that has gone from `was` to `moved` goes. With
 * Option it stays, which is the way to break a curve. With Command it stays in line, as long
 * as it was. Otherwise it is only if it was in line that it is kept so, the same length if
 * it was, for a corner to go on being one.
 */
export function otherControl(
	at: Vec,
	moved: Vec,
	other: Vec,
	was: Vec,
	how?: HandleDrag
): Vec {
	const [mx, my] = sub(moved, at)
	const [ox, oy] = sub(other, at)
	const [wx, wy] = sub(was, at)
	const [movedBy, otherBy, wasBy] = [Math.hypot(mx, my), Math.hypot(ox, oy), Math.hypot(wx, wy)]
	if (how?.symmetric || movedBy === 0) return other
	const inLine = (ox * wx + oy * wy < 0 && Math.abs(ox * wy - oy * wx) <= IN_LINE * otherBy * wasBy) || otherBy === 0
	if (!how?.smooth && !inLine) return other
	const by = !how?.smooth && Math.abs(otherBy - wasBy) <= IN_LINE * wasBy ? 1 : otherBy / movedBy
	return [at[0] - mx * by, at[1] - my * by]
}

/** How a handle is being dragged, by what is held down. */
export interface HandleDrag {
	/** The opposite side goes the other way, so that the center stays where it is. */
	readonly symmetric?: boolean
	/** An angle goes by steps, rather than wherever it is pulled. */
	readonly even?: boolean
	/** A control's other side stays in line with it, however long it was. */
	readonly smooth?: boolean
	/** It is not moved: these of the vertices of what it is of go, as `Handle.vertex` calls them. */
	readonly removing?: readonly string[]
	/** All of these of the parts of what it is of go along with it, however far it has been taken. */
	readonly moving?: readonly string[]
	/** It is not moved: these of the parts of what it is of go to where `map` says of each place. */
	readonly mapping?: { readonly parts: readonly string[]; readonly map: (at: Vec) => Vec }
}

/** A place on a canvas to take hold of a call by. */
export interface Handle {
	/**
	 * What it looks like, which tells what it does: `point` is a place, `translate`
	 * takes the whole, `arrow` pulls a length, `offset` moves an outline out along its normal,
	 * `direction` turns toward where it is,
	 * `dia` a count, and `path` is its own line, such as an edge.
	 */
	/** A `button` does what it does when pressed, with nowhere to be pulled. */
	/**
	 * A `chevron` pulls a length as an `arrow` does, and is the head at the end of the line that
	 * length is, which together look like an arrow, as an axis does.
	 */
	/**
	 * A `slide` is a place that goes along a line, either way or only one: a dot with a head each
	 * way it can go, along `angle`, which `heads` says. It is taken to where it is put, as a `point` is.
	 */
	readonly kind: 'point' | 'translate' | 'arrow' | 'chevron' | 'offset' | 'direction' | 'dia' | 'path' | 'button' | 'slide'
	/** Which ways a `slide` can go, along its `angle` or back against it: both, if it does not say. */
	readonly heads?: 'both' | 'forward' | 'back'
	/** Where it is, but for a `path`, which is everywhere along `path`. */
	readonly at?: Vec
	readonly path?: Path
	/** Which way it pulls, in degrees. */
	readonly angle?: number
	/** What this place on it is called, to say what something has snapped to. */
	readonly name?: string
	/**
	 * What it is the place of, for something else to refer to: the argument at this
	 * index, or one of what that is made of, as `0/1` is the second of the first, or the whole of
	 * what is taken hold of. Otherwise it is only a place.
	 */
	readonly place?: ArgumentPlace | 'self'
	/** How it is worked out, if it is not the place of anything. */
	readonly code?: PlaceCode
	/** What it changes is much smaller than where it is on a canvas, as a scale is. */
	readonly fine?: boolean
	/** A place it snaps to being straight across or down from, as one end of a line does with the other. */
	readonly linesUpWith?: Vec
	/**
	 * It goes along a line, as an `offset` does when reached for, and has nothing it is an
	 * outline of to lie along until then, so it always points the two ways it can go.
	 */
	readonly along?: boolean
	/** It is drawn with a broken line, being there only to take hold of. */
	readonly dashed?: boolean
	/**
	 * It is where the point that something comes to is, and looks like that point, a crosshair,
	 * whatever taking it does: as a `lerp` is taken along the line it is on.
	 */
	readonly crosshair?: true
	/** It pulls in toward what it is measured from, with outside being the other way. */
	readonly inward?: boolean
	/** What it turns around, when it goes by even angles, for the line that it is then on. */
	readonly pivot?: Vec
	/** A `direction` that turns something around, rather than saying which way something goes. */
	readonly rotates?: boolean
	/**
	 * A `direction` that `rotates` and is drawn as the arc it swings along, around its `pivot`, with
	 * a head each way: on a line, where a diamond would look like a place on the line rather than
	 * something taken across it.
	 */
	readonly swings?: boolean
	/** An `arrow` that pulls one side of a box, and so looks like what lies along that side. */
	readonly grip?: boolean
	/**
	 * How far round it is drawn, in degrees, as the crosshair at the origin of axes that are turned is.
	 * It says nothing of which way it pulls, which is `angle`.
	 */
	readonly turn?: number
	/** It is of its own, as a gizmo's are, and stays where it is when there is a box around what it is of. */
	readonly apart?: boolean
	/** It turns something by a corner of the box around it, from outside of that corner, and `at` is the corner. */
	readonly outsideCorner?: boolean
	/** It goes across several rows, each change saying of which, with no numbers of any one of them. */
	readonly across?: boolean
	/** The line it is held out on, which goes when it does. */
	readonly heldOn?: Path
	/**
	 * How far it turns what is selected, in degrees, if nothing written says how far round that is,
	 * so that the box around it can go round with it for as long as it stays selected.
	 */
	turnOf?(to: Vec, how?: HandleDrag): number
	/** What it turns around instead, when the other side goes the other way. */
	readonly middle?: Vec
	/** It stays where it is, when the rest of a grip is shown somewhere else. */
	readonly stays?: boolean
	/** It is about a corner, and is drawn square to say so. */
	readonly corner?: boolean
	/** What it is exactly, more than one thing, as a vertex is how far out and which way. */
	readonly parts?: readonly (readonly number[])[]
	/** It pulls what goes through somewhere else, and is not on it, as a curve's controls are. */
	readonly control?: boolean
	/** It is one of the points of a path's data, for the tool that goes by those, and what it is called there. */
	readonly vertex?: string
	/** It is a line or a curve between two points of a path, and what that is called there. */
	readonly segment?: string
	/** The two points it is between, if it is that. */
	readonly ends?: readonly [Vec, Vec]
	/** The parts it is between, as an edge of a polyline is between two of its points: chosen with it. */
	readonly between?: readonly string[]
	/** It is for the tool that goes by a path's points, and is in the way of all else. */
	readonly ofPoints?: boolean
	/** It does not end up where it is taken to, so it is not to refer to what it snapped to. */
	readonly constrained?: boolean
	/** What has to change, for it to be at `to`, having been taken at `from`. */
	to(to: Vec, from: Vec, how?: HandleDrag): readonly Change[]
	/**
	 * What taking hold of it is about, to someone doing that, whatever else has to change
	 * to bring it about: the top of a rect is its height, though its Y changes as well.
	 */
	readonly means?: readonly HandleMeaning[]
}

/** A number that a handle is about, and what it takes for that to be something else. */
export interface HandleMeaning {
	readonly route: readonly number[]
	readonly index?: number
	/** What has to change for it to be `value`, having been let go of at `to`. */
	set(value: number, to: Vec, how?: HandleDrag): readonly Change[]
}

/** An argument that is a place, by its index, or a place that is one of what an argument is made of, by both. */
export type ArgumentPlace = number | `${number}/${number}`
/** Whether `place` is of an argument, or of something in one, which is written there to be referred to. */
export const isArgumentPlace = (place: Handle['place']): place is ArgumentPlace => place !== undefined && place !== 'self'

/** All that can be done to a call on a canvas. */
export interface Grip {
	readonly handles: readonly Handle[]
	/** What is only there to look at. */
	readonly guides: readonly Path[]
	/** What it is made from, which it no longer shows, being what comes of it. */
	readonly sources?: readonly Path[]
	/** What has to change, for the whole of it to be moved by `delta`. */
	move?(delta: Vec): readonly Change[]
	/** Where in the row it is, if it is in something the row says more about. */
	readonly within?: string
	/** Where else on it matters, to line something else up with, besides its handles. */
	readonly snaps?: Snaps
	/** Where on it each number it is made of belongs, to be shown and typed there. */
	readonly marks?: readonly DimensionMark[]
	/** What it says to the box that goes around whatever is selected. Nothing if it cannot. */
	readonly box?: BoxAnswer
	/** The text it is the outlines of, if it is that, for it to be typed into where it is. */
	readonly text?: TextGrip
}

/** Text as a canvas has to know it to type into it. */
export interface TextGrip {
	readonly value: string
	/** Where its line starts, on its baseline. */
	readonly origin: Vec
	readonly size: number
	/** The line as set, from its origin, or null while there is no font to set it in. */
	readonly glyphs: Glyphs | null
	/** What is added before single characters of it, by where each is in the text, in thousandths of an em. */
	readonly kerning: ReadonlyMap<number, number>
	/** The font it is set in, by its name, and what is added after every character. */
	readonly font: string
	readonly letterSpacing: number
	/** What has to change, for it to say `text`. */
	set(text: string): readonly Change[]
	/** What has to change, for it to be the outlines of its letters as a path, and text no more. */
	expand(): readonly Change[]
}

/**
 * A box goes around everything, and what is in it has to say what can be done to it by that box.
 * What the box cannot do for it, it has handles of its own for.
 */
export interface BoxAnswer {
	/** It can only be scaled by as much each way, for it to go on being what it is. */
	readonly even: boolean
	/** How far round it is, in degrees, which the box goes with, for its axes to be the box's. */
	readonly angle?: number
	/** What has to change, for it to be `x` and `y` times as large along the box, from `about`. */
	scaled(x: number, y: number, about: Vec): readonly Change[]
	/** What has to change, for it to be turned by `degrees` around `about`, if that can be said. */
	turned?(degrees: number, about: Vec): readonly Change[]
	/** Turning it around its own middle would come to the same, as with a circle. */
	readonly round?: boolean
	/** It speaks for several rows, as what is selected or what is in a group, each change saying of which. */
	readonly across?: boolean
	/**
	 * Scaled to nothing one way, it is only lined up that way, as places are, which can be pulled
	 * apart again: so it can be, where anything else goes no smaller than a little.
	 */
	readonly flattens?: boolean
}

/**
 * Which way from a place on a shape a number goes, so as to be clear of the shape.
 * `above-start` is above and along from there, as over the top of a corner.
 */
export type DimensionSide = 'above' | 'above-start' | 'below' | 'left' | 'right'

/** Where on a shape a number belongs: an edge for how long it is, a corner for where. */
export interface DimensionMark {
	readonly route: readonly number[]
	readonly index?: number
	readonly at: Vec
	readonly side: DimensionSide
}

/** The numbers of a place, together, at `at`, which is clear of the shape they are of. */
const pointMarks = (
	route: readonly number[],
	at: Vec,
	side: DimensionSide = 'above'
): DimensionMark[] => [
	{ route, index: 0, at, side },
	{ route, index: 1, at, side },
]

/**
 * How a place that no argument says is worked out from them, as code, for something to
 * refer to it. `part` gives a reference to something in the call, such as `arg0/1`.
 */
export type PlaceCode = (part: (path: string) => string) => string

/** Places, and straight lines, that something can snap to. */
export interface Snaps {
	readonly points?: readonly { readonly at: Vec; readonly name: string; readonly code?: PlaceCode }[]
	readonly lines?: readonly {
		readonly from: Vec
		readonly to: Vec
		readonly name: string
		/** It is the whole straight line through `from` and `to`, and not only what is between them. */
		readonly endless?: true
	}[]
}

/** The lines through `points`, in turn, and back to the first if it is closed. */
const linesThrough = (points: readonly Vec[], closed: boolean): NonNullable<Snaps['lines']>[number][] =>
	points.flatMap((from, i) => {
		const to = points[i + 1] ?? (closed ? points[0] : undefined)
		return to === undefined || points.length < 2 ? [] : [{ from, to, name: 'edge' }]
	})

/**
 * The middle of each of the edges through `points`, as places, the `i`th being the argument at
 * `i`: half of the way along, which is what the middle is, and not what moving it would change.
 */
const middlesThrough = (points: readonly Vec[], closed: boolean): NonNullable<Snaps['points']>[number][] =>
	points.flatMap((from, i) => {
		const j = points[i + 1] === undefined ? (closed ? 0 : undefined) : i + 1
		if (j === undefined || points.length < 2 || j === i) return []
		const to = points[j]!
		const half = (axis: 0 | 1, p: (path: string) => string) => `(/ (+ ${p(`arg${i}/${axis}`)} ${p(`arg${j}/${axis}`)}) @2)`
		return [{ at: [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2] as Vec, name: 'middle', code: (p: (path: string) => string) => `[${half(0, p)} ${half(1, p)}]` }]
	})

export const NO_GRIP: Grip = { handles: [], guides: [] }

/**
 * Whether all there is to a handle is what it changes, with nothing there to begin something
 * else from: which is what it is still taken for, with a tool in hand.
 */
export const onlyShapes = ({ kind, control, place, code, name }: Handle): boolean =>
	kind !== 'path' &&
	(control === true ||
		kind === 'dia' ||
		(place === undefined && code === undefined && name === undefined))

/** A grip the same, for the call that is the argument at `arg`. */
export const under = (arg: number, grip: Grip): Grip => {
	const lower = (changes: readonly Change[]): Change[] =>
		changes.map(({ route, value }) => ({ route: [arg, ...route], value }))
	const { move } = grip
	return {
		guides: grip.guides,
		...(grip.sources === undefined ? {} : { sources: grip.sources }),
		within: grip.within === undefined ? `arg${arg}` : `arg${arg}/${grip.within}`,
		...(grip.text === undefined
			? {}
			: {
					text: {
						...grip.text,
						set: (text: string) => lower(grip.text!.set(text)),
						expand: () => lower(grip.text!.expand()),
					},
				}),
		...(grip.snaps === undefined ? {} : { snaps: grip.snaps }),
		...(grip.marks === undefined
			? {}
			: { marks: grip.marks.map(mark => ({ ...mark, route: [arg, ...mark.route] })) }),
		...(grip.box === undefined
			? {}
			: {
					box: {
						...grip.box,
						scaled: (x: number, y: number, about: Vec) => lower(grip.box!.scaled(x, y, about)),
						...(grip.box.turned === undefined
							? {}
							: { turned: (by: number, about: Vec) => lower(grip.box!.turned!(by, about)) }),
					},
				}),
		handles: grip.handles.map(handle => ({
			...handle,
			to: (to, from, how) => lower(handle.to(to, from, how)),
			...(handle.parts === undefined ? {} : { parts: handle.parts.map(route => [arg, ...route]) }),
			...(handle.means === undefined
				? {}
				: {
						means: handle.means.map(meaning => ({
							...meaning,
							route: [arg, ...meaning.route],
							set: (value: number, to: Vec, how?: HandleDrag) => lower(meaning.set(value, to, how)),
						})),
					}),
		})),
		...(move === undefined ? {} : { move: (delta: Vec) => lower(move(delta)) }),
	}
}

/**
 * The handles of `grip`, which is of the argument at `arg`, as handles of the row around it: each
 * place they are of is said from that row, so that it can be referred to from elsewhere. For a
 * grip that merges them with its own, rather than standing in for the inner one, which `within` says.
 */
export const handlesUnder = (arg: number, grip: Grip): Handle[] => {
	const prefix = grip.within ?? `arg${arg}`
	return grip.handles.map(({ place, code, ...handle }) => {
		const said: PlaceCode | undefined =
			code !== undefined
				? part => code(path => part(`${prefix}/${path}`))
				: typeof place === 'number'
					? part => part(`${prefix}/arg${place}`)
					: place === 'self'
						? part => part(prefix)
						: undefined
		return said === undefined ? handle : { ...handle, code: said }
	})
}

/** A place that is all there is to something: the point itself. */
export const gripOfPoint = (at: Vec): Grip => ({
	marks: pointMarks([], at),
	handles: [{ kind: 'translate', place: 'self', at, to: to => [{ route: [], value: to }] }],
	guides: [],
	move: delta => [{ route: [], value: add(at, delta) }],
	// All there is to it is where it is, wherever that goes.
	box: {
		even: false,
		flattens: true,
		scaled: (x, y, [ax, ay]) => [{ route: [], value: [ax + (at[0] - ax) * x, ay + (at[1] - ay) * y] }],
		turned: (by, [ax, ay]) => {
			const [cos, sin] = [Math.cos((by * Math.PI) / 180), Math.sin((by * Math.PI) / 180)]
			const [x, y] = [at[0] - ax, at[1] - ay]
			return [{ route: [], value: [ax + x * cos - y * sin, ay + x * sin + y * cos] }]
		},
	},
})

interface Vertex {
	readonly point: Vec
	readonly command: string
	readonly args?: readonly Vec[]
}
interface Curve {
	readonly vertices: readonly Vertex[]
	readonly closed: boolean
}
/** The curves of a path, as its places and how each is come to. */
function curvesOf(path: Path): readonly Curve[] {
	return (path as unknown as { curves: readonly Curve[] }).curves
}

/** `path`, with its vertex at `v` of its curve at `c` made something else. */
const withVertices = (
	path: Path,
	c: number,
	change: (vertices: readonly Vertex[]) => readonly Vertex[]
): Path => {
	const curves = curvesOf(path)
	return {
		curves: curves.map((curve, i) =>
			i === c ? { ...curve, vertices: change(curve.vertices) } : curve
		),
	} as unknown as Path
}

/** Only a curve's controls are places, as an arc's are its radii and such. */
const shiftVertex = (vertex: Vertex, delta: Vec): Vertex => ({
	...vertex,
	point: add(vertex.point, delta),
	...(vertex.command === 'C' && vertex.args
		? { args: vertex.args.map(arg => add(arg, delta)) }
		: {}),
})

/** The lines out to a curve's controls, which go with its points. */
const GUIDES_OF_POINTS = new WeakSet<Path>()
export const isGuideOfPoints = (guide: Path): boolean => GUIDES_OF_POINTS.has(guide)

/** What is called a line or a curve between two points of a path, which is the one going into `curve:vertex`. */
const segmentCalled = (c: number, v: number): string => `segment ${c}:${v}`

/** A curve cut at each of its segments that are gone, into what is left between them. */
function curvesLeftOf(vertices: readonly Vertex[], closed: boolean, c: number, gone: readonly string[]): { readonly at: readonly number[]; readonly closed: boolean }[] {
	const count = vertices.length
	const cuts = vertices.flatMap((_, v) => (gone.includes(segmentCalled(c, v)) ? [v] : []))
	const all = vertices.map((_, v) => v)
	if (cuts.length === 0) return [{ at: all, closed }]
	// What goes round begins again at the first of them, and the rest of it is as what does not.
	const start = closed ? cuts[0]! : 0
	const order = all.map(i => (i + start) % count)
	const pieces: number[][] = [[]]
	for (const v of order) {
		// What is open has nothing going into its first, however that is said.
		if (cuts.includes(v) && pieces.at(-1)!.length > 0) pieces.push([])
		pieces.at(-1)!.push(v)
	}
	return pieces.map(at => ({ at, closed: false }))
}

/**
 * `path` without what is called in `gone`: vertices as `curve:vertex`, their neighbors joined as near
 * to how they went as they can be, as a curve goes on out of the one before and into the one after,
 * and segments, which leave what they were between apart. Null if that would leave nothing of it.
 */
export function withoutVertices(path: Path, gone: readonly string[]): Path | null {
	const curves = curvesOf(path)
	const next = curves.flatMap((curve, c) =>
		curvesLeftOf(curve.vertices, curve.closed, c, gone).flatMap(({ at, closed }) => {
			const vertices = at.map(v => curve.vertices[v]!)
			const isGone = (i: number): boolean => gone.includes(`${c}:${at[i]}`)
			const kept = vertices.flatMap((vertex, v) => {
				if (isGone(v)) return []
				// What it now comes from, and how the first of what is gone left that.
				let first = v
				for (let i = v - 1; i >= 0 && isGone(i); i--) first = i
				if (closed && first === 0) for (let i = vertices.length - 1; i > v && isGone(i); i--) first = i
				if (first === v || (!closed && first === 0)) return [vertex]
				const before = vertices[(first - 1 + vertices.length) % vertices.length]!
				const left = vertices[first]!
				if (vertex.command !== 'C' && left.command !== 'C') return [vertex]
				if (vertex.command !== 'C' && vertex.command !== 'L') return [vertex]
				return [
					{
						...vertex,
						command: 'C',
						args: [
							left.command === 'C' && left.args ? left.args[0]! : before.point,
							vertex.command === 'C' && vertex.args ? vertex.args[1]! : vertex.point,
						],
					},
				]
			})
			// A point is not anything drawn, and it takes three to go round.
			if (kept.length < 2) return []
			return [{ vertices: kept, closed: closed && kept.length > 2 }]
		})
	)
	return next.length === 0 ? null : ({ curves: next } as unknown as Path)
}

/** `path`, with what is called in `moving` going where `map` says: a segment is the two points it is between, and a point takes what controls it along. */
function withPartsMapped(path: Path, moving: readonly string[], map: (at: Vec) => Vec): Path {
	const curves = curvesOf(path)
	return {
		curves: curves.map(({ vertices, closed }, c) => {
			const count = vertices.length
			const before = (v: number): number => (v > 0 ? v - 1 : closed ? count - 1 : -1)
			const going = new Set(
				vertices.flatMap((_, v) => [
					...(moving.includes(`${c}:${v}`) || moving.includes(segmentCalled(c, v)) ? [v] : []),
					...(moving.includes(segmentCalled(c, v)) ? [before(v)] : []),
				])
			)
			return {
				vertices: vertices.map((vertex, v) => {
					const own = going.has(v)
					const { args } = vertex
					return {
						...vertex,
						point: own ? map(vertex.point) : vertex.point,
						...(vertex.command === 'C' && args
							? { args: [going.has(before(v)) ? map(args[0]!) : args[0]!, own ? map(args[1]!) : args[1]!] }
							: {}),
					}
				}),
				closed,
			}
		}),
	} as unknown as Path
}

const STEPS_ALONG_A_CURVE = 48

/** How far along a curve its nearest to `to` is, kept from its ends, which are not for it to move. */
function alongCurve(from: Vec, control1: Vec, control2: Vec, end: Vec, to: Vec): number {
	let best = 0.5
	let away = Infinity
	for (let i = 1; i < STEPS_ALONG_A_CURVE; i++) {
		const t = i / STEPS_ALONG_A_CURVE
		const [a, b, c, d] = [(1 - t) ** 3, 3 * (1 - t) ** 2 * t, 3 * (1 - t) * t ** 2, t ** 3]
		const x = a * from[0] + b * control1[0] + c * control2[0] + d * end[0]
		const y = a * from[1] + b * control1[1] + c * control2[1] + d * end[1]
		const distance = Math.hypot(x - to[0], y - to[1])
		if (distance < away) [best, away] = [t, distance]
	}
	return best
}

/**
 * Take hold of a path's data, by its vertices and what controls its curves, as they
 * are all there is to say about it. A vertex takes its controls along.
 */
function gripOfD(path: Path): Grip {
	const curves = curvesOf(path)
	const handles: Handle[] = []
	const guides: Path[] = []
	const whole = (value: Path): Change[] => [change(0, toD(value))]
	curves.forEach(({ vertices, closed }, c) => {
		vertices.forEach(({ point: at, command, args }, v) => {
			const previous = vertices[v - 1] ?? (closed ? vertices.at(-1) : undefined)
			if (command === 'C' && args?.length === 2 && previous !== undefined) {
				const [control1, control2] = args as readonly [Vec, Vec]
				const lines = [line(previous.point, control1), line(at, control2)]
				for (const guide of lines) GUIDES_OF_POINTS.add(guide)
				guides.push(...lines)
				args.forEach((control, a) => {
					// What it comes out of, and the control on the other side of that, if any.
					const anchor = a === 0 ? previous.point : at
					const across = a === 0 ? (v === 0 ? vertices.length - 1 : v - 1) : (v + 1) % vertices.length
					const reaches = a === 0 ? v > 0 || closed : v + 1 < vertices.length || closed
					handles.push({
						kind: 'point',
						name: 'control',
						control: true,
						ofPoints: true,
						at: control,
						pivot: anchor,
						to: (to, _, how) => {
							const moved = how?.even ? evenFrom(anchor, to) : to
							return whole(
								withVertices(path, c, all =>
									all.map((vertex, i) => {
										const args = vertex.args
										if (args === undefined || vertex.command !== 'C') return vertex
										const own = i === v ? args.map((arg, j) => (j === a ? moved : arg)) : args
										return {
											...vertex,
											args:
												reaches && i === across
													? own.map((arg, j) =>
															j === 1 - a ? otherControl(anchor, moved, arg, control, how) : arg
														)
													: own,
										}
									})
								)
							)
						},
					})
				})
			}
			handles.push({
				kind: 'point',
				name: 'anchor',
				ofPoints: true,
				vertex: `${c}:${v}`,
				at,
				to: (to, _, how) => {
					if (how?.removing) {
						const left = withoutVertices(path, how.removing)
						return left === null ? [] : whole(left)
					}
					if (how?.mapping) return whole(withPartsMapped(path, how.mapping.parts, how.mapping.map))
					if (how?.moving) return whole(withPartsMapped(path, how.moving, place => add(place, sub(to, at))))
					return whole(
						withVertices(path, c, all => {
							const delta = sub(to, at)
							const next = (v + 1) % all.length
							return all.map((vertex, i) => {
								if (i === v) {
									const own = vertex.args
									return {
										...vertex,
										point: to,
										...(vertex.command === 'C' && own
											? { args: [own[0]!, add(own[1]!, delta)] }
											: {}),
									}
								}
								const follows = i === next && (closed || next > v)
								return follows && vertex.command === 'C' && vertex.args
									? { ...vertex, args: [add(vertex.args[0]!, delta), vertex.args[1]!] }
									: vertex
							})
						})
					)
				},
			})
		})
	})
	curves.forEach(({ vertices, closed }, c) => {
		vertices.forEach((vertex, v) => {
			const previous = vertices[v - 1] ?? (closed ? vertices.at(-1) : undefined)
			if (previous === undefined) return
			const called = segmentCalled(c, v)
			const { args } = vertex
			const isCurve = vertex.command === 'C' && args?.length === 2
			handles.push({
				kind: 'offset',
				name: 'segment',
				ofPoints: true,
				segment: called,
				ends: [previous.point, vertex.point],
				path: {
					curves: [{ vertices: [{ point: previous.point, command: 'L' }, vertex], closed: false }],
				} as unknown as Path,
				to: (to, from, how) => {
					if (how?.removing) {
						const left = withoutVertices(path, how.removing)
						return left === null ? [] : whole(left)
					}
					if (how?.mapping) return whole(withPartsMapped(path, how.mapping.parts, how.mapping.map))
					const delta = sub(to, from)
					if (how?.moving || !isCurve) return whole(withPartsMapped(path, how?.moving ?? [called], at => add(at, delta)))
					// So that where it was taken goes where it is pulled, by as little as each control can.
					const [control1, control2] = args as readonly [Vec, Vec]
					const t = alongCurve(previous.point, control1, control2, vertex.point, from)
					const [b1, b2] = [3 * (1 - t) ** 2 * t, 3 * (1 - t) * t ** 2]
					const by = b1 * b1 + b2 * b2
					return whole(
						withVertices(path, c, all =>
							all.map((other, i) =>
								i === v
									? {
											...other,
											args: [
												add(control1, [(delta[0] * b1) / by, (delta[1] * b1) / by]),
												add(control2, [(delta[0] * b2) / by, (delta[1] * b2) / by]),
											],
										}
									: other
							)
						)
					)
				},
			})
		})
	})
	return {
		handles,
		guides,
		move: delta =>
			whole(
				curves.reduce<Path>(
					(moved, _, c) =>
						withVertices(moved, c, all => all.map(vertex => shiftVertex(vertex, delta))),
					path
				)
			),
	}
}

/** Where the sides of a circle are, from its center and how far out each way. */
const sidesOf = (rx: string, ry: string): Readonly<Record<string, PlaceCode>> => ({
	right: p => `[(+ ${p('arg0/0')} ${p(rx)}) ${p('arg0/1')}]`,
	bottom: p => `[${p('arg0/0')} (+ ${p('arg0/1')} ${p(ry)})]`,
	left: p => `[(- ${p('arg0/0')} ${p(rx)}) ${p('arg0/1')}]`,
	top: p => `[${p('arg0/0')} (- ${p('arg0/1')} ${p(ry)})]`,
})
const CIRCLE_SIDES = sidesOf('arg1', 'arg1')
const ELLIPSE_SIDES = sidesOf('arg1/0', 'arg1/1')

const QUADRANTS = [
	['right', 0],
	['bottom', 90],
	['left', 180],
	['top', 270],
] as const

/** Where the parts of a rect are, from its top left and size. */
const across = (p: (path: string) => string, start: string, size: string, along: number): string =>
	along === 0
		? p(start)
		: along === 1
			? `(+ ${p(start)} ${p(size)})`
			: `(+ ${p(start)} (/ ${p(size)} 2))`
/** At `x` and `y` of the way across, 2 being the middle, by what is its width and height. */
const placeIn =
	(width: string, height: string) =>
	(x: number, y: number): PlaceCode =>
	p =>
		`[${across(p, 'arg0/0', width, x)} ${across(p, 'arg0/1', height, y)}]`
const rectPlace = placeIn('arg1/0', 'arg1/1')
const squarePlace = placeIn('arg1', 'arg1')

/** A place as far out as `radius` around the center, toward `angle` in degrees, as code. */
const polarCode =
	(
		radius: (p: (path: string) => string) => string,
		angle: (p: (path: string) => string) => string
	): PlaceCode =>
	p =>
		`[(+ ${p('arg0/0')} (* ${radius(p)} (cos (to-rad ${angle(p)})))) (+ ${p('arg0/1')} (* ${radius(p)} (sin (to-rad ${angle(p)}))))]`

const GIZMO_SIZE = 80
/** How far past the end of the X axis what turns a matrix is, and how far round its arc goes either way. */
const GIZMO_TURN_GAP = 16
const GIZMO_TURN_SWEEP = 12
const NGON_RING = 20
/** How far past an ellipse its axis goes, to what turns it. */
const ELLIPSE_FACING = 40
/** How far out a handle stays from what it is measured from, so as to be taken apart from it. */
const HANDLE_CLEAR = 12

/** How far in along each side the middle of a round corner is, for each of its radius. */
const ARC_IN = 1 - Math.SQRT1_2

/** How near to its corner what rounds it comes, for each to be taken hold of on its own side. */
const ROUND_CLEAR = 6

/** How far out from `c` something is, by an arrow that way, which stays clear of `c`. */
const radiusHandle = (arg: number, c: Vec, angle: number, radius: number): Handle => {
	const at = add(c, toward(angle, Math.max(radius, HANDLE_CLEAR)))
	return {
		kind: 'arrow',
		at,
		angle,
		to: to => [change(arg, Math.max(0, radius + dist(c, to) - dist(c, at)))],
	}
}

/** The same, of an outline around `c` that it moves in and out. */
const offsetHandle = (arg: number, c: Vec, angle: number, radius: number): Handle => ({
	...radiusHandle(arg, c, angle, radius),
	kind: 'offset',
})

/** How many of something go around `c`, by a dial on a ring out from it, from `first`. */
const countDial = (arg: number, c: Vec, ring: number, count: number, first = 0): Handle => ({
	kind: 'dia',
	at: add(c, toward(first + 360 / count, ring)),
	to: to => {
		const angle = Math.min(120, Math.max(3.6, shortest(degrees(sub(to, c)) - first)))
		return [change(arg, Math.round(360 / angle))]
	},
})

/** The angle around `c` that `to` is at, by the short way from `angle`. */
const angleNear = (c: Vec, angle: number, to: Vec): number =>
	angle + shortest(degrees(sub(to, c)) - angle)

/** How far apart the angles are that something goes by, if it is to go evenly. */
const ANGLE_STEP = 45

/** The angle to go to, for how it is being dragged. */
const angleHeld = (c: Vec, angle: number, to: Vec, how?: HandleDrag): number => {
	const near = angleNear(c, angle, to)
	return how?.even ? Math.round(near / ANGLE_STEP) * ANGLE_STEP : near
}

/** What turns something around `c`, held out past `from` for it to be clear of it, and the line it is held on. */
function turnedBy(arg: number, c: Vec, angle: number, from: number): { handle: Handle; guide: Path } {
	const at = add(c, toward(angle, from + ELLIPSE_FACING))
	const guide = line(add(c, toward(angle, from)), at)
	return {
		handle: {
			kind: 'direction',
			rotates: true,
			heldOn: guide,
			at,
			pivot: c,
			angle,
			to: (to, _, how) => [change(arg, angleHeld(c, angle, to, how))],
		},
		guide,
	}
}

/** As far from `c` as `to` is, at the nearest of the angles that go evenly. */
export const evenFrom = (c: Vec, to: Vec): Vec =>
	add(c, toward(Math.round(degrees(sub(to, c)) / ANGLE_STEP) * ANGLE_STEP, dist(c, to)))

/** The two ends of something, each going by even angles around the other. */
const evenEnds = (handles: readonly Handle[], a: Vec, b: Vec): Handle[] =>
	handles.map((handle, i) => {
		const other = i === 0 ? b : a
		const middle: Vec = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
		return {
			...handle,
			pivot: other,
			middle,
			to: (to: Vec, _: Vec, how?: HandleDrag) => {
				const around = how?.symmetric ? middle : other
				const at = how?.even ? evenFrom(around, to) : to
				return how?.symmetric
					? [change(i, at), change(1 - i, [middle[0] * 2 - at[0], middle[1] * 2 - at[1]])]
					: [change(i, at)]
			},
		}
	})

/**
 * What a place around `c` comes to, being how far out and which way, of which only one can
 * change: what cannot turn goes straight out along the way it faces, and what cannot go
 * out goes around. If neither can, it is left to say so.
 */
const polarTo = (
	radiusArg: number,
	angleArg: number,
	free: (arg: number) => boolean,
	c: Vec,
	at: Vec,
	angle: number,
	radius: number,
	to: Vec
): readonly Change[] | null => {
	const [out, turns] = [free(radiusArg), free(angleArg)]
	if (out === turns) return null
	if (turns) return [change(angleArg, angleNear(c, angle, to))]
	const [x, y] = toward(angle, 1)
	const moved = sub(to, at)
	return [change(radiusArg, Math.max(0, radius + moved[0] * x + moved[1] * y))]
}

/** The first vertex of what goes around `c`, pulled out as far, and turned as far, as it is. */
const vertexHandle = (
	radiusArg: number,
	angleArg: number,
	free: (arg: number) => boolean,
	c: Vec,
	angle: number,
	radius: number,
	code?: PlaceCode
): Handle => {
	const at = add(c, toward(angle, Math.max(radius, HANDLE_CLEAR)))
	return {
		kind: 'point',
		name: 'vertex',
		parts: [[radiusArg], [angleArg]],
		// Held clear of what it is measured from, it is not then quite at the vertex.
		...(code === undefined || radius < HANDLE_CLEAR ? {} : { code }),
		at,
		pivot: c,
		to: (to, _, how) => {
			const only = polarTo(radiusArg, angleArg, free, c, at, angle, radius, to)
			if (only !== null) return only
			const out = change(radiusArg, Math.max(0, radius + dist(c, to) - dist(c, at)))
			const turned = angleHeld(c, angle, to, how)
			// What is pulled straight out need not come to say which way it faces.
			return turned === angle ? [out] : [out, change(angleArg, turned)]
		},
	}
}

/** A row of points, each of its own argument, that move together. */
/**
 * The edges between each of `points` and the next, and back to the first if `closed`: each to be
 * taken by itself, for the tool that goes by points, which moves the two it is between alike.
 */
const edgesThrough = (points: readonly Vec[], closed: boolean): Handle[] =>
	points.flatMap((from, i): Handle[] => {
		const j = i + 1 < points.length ? i + 1 : closed && points.length > 2 ? 0 : null
		if (j === null) return []
		const to = points[j]!
		return [
			{
				kind: 'offset',
				name: 'edge',
				ofPoints: true,
				ends: [from, to],
				between: [`arg${i}`, `arg${j}`],
				parts: [[i], [j]],
				path: line(from, to),
				to: (at, was) => {
					const delta = sub(at, was)
					return [change(i, add(from, delta)), change(j, add(to, delta))]
				},
			},
		]
	})

/** `grip` with the edges between `points` too, after them, for the points to be reached for first. */
const withEdges = (grip: Grip, points: readonly Vec[], closed: boolean): Grip => ({
	...grip,
	handles: [...grip.handles, ...edgesThrough(points, closed)],
})

const pointsGrip = (
	points: readonly Vec[],
	guides: readonly Path[] = [],
	snaps?: Snaps,
	/** What comes first is taken last, where they are in the same place. */
	order: readonly number[] = points.map((_, i) => i)
): Grip => ({
	...(snaps === undefined ? {} : { snaps }),
	marks: points.flatMap((at, i) => pointMarks([i], at)),
	handles: order.map(i => ({
		kind: 'point',
		place: i,
		at: points[i]!,
		to: (to: Vec) => [change(i, to)],
	})),
	guides,
	move: delta => points.map((at, i) => change(i, add(at, delta))),
})

/**
 * Take hold of a path by its anchors. Each moves with its handles, and a handle that goes the
 * other way from the one across from it goes on doing so, as long as it stays, when that is moved.
 * Each change is of that anchor only, so that anything else written in the vector stays.
 */
function anchorsGrip(anchors: readonly unknown[], closed: boolean): Grip {
	const all = anchors.map(partsOfAnchor)
	const written = (i: number, next: AnchorParts): unknown => {
		const anchor = anchors[i]
		if (Array.isArray(anchor)) return next.at
		const keys = Object.keys(anchor as object) as (keyof AnchorParts)[]
		return Object.fromEntries(keys.map(key => [key, next[key] ?? UNSET]))
	}
	const only = (i: number, next: AnchorParts): Change[] => [
		change(0, anchors.map((_, j) => (j === i ? written(i, next) : UNSET))),
	]
	const movedBy = (anchor: AnchorParts, delta: Vec): AnchorParts => ({
		at: add(anchor.at, delta),
		...(anchor.in === undefined ? {} : { in: add(anchor.in, delta) }),
		...(anchor.out === undefined ? {} : { out: add(anchor.out, delta) }),
	})
	/** `other`, turned to go on going the other way from `moved`, if it went that way from where it was. */
	const across = (at: Vec, was: Vec, moved: Vec, other: Vec | undefined): Vec | undefined => {
		if (other === undefined) return undefined
		const a = sub(was, at)
		const b = sub(other, at)
		const cross = a[0] * b[1] - a[1] * b[0]
		const dot = a[0] * b[0] + a[1] * b[1]
		if (dot >= 0 || Math.abs(cross) > IN_LINE * Math.hypot(...a) * Math.hypot(...b)) return other
		const toward = sub(moved, at)
		const reach = Math.hypot(...toward)
		if (reach === 0) return other
		const length = Math.hypot(...b)
		return [at[0] - (toward[0] / reach) * length, at[1] - (toward[1] / reach) * length]
	}
	const handles = all.flatMap((anchor, i): Handle[] => {
		const pulled = (side: 'in' | 'out'): Handle[] => {
			const at = anchor[side]
			if (at === undefined) return []
			const other = side === 'in' ? 'out' : 'in'
			return [
				{
					kind: 'point',
					at,
					control: true,
					to: to => only(i, { ...anchor, [side]: to, [other]: across(anchor.at, at, to, anchor[other]) }),
				},
			]
		}
		return [
			...pulled('in'),
			...pulled('out'),
			{ kind: 'point', at: anchor.at, to: to => only(i, movedBy(anchor, sub(to, anchor.at))) },
		]
	})
	const ats = all.map(anchor => anchor.at)
	return {
		handles,
		guides: all.flatMap(anchor =>
			[anchor.in, anchor.out].flatMap(handle => (handle === undefined ? [] : [line(anchor.at, handle)]))
		),
		snaps: { lines: linesThrough(ats, closed) },
		move: delta => [change(0, all.map((anchor, i) => written(i, movedBy(anchor, delta))))],
	}
}

/** Take hold of what has all of its places in one vector, as its first argument. */
const placesGrip = (places: readonly Vec[]): Grip => ({
	handles: places.map((at, i) => ({
		kind: 'point',
		at,
		to: (to: Vec) => [change(0, places.map((other, j) => (j === i ? to : other)))],
	})),
	guides: [],
	move: delta => [change(0, places.map(at => add(at, delta)))],
})

/** Take hold of a matrix written out, by its axes, its corner, and a ring to turn it. */
function matrixGrip(m: Mat, arg: number): Grip {
	const [a, b, c, d, tx, ty] = m
	const t: Vec = [tx, ty]
	const along = (x: number, y: number): Vec => [
		tx + (a * x + c * y) * GIZMO_SIZE,
		ty + (b * x + d * y) * GIZMO_SIZE,
	]
	const axisX = along(1, 0)
	const axisY = along(0, 1)
	const corner = along(1, 1)
	const at = (value: Mat): Change[] => [change(arg, value)]
	const inLocal = (to: Vec): Vec => {
		const det = a * d - b * c
		const [x, y] = sub(to, t)
		return [(d * x - c * y) / det / GIZMO_SIZE, (a * y - b * x) / det / GIZMO_SIZE]
	}
	return {
		handles: [
			{
				kind: 'path',
				fine: true,
				path: circle(t, GIZMO_SIZE / 2),
				dashed: true,
				to(to, from) {
					const turn = (degrees(sub(to, t)) - degrees(sub(from, t))) * (Math.PI / 180)
					const cos = Math.cos(turn)
					const sin = Math.sin(turn)
					return at([
						cos * a - sin * b,
						sin * a + cos * b,
						cos * c - sin * d,
						sin * c + cos * d,
						tx,
						ty,
					])
				},
			},
			{
				kind: 'point',
				fine: true,
				at: axisX,
				to: to => {
					const [x, y] = sub(to, t)
					return at([x / GIZMO_SIZE, y / GIZMO_SIZE, c, d, tx, ty])
				},
			},
			{
				kind: 'point',
				fine: true,
				at: axisY,
				to: to => {
					const [x, y] = sub(to, t)
					return at([a, b, x / GIZMO_SIZE, y / GIZMO_SIZE, tx, ty])
				},
			},
			{
				kind: 'point',
				fine: true,
				at: corner,
				to: to => {
					const [sx, sy] = inLocal(to)
					return at([a * sx, b * sx, c * sy, d * sy, tx, ty])
				},
			},
			{ kind: 'translate', at: t, to: to => at([a, b, c, d, to[0], to[1]]) },
		],
		guides: [line(t, axisX), line(t, axisY), line(axisX, corner), line(axisY, corner)],
		move: delta => at([a, b, c, d, tx + delta[0], ty + delta[1]]),
	}
}

const GRADIENT_END_NAMES = ['gradient start', 'gradient end']

/** Whether a handle is an end of a gradient, which is in the way of others until it is asked for. */
export const isGradientEnd = (handle: Handle): boolean => GRADIENT_END_NAMES.includes(handle.name ?? '')

/** The lines between the ends of gradients, which are shown with them. */
export const GRADIENT_GUIDES = new WeakSet<Path>()

/** How many digits past the point a ratio of a box is written to, where a gradient starts and ends. */
export const RATIO_DIGITS = 3

/**
 * `grip`, with the ends of the gradient that `path` is filled with to take hold of, where
 * `given` says it is filled with one: each where it is in the box of the path, and written as
 * how far across and down that box it is. They come last, to be taken hold of before a handle
 * of the path that is at the same place, as the sides of a box are at first.
 */
function withGradientEnds(grip: Grip, path: unknown, given: unknown): Grip {
	const said = given !== null && typeof given === 'object' && !Array.isArray(given) ? (given as Readonly<Record<string, unknown>>) : {}
	const { fill } = said
	if (!isGradient(fill)) return grip
	const outline = path instanceof RectValue ? outlineOf(path) : isPath(path) ? path.path : null
	if (outline === null) return grip
	// In the box it had before it was turned, if it was, and from there to where it is now.
	const frame = isPath(path) ? path.frame : undefined
	const back = frame === undefined ? null : (Mat2d.invert(frame.by) as unknown as Mat | null)
	if (frame !== undefined && back === null) return grip
	const [[left, top], [right, bottom]] = frame?.bounds ?? bounds(outline)
	const [width, height] = [right - left, bottom - top]
	if (!(width > 0) || !(height > 0)) return grip
	const turned = (at: Vec, by: Mat | null | undefined): Vec =>
		by === null || by === undefined ? at : ([...Vec2.transformMat2d(at, by)] as unknown as Vec)
	const place = ([x, y]: Vec): Vec => turned([left + width * x, top + height * y], frame?.by)
	// As fine as a unit of the canvas is, across the longer side of the box, and no finer than a
	// thousandth, which is as fine as it is written by hand.
	const digits = Math.min(RATIO_DIGITS, Math.max(0, Math.ceil(Math.log10(Math.max(width, height)))) + 1)
	const round = (value: number) => Number(value.toFixed(digits))
	const ratio = (at: Vec): Vec => {
		const [x, y] = turned(at, back)
		return [round((x - left) / width), round((y - top) / height)]
	}
	const [start, end] = [place(fill.from), place(fill.to)]
	const handle = (name: string, at: Vec, moved: (to: Vec) => GradientValue): Handle => ({
		kind: 'point',
		name,
		at,
		// It is a place in a box, which is nothing to refer to another place by.
		constrained: true,
		to: to => [change(1, { ...said, fill: moved(ratio(to)) })],
	})
	const between = line(start, end)
	GRADIENT_GUIDES.add(between)
	return {
		...grip,
		handles: [
			...grip.handles,
			handle('gradient start', start, at => new GradientValue(fill.kind, fill.stops, at, fill.to)),
			handle('gradient end', end, at => new GradientValue(fill.kind, fill.stops, fill.from, at)),
		],
		guides: [...grip.guides, between],
	}
}

type Maker = (
	args: readonly unknown[],
	inner: (arg: number) => Grip | null,
	proportional: (arg: number) => boolean,
	/** Whether the argument at `arg` can come to be something else, not being pinned, for one. */
	free: (arg: number) => boolean
) => Grip

const makers: Map<unknown, Maker> = new Map<unknown, Maker>([
	[
		makeD,
		([d]) => {
			// Data being written need not be a path yet, and then there is nothing to hold.
			try {
				return gripOfD(fromD(d as string))
			} catch {
				return NO_GRIP
			}
		},
	],
	// What it is the style of is taken hold of, and so are the ends of a gradient it is filled with.
	[makeStyled, ([path, given], inner) => withGradientEnds(inner(0) ?? NO_GRIP, path, given)],
	[
		makeCircle,
		([center, radius]) => {
			const c = center as Vec
			const r = radius as number
			return {
				marks: [...pointMarks([0], [c[0], c[1] - r]), { route: [1], at: [c[0] + r, c[1]], side: 'right' }],
				handles: [
					{
						kind: 'offset',
						name: 'right',
						at: [c[0] + r, c[1]],
						angle: 0,
						to: to => [change(1, dist(c, to))],
					},
					{ kind: 'translate', name: 'center', place: 0, at: c, to: to => [change(0, to)] },
				],
				guides: [],
				snaps: {
					points: QUADRANTS.map(([name, angle]) => ({
						at: add(c, toward(angle, r)),
						name,
						code: CIRCLE_SIDES[name]!,
					})),
					// Its axes, which go on past it, as a line through its middle is what most lines up with it.
					lines: [
						{ from: c, to: add(c, toward(0, r)), name: 'horizontal', endless: true },
						{ from: c, to: add(c, toward(90, r)), name: 'vertical', endless: true },
					],
				},
				move: delta => [change(0, add(c, delta))],
			}
		},
	],
	[
		makeEllipse,
		([center, radius, turned]) => {
			const c = center as Vec
			const [rx, ry] = radius as Vec
			const first = finiteAngle(turned)
			// Exactly where it is, unturned, as most are.
			const on = (x: number, y: number): Vec => {
				if (first === 0) return [c[0] + x, c[1] + y]
				const [cos, sin] = toward(first, 1)
				return [c[0] + x * cos - y * sin, c[1] + x * sin + y * cos]
			}
			const across = (to: Vec, axis: number): number => {
				const [x, y] = toward(first + axis, 1)
				return Math.abs((to[0] - c[0]) * x + (to[1] - c[1]) * y)
			}
			const facing = on(rx + ELLIPSE_FACING, 0)
			const faced = line(on(rx, 0), facing)
			// Saying where a side is by its numbers goes only for one that is not turned.
			// Out along its own axes, which are then not along those of the canvas.
			const turnedSides: Readonly<Record<string, PlaceCode>> = (() => {
				const cos = (p: (path: string) => string) => `(cos (to-rad ${p('arg2')}))`
				const sin = (p: (path: string) => string) => `(sin (to-rad ${p('arg2')}))`
				const at =
					(
						by: string,
						x: readonly [string, typeof cos],
						y: readonly [string, typeof cos]
					): PlaceCode =>
					p =>
						`[(${x[0]} ${p('arg0/0')} (* ${p(by)} ${x[1](p)})) (${y[0]} ${p('arg0/1')} (* ${p(by)} ${y[1](p)}))]`
				return {
					right: at('arg1/0', ['+', cos], ['+', sin]),
					left: at('arg1/0', ['-', cos], ['-', sin]),
					bottom: at('arg1/1', ['-', sin], ['+', cos]),
					top: at('arg1/1', ['+', sin], ['-', cos]),
				}
			})()
			const side = (name: string): { code: PlaceCode } => ({
				code: first === 0 ? ELLIPSE_SIDES[name]! : turnedSides[name]!,
			})
			return {
				marks: [
					...pointMarks([0], on(0, -ry)),
					{ route: [1], index: 0, at: on(rx, 0), side: 'right' },
					{ route: [1], index: 1, at: on(0, ry), side: 'below' },
					{ route: [2], at: facing, side: 'right' },
				],
				handles: [
					{
						kind: 'arrow',
						grip: true,
						name: 'right',
						at: on(rx, 0),
						angle: first,
						to: to => [change(1, [across(to, 0), UNSET])],
					},
					{
						kind: 'arrow',
						grip: true,
						name: 'bottom',
						at: on(0, ry),
						angle: first + 90,
						to: to => [change(1, [UNSET, across(to, 90)])],
					},
					{
						kind: 'direction',
						rotates: true,
						heldOn: faced,
						at: facing,
						pivot: c,
						angle: first,
						to: (to, _, how) => [change(2, angleHeld(c, first, to, how))],
					},
					{ kind: 'translate', name: 'center', place: 0, at: c, to: to => [change(0, to)] },
				],
				guides: [faced],
				snaps: {
					points: [
						{ at: on(rx, 0), name: 'right', ...side('right') },
						{ at: on(0, ry), name: 'bottom', ...side('bottom') },
						{ at: on(-rx, 0), name: 'left', ...side('left') },
						{ at: on(0, -ry), name: 'top', ...side('top') },
					],
					// Its axes, which go on past it, and go round with it.
					lines: [
						{ from: c, to: on(rx, 0), name: first === 0 ? 'horizontal' : 'x axis', endless: true },
						{ from: c, to: on(0, ry), name: first === 0 ? 'vertical' : 'y axis', endless: true },
					],
				},
				move: delta => [change(0, add(c, delta))],
			}
		},
	],
	[
		makeEllipseFromFoci,
		args => {
			const [focus1, focus2, through] = args as [Vec, Vec, Vec]
			const grip = pointsGrip(args as Vec[], [line(focus1, through), line(focus2, through)])
			const [first, second, last] = grip.handles
			return { ...grip, handles: [...evenEnds([first!, second!], focus1, focus2), last!] }
		},
	],
	[
		makeCircleFromDiameter,
		args => {
			const [a, b] = args as [Vec, Vec]
			return pointsGrip(args as Vec[], [line(a, b)], { points: roundPlaces(circleOfDiameter(a, b), diameterCode) })
		},
	],
	[
		makeArcThrough,
		args => {
			const [start, through, end] = args as [Vec, Vec, Vec]
			const arc = arcOfThree(start, through, end)
			// Where it goes round is a place, as long as it goes round anything.
			const center = (p: (path: string) => string) => {
				const { x, y } = throughCode(p)
				return `[${x} ${y}]`
			}
			return pointsGrip(args as Vec[], [], { points: arc === null ? [] : [{ at: arc.center, name: 'center', code: center }] })
		},
	],
	[
		makeCircleTangent,
		(args, inner) => {
			// Where it goes through, and the tangent as it is taken hold of, if it is.
			const points = pointsGrip([args[0] as Vec, args[1] as Vec])
			const tangent = inner(2)
			return tangent === null ? points : { ...points, handles: [...points.handles, ...tangent.handles], guides: [...points.guides, ...tangent.guides] }
		},
	],
	[
		makeCircleThrough,
		args => {
			const [a, b, c] = args as [Vec, Vec, Vec]
			return pointsGrip(args as Vec[], [], { points: roundPlaces(circleThrough(a, b, c), throughCode) })
		},
	],
	[
		makeRect,
		([origin, size], _inner, proportional) => {
			const s = origin as Vec
			const e = add(s, size as Vec)
			const middle: Vec = [(s[0] + e[0]) / 2, (s[1] + e[1]) / 2]
			const moved = (delta: Vec): Change[] => [change(0, add(s, delta))]
			// From one side to the other, on each axis: the far side stays where it is,
			// or goes the other way, for the center to stay where it is.
			const across = (axis: 0 | 1, near: number, far: number): Change[] => {
				const [from, to] = near < far ? [near, far] : [far, near]
				const start = axis === 0 ? [from, UNSET] : [UNSET, from]
				const extent = axis === 0 ? [to - from, UNSET] : [UNSET, to - from]
				return [change(0, start), change(1, extent)]
			}
			const opposite = (axis: 0 | 1, at: number, far: number, how?: HandleDrag): number =>
				how?.symmetric ? middle[axis] * 2 - at : far
			const left = (x: number, how?: HandleDrag) => across(0, x, opposite(0, x, e[0], how))
			const right = (x: number, how?: HandleDrag) => across(0, opposite(0, x, s[0], how), x)
			const top = (y: number, how?: HandleDrag) => across(1, y, opposite(1, y, e[1], how))
			const bottom = (y: number, how?: HandleDrag) => across(1, opposite(1, y, s[1], how), y)
			// A length, from the side that stays, out the way it was let go of: or either way
			// from the middle, if that is what stayed.
			const length = (
				axis: 0 | 1,
				far: number,
				side: (at: number, how?: HandleDrag) => Change[]
			): HandleMeaning => ({
				route: [1],
				index: axis,
				set(value, to, how) {
					const way = Math.sign(to[axis] - far) || 1
					return side(how?.symmetric ? middle[axis] + (way * value) / 2 : far + way * value, how)
				},
			})
			const widthBy = { left: length(0, e[0], left), right: length(0, s[0], right) }
			const heightBy = { top: length(1, e[1], top), bottom: length(1, s[1], bottom) }

			// With its width and height going together, a side takes the other axis along:
			// about the middle of it, for a side, and away from the corner across, for a corner.
			// What is 0 says nothing of a ratio, so that goes as if they did not.
			const extent: Vec = [Math.abs(e[0] - s[0]), Math.abs(e[1] - s[1])]
			const keeps = proportional(1) && extent[0] > 0 && extent[1] > 0
			interface Side {
				readonly axis: 0 | 1
				readonly far: number
				readonly at: number
				readonly go: (at: number, how?: HandleDrag) => Change[]
			}
			const sides = {
				left: { axis: 0, far: e[0], at: s[0], go: left },
				right: { axis: 0, far: s[0], at: e[0], go: right },
				top: { axis: 1, far: e[1], at: s[1], go: top },
				bottom: { axis: 1, far: s[1], at: e[1], go: bottom },
			} as const satisfies Record<string, Side>
			const stays = (side: Side, how?: HandleDrag): number =>
				how?.symmetric ? middle[side.axis] : side.far
			const reach = (side: Side, how?: HandleDrag): number => Math.abs(side.at - stays(side, how))
			const wayTo = (side: Side, at: number, how?: HandleDrag): number =>
				Math.sign(at - stays(side, how)) || 1
			const factor = (side: Side, at: number, how?: HandleDrag): number =>
				Math.abs(at - stays(side, how)) / reach(side, how)
			const scaled = (side: Side, by: number, way: number, how?: HandleDrag): Change[] =>
				side.go(stays(side, how) + way * by * reach(side, how), how)
			const sideTo = (side: Side, at: number, how?: HandleDrag): Change[] => {
				if (!keeps) return side.go(at, how)
				const other = side.axis === 0 ? 1 : 0
				const half = (extent[other] * factor(side, at, how)) / 2
				return [...side.go(at, how), ...across(other, middle[other] - half, middle[other] + half)]
			}
			const cornerBy = (a: Side, b: Side, by: number, to: Vec, how?: HandleDrag): Change[] => [
				...scaled(a, by, wayTo(a, to[a.axis], how), how),
				...scaled(b, by, wayTo(b, to[b.axis], how), how),
			]
			const cornerTo = (a: Side, b: Side, to: Vec, how?: HandleDrag): Change[] =>
				keeps
					? cornerBy(a, b, Math.max(factor(a, to[a.axis], how), factor(b, to[b.axis], how)), to, how)
					: [...a.go(to[a.axis], how), ...b.go(to[b.axis], how)]
			const scaledSideBy = (side: Side, by: number, to: Vec, how?: HandleDrag): Change[] =>
				sideTo(side, stays(side, how) + wayTo(side, to[side.axis], how) * by * reach(side, how), how)
			const sideMeans = (side: Side, plain: HandleMeaning): readonly HandleMeaning[] =>
				keeps
					? [
							{
								route: [1],
								index: side.axis,
								set: (value, to, how) => scaledSideBy(side, value / extent[side.axis], to, how),
							},
						]
					: [plain]
			const cornerMeans = (
				a: Side,
				b: Side,
				plainA: HandleMeaning,
				plainB: HandleMeaning
			): readonly HandleMeaning[] =>
				keeps
					? [a, b].map(side => ({
							route: [1],
							index: side.axis,
							set: (value: number, to: Vec, how?: HandleDrag) =>
								cornerBy(a, b, value / extent[side.axis], to, how),
						}))
					: [plainA, plainB]
			return {
				// Whichever way it was drawn, a length goes by the edge that is clear of the rest.
				marks: [
					...pointMarks([0], s, 'above-start'),
					{ route: [1], index: 0, at: [middle[0], Math.max(s[1], e[1])], side: 'below' },
					{ route: [1], index: 1, at: [Math.max(s[0], e[0]), middle[1]], side: 'right' },
				],
				handles: [
					{ kind: 'offset', name: 'left', code: rectPlace(0, 2), angle: 0, at: [s[0], middle[1]], means: sideMeans(sides.left, widthBy.left), to: (to, _, how) => sideTo(sides.left, to[0], how) },
					{ kind: 'offset', name: 'top', code: rectPlace(2, 0), angle: 90, at: [middle[0], s[1]], means: sideMeans(sides.top, heightBy.top), to: (to, _, how) => sideTo(sides.top, to[1], how) },
					{ kind: 'offset', name: 'right', code: rectPlace(1, 2), angle: 0, at: [e[0], middle[1]], means: sideMeans(sides.right, widthBy.right), to: (to, _, how) => sideTo(sides.right, to[0], how) },
					{ kind: 'offset', name: 'bottom', code: rectPlace(2, 1), angle: 90, at: [middle[0], e[1]], means: sideMeans(sides.bottom, heightBy.bottom), to: (to, _, how) => sideTo(sides.bottom, to[1], how) },
					// Its origin is a place it is given, and looks like one, though it is a corner too.
					{ kind: 'point', corner: true, crosshair: true, name: 'top left', place: 0, angle: 45, at: s, constrained: keeps, means: cornerMeans(sides.left, sides.top, widthBy.left, heightBy.top), to: (to, _, how) => cornerTo(sides.left, sides.top, to, how) },
					{ kind: 'point', corner: true, name: 'top right', code: rectPlace(1, 0), angle: -45, at: [e[0], s[1]], means: cornerMeans(sides.right, sides.top, widthBy.right, heightBy.top), to: (to, _, how) => cornerTo(sides.right, sides.top, to, how) },
					{ kind: 'point', corner: true, name: 'bottom left', code: rectPlace(0, 1), angle: -45, at: [s[0], e[1]], means: cornerMeans(sides.left, sides.bottom, widthBy.left, heightBy.bottom), to: (to, _, how) => cornerTo(sides.left, sides.bottom, to, how) },
					{ kind: 'point', corner: true, name: 'bottom right', code: rectPlace(1, 1), angle: 45, at: e, means: cornerMeans(sides.right, sides.bottom, widthBy.right, heightBy.bottom), to: (to, _, how) => cornerTo(sides.right, sides.bottom, to, how) },
				],
				guides: [],
				snaps: {
					points: [{ at: middle, name: 'center', code: rectPlace(2, 2) }],
					// Its sides are from corner to corner, and go on past them once they have been gone over, as an
					// edge of anything does: every side of every rect going on is too much to snap to at once.
					lines: [
						{ from: s, to: [e[0], s[1]], name: 'top' },
						{ from: [e[0], s[1]], to: e, name: 'right' },
						{ from: e, to: [s[0], e[1]], name: 'bottom' },
						{ from: [s[0], e[1]], to: s, name: 'left' },
					],
				},
				move: moved,
			}
		},
	],
	[
		makeSquare,
		([origin, side]) => {
			const s = origin as Vec
			const size = side as number
			const e = add(s, [size, size])
			const middle: Vec = [s[0] + size / 2, s[1] + size / 2]
			const moved = (delta: Vec): Change[] => [change(0, add(s, delta))]
			// A side stays where it is across from what is being taken, and the rest follows.
			const sized = (next: number): Change => change(1, next)
			const fromFar = (x: number, y: number): Change[] => {
				const next = Math.max(e[0] - x, e[1] - y)
				return [change(0, [e[0] - next, e[1] - next]), sized(next)]
			}
			// Or the other side goes the other way, for the center to stay where it is.
			const around = (half: number): Change[] => [
				change(0, [middle[0] - half, middle[1] - half]),
				sized(half * 2),
			]
			return {
				marks: [
					...pointMarks([0], s, 'above-start'),
					{ route: [1], at: [middle[0], Math.max(s[1], e[1])], side: 'below' },
				],
				handles: [
					{ kind: 'offset', name: 'right', code: squarePlace(1, 2), angle: 0, at: [e[0], middle[1]], to: (to, _, how) => (how?.symmetric ? around(to[0] - middle[0]) : [sized(to[0] - s[0])]) },
					{ kind: 'offset', name: 'bottom', code: squarePlace(2, 1), angle: 90, at: [middle[0], e[1]], to: (to, _, how) => (how?.symmetric ? around(to[1] - middle[1]) : [sized(to[1] - s[1])]) },
					{
						kind: 'point',
						corner: true,
						name: 'top left',
						place: 0,
						angle: 45,
						at: s,
						means: [{ route: [1], set: value => [change(0, [e[0] - value, e[1] - value]), sized(value)] }],
						to: (to, _, how) =>
							how?.symmetric
								? around(Math.max(middle[0] - to[0], middle[1] - to[1]))
								: fromFar(to[0], to[1]),
					},
					{ kind: 'point', corner: true, name: 'bottom right', code: squarePlace(1, 1), angle: 45, at: e, to: (to, _, how) => (how?.symmetric ? around(Math.max(to[0] - middle[0], to[1] - middle[1])) : [sized(Math.max(to[0] - s[0], to[1] - s[1]))]) },
				],
				guides: [],
				snaps: {
					points: [
						{ at: middle, name: 'center', code: squarePlace(2, 2) },
						{ at: [e[0], s[1]], name: 'top right', code: squarePlace(1, 0) },
						{ at: [s[0], e[1]], name: 'bottom left', code: squarePlace(0, 1) },
					],
					// Its sides are from corner to corner, and go on past them once they have been gone over, as an
					// edge of anything does: every side of every rect going on is too much to snap to at once.
					lines: [
						{ from: s, to: [e[0], s[1]], name: 'top' },
						{ from: [e[0], s[1]], to: e, name: 'right' },
						{ from: e, to: [s[0], e[1]], name: 'bottom' },
						{ from: [s[0], e[1]], to: s, name: 'left' },
					],
				},
				move: moved,
			}
		},
	],
	[
		makeLine,
		args => {
			const [start, end] = args as [Vec, Vec]
			const grip = pointsGrip(args as Vec[], [], {
				points: [
					{
						at: [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2],
						name: 'middle',
						// Half is what the middle is, and not what moving it would change.
						code: p => `[(/ (+ ${p('arg0/0')} ${p('arg1/0')}) @2) (/ (+ ${p('arg0/1')} ${p('arg1/1')}) @2)]`,
					},
				],
				lines: [{ from: start, to: end, name: 'line' }],
			})
			return { ...grip, handles: evenEnds(grip.handles, start, end) }
		},
	],
	[makeTriangleStrip, args => placesGrip(args[0] as Vec[])],
	// As many places as a pointer went through, which is not something to take hold of one by one.
	[makeSpray, args => ({ ...placesGrip(args[0] as Vec[]), handles: [] })],
	[
		makeDubinsChain,
		args => {
			const stops = (args[0] as DubinsStop[]).map(flatStop)
			const usual = args[1] as number
			const atOf = ([x = 0, y = 0]: number[]): Vec => [x, y]
			const movedTo = ([, , angle = 0, ...rest]: number[], [x, y]: Vec): number[] => [x, y, angle, ...rest]
			const tipOf = (stop: number[]): Vec => {
				const radians = ((stop[2] ?? 0) * Math.PI) / 180
				const reach = stop[3] ?? usual
				const [x, y] = atOf(stop)
				return [x + Math.cos(radians) * reach, y + Math.sin(radians) * reach]
			}
			const withStop = (i: number, next: number[]): Change[] => [
				change(0, stops.map((other, j) => nestedStop(j === i ? next : other))),
			]
			return {
				handles: stops.flatMap((stop, i): Handle[] => {
					const at = atOf(stop)
					const angle = stop[2] ?? 0
					return [
						// It turns toward where it is taken, and how far that is is how tightly it comes to there.
						{
							kind: 'direction',
							at: tipOf(stop),
							pivot: at,
							angle,
							to: (to, _, how) => withStop(i, [at[0], at[1], angleHeld(at, angle, to, how), Math.max(dist(at, to), 1e-3)]),
						},
						{ kind: 'point', at, to: to => withStop(i, movedTo(stop, to)) },
					]
				}),
				guides: stops.map(stop => line(atOf(stop), tipOf(stop))),
				move: delta => [change(0, stops.map(stop => nestedStop(movedTo(stop, add(atOf(stop), delta)))))],
			}
		},
	],
	[
		makeBelt,
		args => {
			const circles = args[0] as BeltCircle[]
			const withCircle = (i: number, next: BeltCircle): Change[] => [
				change(0, circles.map((other, j) => (j === i ? next : other))),
			]
			return {
				handles: circles.flatMap(([center, radius, clockwise], i): Handle[] => [
					{ ...radiusHandle(0, center, 0, radius), to: to => withCircle(i, [center, Math.max(0, dist(center, to)), clockwise]) },
					// Pressed, the rope goes around the other way: it points the way it goes now.
					...(radius > 0
						? [
								{
									kind: 'button',
									at: add(center, toward(180, Math.max(radius, HANDLE_CLEAR))),
									angle: clockwise ? -90 : 90,
									to: () => withCircle(i, [center, radius, !clockwise]),
								} satisfies Handle,
							]
						: []),
					{ kind: 'point', at: center, to: to => withCircle(i, [to, radius, clockwise]) },
				]),
				guides: circles.flatMap(([center, radius]) => (radius > 0 ? [circle(center, radius)] : [])),
				move: delta => [change(0, circles.map(([center, ...rest]) => [add(center, delta), ...rest]))],
			}
		},
	],
	[makePolyline, args => withEdges(pointsGrip(args as Vec[], [], { points: middlesThrough(args as Vec[], false), lines: linesThrough(args as Vec[], false) }), args as Vec[], false)],
	[makeAnchors, args => anchorsGrip(args[0] as unknown[], args[1] === true)],
	[makePolygon, args => withEdges(pointsGrip(args as Vec[], [], { points: middlesThrough(args as Vec[], true), lines: linesThrough(args as Vec[], true) }), args as Vec[], true)],
	[
		makeQuadratic,
		args => {
			const [start, control, end] = args as Vec[]
			// A place where it goes through, before what only pulls it, wherever they coincide.
			const grip = pointsGrip(args as Vec[], [line(start!, control!), line(end!, control!)], undefined, [1, 0, 2])
			return {
				...grip,
				handles: grip.handles.map(handle => (handle.place === 1 ? { ...handle, control: true } : handle)),
			}
		},
	],
	[makeSemicircle, args => pointsGrip(args.slice(0, 2) as Vec[])],
	[
		makeCubic,
		args => {
			const [start, control1, control2, end] = args as Vec[]
			// A place where it goes through, before what only pulls it, wherever they coincide.
			const grip = pointsGrip(
				args as Vec[],
				[line(start!, control1!), line(end!, control2!)],
				undefined,
				[1, 2, 0, 3]
			)
			return {
				...grip,
				handles: grip.handles.map(handle =>
					handle.place === 1 || handle.place === 2 ? { ...handle, control: true } : handle
				),
			}
		},
	],
	[
		makeNgon,
		([center, radius, sides, turned], _inner, _proportional, free) => {
			const c = center as Vec
			const r = radius as number
			const first = finiteAngle(turned)
			const ring = r + NGON_RING
			const count = Math.max(3, Math.round(sides as number))
			const turning = turnedBy(3, c, first, r)
			// Its angle can be left unsaid, and then there is nothing to refer to.
			const vertexCode = (i: number): PlaceCode =>
				polarCode(
					p => p('arg1'),
					p => {
						const first = turned === undefined ? '0' : p('arg3')
						return i === 0 ? first : turned === undefined ? `(* (/ 360 ${p('arg2')}) ${i})` : `(+ ${first} (* (/ 360 ${p('arg2')}) ${i}))`
					}
				)
			return {
				marks: [
					...pointMarks([0], [c[0], c[1] - r]),
					{ route: [1], at: add(c, toward(first, r)), side: 'right' },
					{ route: [2], at: add(c, toward(first + 360 / count, ring)), side: 'right' },
					{ route: [3], at: add(c, toward(first, r)), side: 'below' },
				],
				handles: [
					vertexHandle(1, 3, free, c, first, r, vertexCode(0)),
					countDial(2, c, ring, count, first),
					turning.handle,
					{ kind: 'translate', name: 'center', place: 0, at: c, to: to => [change(0, to)] },
				],
				guides: [arc(c, ring, first + 3.6, first + 120), turning.guide],
				snaps: (() => {
					const vertices = Array.from({ length: count }, (_, i) =>
						add(c, toward(first + (360 / count) * i, r))
					)
					return {
						points: vertices.map((at, i) => ({ at, name: 'vertex', code: vertexCode(i) })),
						lines: linesThrough(vertices, true),
					}
				})(),
				move: delta => [change(0, add(c, delta))],
			}
		},
	],
	[
		makeArc,
		([center, radius, start, end]) => {
			const c = center as Vec
			const r = radius as number
			const from = start as number
			const until = end as number
			const middle = (from + until) / 2
			return {
				marks: [
					...pointMarks([0], c),
					{ route: [1], at: add(c, toward(middle, r)), side: 'right' },
					{ route: [2], at: add(c, toward(from, r)), side: 'right' },
					{ route: [3], at: add(c, toward(until, r)), side: 'right' },
				],
				handles: [
					{
						kind: 'offset',
						at: add(c, toward(middle, r)),
						angle: middle,
						to: to => [change(1, dist(c, to))],
					},
					{
						kind: 'point',
						name: 'start',
						code: polarCode(p => p('arg1'), p => p('arg2')),
						at: add(c, toward(from, r)),
						to: to => [change(2, angleNear(c, from, to))],
					},
					{
						kind: 'point',
						name: 'end',
						code: polarCode(p => p('arg1'), p => p('arg3')),
						at: add(c, toward(until, r)),
						to: to => [change(3, angleNear(c, until, to))],
					},
					{ kind: 'translate', name: 'center', place: 0, at: c, to: to => [change(0, to)] },
				],
				guides: [],
				move: delta => [change(0, add(c, delta))],
			}
		},
	],
	[
		makeStar,
		([center, outer, inner, tips, turned], _inner, _proportional, free) => {
			const c = center as Vec
			const out = outward(outer)
			const within = outward(inner)
			const count = tipCount(tips)
			const first = finite(turned)
			const ring = Math.max(out, within) + NGON_RING
			const turning = turnedBy(4, c, first, Math.max(out, within))
			const vertices = Array.from({ length: count * 2 }, (_, i) =>
				add(c, toward(first + (180 / count) * i, i % 2 === 0 ? out : within))
			)
			const vertexCode = (i: number): PlaceCode =>
				polarCode(
					p => p(i % 2 === 0 ? 'arg1' : 'arg2'),
					p => {
						const first = turned === undefined ? '0' : p('arg4')
						return i === 0 ? first : turned === undefined ? `(* (/ 180 ${p('arg3')}) ${i})` : `(+ ${first} (* (/ 180 ${p('arg3')}) ${i}))`
					}
				)
			return {
				marks: [
					...pointMarks([0], [c[0], c[1] - out]),
					{ route: [1], at: add(c, toward(first, out)), side: 'right' },
					{ route: [2], at: add(c, toward(first + 180 / count, within)), side: 'right' },
					{ route: [3], at: add(c, toward(first + 360 / count, ring)), side: 'right' },
					{ route: [4], at: add(c, toward(first, out)), side: 'below' },
				],
				handles: [
					vertexHandle(1, 4, free, c, first, out, vertexCode(0)),
					{
						...radiusHandle(2, c, first + 180 / count, within),
						name: 'vertex',
						...(within < HANDLE_CLEAR ? {} : { code: vertexCode(1) }),
					},
					countDial(3, c, ring, count, first),
					turning.handle,
					{ kind: 'translate', name: 'center', place: 0, at: c, to: to => [change(0, to)] },
				],
				guides: [arc(c, ring, first + 3.6, first + 120), turning.guide],
				snaps: {
					points: vertices.map((at, i) => ({ at, name: 'vertex', code: vertexCode(i) })),
					lines: linesThrough(vertices, true),
				},
				move: delta => [change(0, add(c, delta))],
			}
		},
	],
	[
		makeCapsule,
		([start, end, radius]) => {
			const [a, b] = [start as Vec, end as Vec]
			const r = outward(radius)
			const length = dist(a, b)
			// A capsule with no length has no side, and goes the same way around.
			const side: Vec =
				length === 0 ? [0, -1] : [(b[1] - a[1]) / length, (a[0] - b[0]) / length]
			const away = (at: Vec, by: number): Vec => [at[0] + side[0] * by, at[1] + side[1] * by]
			const middle: Vec = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
			const ends = pointsGrip([a, b], [], {
				lines: [
					{ from: away(a, r), to: away(b, r), name: 'edge' },
					{ from: away(a, -r), to: away(b, -r), name: 'edge' },
				],
			})
			const at = away(middle, r)
			return {
				...ends,
				marks: [...ends.marks!, { route: [2], at, side: 'right' }],
				handles: [
					...evenEnds(ends.handles, a, b),
					{
						kind: 'offset',
						at,
						angle: degrees(side),
						to: to =>
							[change(2, Math.abs((to[0] - a[0]) * side[0] + (to[1] - a[1]) * side[1]))],
					},
				],
			}
		},
	],
	[
		makeRoundRect,
		([origin, extent, radius], inner, proportional, free) => {
			const s = origin as Vec
			const [width, height] = extent as Vec
			const box = makers.get(makeRect)!([s, extent], inner, proportional, free)
			const most = Math.min(Math.abs(width), Math.abs(height)) / 2
			const r = Math.min(outward(radius), most)
			const x = Math.sign(width) || 1
			const y = Math.sign(height) || 1
			// On the curve of the first corner, unless that would be on the corner itself.
			const held = Math.min(Math.max(r * ARC_IN, ROUND_CLEAR * Math.SQRT1_2), most)
			const at: Vec = [s[0] + x * held, s[1] + y * held]
			return {
				...box,
				marks: [...box.marks!, { route: [2], at, side: 'below' }],
				// Last, to be what is taken where it comes to a corner.
				handles: [
					...box.handles,
					{
						kind: 'arrow',
						corner: true,
						at,
						angle: degrees([x, y]),
						inward: true,
						to: to => {
							const by = ((to[0] - at[0]) * x + (to[1] - at[1]) * y) / 2
							return [change(2, Math.min(most, Math.max(0, r + by / ARC_IN)))]
						},
					},
				],
			}
		},
	],
	[
		makeSuperellipse,
		([center, radius, shape], inner, proportional, free) => {
			const c = center as Vec
			const [rx, ry] = radius as Vec
			const { handles: all, marks: said, guides: _turning, ...box } = makers.get(makeEllipse)!(
				[c, radius],
				inner,
				proportional,
				free
			)
			// It does not turn, and what would be its angle is its shape.
			const handles = all.filter(({ kind }) => kind !== 'direction')
			const marks = said!.filter(({ route }) => route[0] !== 2)
			const held = Number.isNaN(shape) ? 2 : (shape as number)
			// How far out it is on the way to a corner, which is all that a shape says.
			const out = 2 ** (-1 / 2 ** held)
			const at: Vec = [c[0] + rx * out, c[1] + ry * out]
			return {
				...box,
				guides: [],
				marks: [...marks, { route: [2], at, side: 'right' }],
				handles: [
					{
						kind: 'arrow',
						corner: true,
						fine: true,
						at,
						angle: degrees([rx, ry]),
						to: to => {
							const x = rx === 0 ? 0 : (to[0] - c[0]) / rx
							const y = ry === 0 ? 0 : (to[1] - c[1]) / ry
							const along = Math.min(0.99, Math.max(0.01, (x + y) / 2))
							return [change(2, Math.log2(-Math.LN2 / Math.log(along)))]
						},
					},
					...handles,
				],
			}
		},
	],
	[
		makeFan,
		([center, inner, outer, start, end]) => {
			const c = center as Vec
			const within = outward(inner)
			const out = outward(outer)
			const from = finite(start)
			const until = finite(end)
			const middle = (from + until) / 2
			const fromAt = add(c, toward(from, out))
			const untilAt = add(c, toward(until, out))
			return {
				marks: [
					...pointMarks([0], c),
					{ route: [1], at: add(c, toward(middle, within)), side: 'right' },
					{ route: [2], at: add(c, toward(middle, out)), side: 'right' },
					{ route: [3], at: fromAt, side: 'right' },
					{ route: [4], at: untilAt, side: 'right' },
				],
				handles: [
					offsetHandle(1, c, middle, within),
					offsetHandle(2, c, middle, out),
					{ kind: 'point', name: 'start', code: polarCode(p => p('arg2'), p => p('arg3')), at: fromAt, to: to => [change(3, angleNear(c, from, to))] },
					{ kind: 'point', name: 'end', code: polarCode(p => p('arg2'), p => p('arg4')), at: untilAt, to: to => [change(4, angleNear(c, until, to))] },
					{ kind: 'translate', name: 'center', place: 0, at: c, to: to => [change(0, to)] },
				],
				guides: [],
				snaps: {
					points: [
						{ at: fromAt, name: 'start', code: polarCode(p => p('arg2'), p => p('arg3')) },
						{ at: untilAt, name: 'end', code: polarCode(p => p('arg2'), p => p('arg4')) },
					],
				},
				move: delta => [change(0, add(c, delta))],
			}
		},
	],
	[
		makeSpiral,
		([center, start, end, turns], _inner, _proportional, free) => {
			const c = center as Vec
			const startRadius = outward(start)
			const endRadius = outward(end)
			const angle = finite(turns) * 360
			const endAt = add(c, toward(angle, endRadius))
			return {
				marks: [
					...pointMarks([0], c),
					{ route: [1], at: add(c, [startRadius, 0]), side: 'right' },
					{ route: [2], at: endAt, side: 'right' },
					{ route: [3], at: endAt, side: 'below' },
				],
				handles: [
					radiusHandle(1, c, 0, startRadius),
					{
						kind: 'point',
						fine: true,
						name: 'end',
						parts: [[2], [3]],
						code: polarCode(p => p('arg2'), p => `(* ${p('arg3')} 360)`),
						at: endAt,
						to: to => {
							const only = polarTo(2, 3, free, c, endAt, angle, endRadius, to)
							return (
								only?.map(({ route, value }) =>
									route[0] === 3 ? { route, value: (value as number) / 360 } : { route, value }
								) ?? [change(2, dist(c, to)), change(3, angleNear(c, angle, to) / 360)]
							)
						},
					},
					{ kind: 'translate', name: 'center', place: 0, at: c, to: to => [change(0, to)] },
				],
				guides: [],
				move: delta => [change(0, add(c, delta))],
			}
		},
	],
	[
		makeClothoid,
		args => {
			const s = args[0] as Vec
			const angle = finite(args[1])
			const length = outward(args[2])
			const startCurvature = finite(args[3])
			const endCurvature = finite(args[4])
			const curves = curvesOf(clothoidOf(args))
			const end = curves[0]!.vertices.at(-1)!.point
			const facing = add(s, toward(angle, GIZMO_SIZE))
			// The curvature changes evenly, so it turns by what the middle of it does, all along.
			const endAngle = angle + (((startCurvature + endCurvature) / 2) * length * 180) / Math.PI
			const ahead = toward(endAngle, 1)
			return {
				marks: [
					...pointMarks([0], s),
					{ route: [1], at: facing, side: 'right' },
					{ route: [2], at: end, side: 'right' },
				],
				handles: [
					{
						kind: 'arrow',
						name: 'end',
						at: end,
						angle: endAngle,
						to: to => {
							const by = (to[0] - end[0]) * ahead[0] + (to[1] - end[1]) * ahead[1]
							return [change(2, Math.max(0, length + by))]
						},
					},
					{
						kind: 'direction',
						at: facing,
						pivot: s,
						angle,
						to: (to, _, how) => [change(1, angleHeld(s, angle, to, how))],
					},
					{ kind: 'translate', name: 'start', place: 0, at: s, to: to => [change(0, to)] },
				],
				guides: [line(s, facing)],
				snaps: { points: [{ at: end, name: 'end' }] },
				move: delta => [change(0, add(s, delta))],
			}
		},
	],
	[
		makeTranslation,
		([by]) => {
			const at = by as Vec
			return {
				handles: [{ kind: 'translate', at, to: to => [change(0, to)] }],
				guides: [],
				move: delta => [change(0, add(at, delta))],
			}
		},
	],
	[
		makeTRS,
		([translation, rotation, scale, pivot]) => {
			const moved = translation as Vec
			// What a call leaves unsaid is not among what it is given here.
			const r = (rotation ?? 0) as number
			const [sx, sy] = (scale ?? [1, 1]) as Vec
			const p = (pivot ?? [0, 0]) as Vec
			// Where the pivot goes, which is what all of the rest is around: its origin.
			const t = add(p, moved)
			const ux = toward(r, 1)
			const uy = toward(r + 90, 1)
			// Its axes, as long as it scales them, each with a head at its end, which is what is pulled.
			const tipX: Vec = add(t, toward(r, sx * GIZMO_SIZE))
			const tipY: Vec = add(t, toward(r + 90, sy * GIZMO_SIZE))
			// What is said of it goes in order, so a scale needs a rotation to come after.
			const scaled = (x: number, y: number): readonly Change[] => [change(1, r), change(2, [x, y])]
			const along = (to: Vec, u: Vec): number => {
				const [x, y] = sub(to, t)
				return (x * u[0] + y * u[1]) / GIZMO_SIZE
			}
			// The other axis goes by as much, with Shift, for one scale each way.
			const linked = (was: number, now: number, other: number): number => (was === 0 ? now : (other * now) / was)
			// Turning is a little past the end of the X axis, on an arc around the origin.
			const reach = Math.abs(sx) * GIZMO_SIZE + GIZMO_TURN_GAP
			const turner = add(t, toward(r, reach))
			const turned = (to: Vec, from: Vec, how?: HandleDrag): readonly Change[] =>
				[change(1, angleHeld(t, r, add(t, toward(r + degrees(sub(to, t)) - degrees(sub(from, t)), 1)), how))]
			return {
				handles: [
					{
						kind: 'chevron',
						fine: true,
						at: tipX,
						angle: degrees(sub(tipX, t)),
						to: (to, _, how) => {
							const x = along(to, ux)
							return scaled(x, how?.even ? linked(sx, x, sy) : sy)
						},
					},
					{
						kind: 'chevron',
						fine: true,
						at: tipY,
						angle: degrees(sub(tipY, t)),
						to: (to, _, how) => {
							const y = along(to, uy)
							return scaled(how?.even ? linked(sy, y, sx) : sx, y)
						},
					},
					{
						kind: 'path',
						dashed: true,
						path: arc(t, reach, r - GIZMO_TURN_SWEEP, r + GIZMO_TURN_SWEEP),
						to: turned,
					},
					{
						kind: 'direction',
						rotates: true,
						apart: true,
						at: turner,
						pivot: t,
						angle: r,
						to: (to, _, how) => [change(1, angleHeld(t, r, to, how))],
					},
					{
						kind: 'translate',
						name: 'origin',
						at: t,
						turn: r,
						// With Option it is the pivot that goes, and what it is applied to stays where it is.
						to: (to, _, how) => {
							if (!how?.symmetric) return [change(0, sub(to, p))]
							const det = sx * sy
							if (det === 0) return []
							// Where `to` is before the matrix, which is the pivot that has it stay.
							const [dx, dy] = sub(to, t)
							const back: Vec = [(dx * ux[0] + dy * ux[1]) / sx, (dx * uy[0] + dy * uy[1]) / sy]
							const nextPivot = add(p, back)
							return [change(0, sub(to, nextPivot)), change(1, r), change(2, [sx, sy]), change(3, nextPivot)]
						},
					},
				],
				guides: [line(t, tipX), line(t, tipY)],
				move: delta => [change(0, add(moved, delta))],
			}
		},
	],
	[
		// Each place it takes, and where it takes it to, with which goes to which shown between them.
		// Moved, it is where they go to that moves, and what they are taken from stays.
		makeFromPoints,
		args => {
			const taken = takenOf(args)
			const around = (places: readonly Vec[]) => polyline(...places, ...(places.length > 2 ? [places[0]!] : []))
			// The others of its kind, which it can line up with, where there are any.
			const lined = (of: 0 | 1, i: number) => (taken.length > 1 ? { linesUpWith: taken[(i + 1) % taken.length]!.pair[of] } : {})
			return {
				handles: taken.flatMap(({ arg, pair: [from, to] }, i): Handle[] => [
					{
						kind: 'point',
						crosshair: true,
						name: `from ${'abc'[arg]}`,
						at: from,
						place: `${arg}/0`,
						...lined(0, i),
						to: at => [change(arg, [at, to])],
					},
					// Where it goes is what is taken hold of there, where both are at first.
					{
						kind: 'point',
						name: `to ${'abc'[arg]}`,
						at: to,
						place: `${arg}/1`,
						...lined(1, i),
						to: at => [change(arg, [from, at])],
					},
				]),
				guides: [
					// From each to where it goes, with a head to say which way.
					...taken.flatMap(({ pair: [from, to] }) => [line(from, to), ...headBetween(from, to)]),
					// Two are a line between them, and three go round, as what the matrix takes to what.
					...(taken.length > 1 ? [around(taken.map(({ pair }) => pair[0])), around(taken.map(({ pair }) => pair[1]))] : []),
				],
				move: delta => taken.map(({ arg, pair: [from, to] }) => change(arg, [from, add(to, delta)])),
			}
		},
	],
	[
		makeRotation,
		([angle]) => {
			const turned = angle as number
			const at = toward(turned, GIZMO_SIZE)
			return {
				handles: [
					{
						kind: 'direction',
						rotates: true,
						at,
						pivot: [0, 0],
						angle: turned,
						to: (to, _, how) => [change(0, angleHeld([0, 0], turned, to, how))],
					},
				],
				guides: [line([0, 0], at), arc([0, 0], GIZMO_SIZE, 0, turned)],
			}
		},
	],
	[
		makeScaling,
		([by]) => {
			const [sx, sy] = by as Vec
			const axisX: Vec = [sx * GIZMO_SIZE, 0]
			const axisY: Vec = [0, sy * GIZMO_SIZE]
			return {
				handles: [
					{
						kind: 'arrow',
						fine: true,
						at: axisX,
						angle: 0,
						to: to => [change(0, [to[0] / GIZMO_SIZE, UNSET])],
					},
					{
						kind: 'arrow',
						fine: true,
						at: axisY,
						angle: 90,
						to: to => [change(0, [UNSET, to[1] / GIZMO_SIZE])],
					},
					{
						kind: 'point',
						fine: true,
						at: [axisX[0], axisY[1]],
						to: to => [change(0, [to[0] / GIZMO_SIZE, to[1] / GIZMO_SIZE])],
					},
				],
				guides: [line([0, 0], axisX), line([0, 0], axisY)],
			}
		},
	],
	[
		makeTransformed,
		([, matrix], inner, _proportional, free) => {
			const shape = inner(0)
			// Not written yet, it does nothing, and there is nothing of it to take hold of.
			if (matrix === undefined) return shape ?? { handles: [], guides: [] }
			const m = matrix as Mat
			const own = inner(1) ?? matrixGrip(m, 1)
			const [a, b, c, d] = m
			const det = a * d - b * c
			// What is moved is the matrix if that can say so. If not, as where it is pinned, the shape
			// inside, by as much as that comes to where the matrix has it.
			const inside = (delta: Vec): readonly Change[] =>
				det === 0 || shape?.move === undefined
					? []
					: shape.move([
							(d * delta[0] - c * delta[1]) / det,
							(a * delta[1] - b * delta[0]) / det,
						])
			// The places on the shape inside, where the matrix has them, to line something up with: its
			// corners and its middle, as a rect has. Only where they are, as there is no writing the
			// matrix applied to a place, for something to refer to.
			const through = (at: Vec): Vec => [a * at[0] + c * at[1] + m[4], b * at[0] + d * at[1] + m[5]]
			const places = [
				...(shape?.handles ?? []).flatMap(({ at, name, place, kind }) =>
					at === undefined || kind === 'button' || (name === undefined && place === undefined) ? [] : [{ at: through(at), name: name ?? '' }]
				),
				...(shape?.snaps?.points ?? []).map(({ at, name }) => ({ at: through(at), name })),
			]
			const lines = (shape?.snaps?.lines ?? []).map(({ from, to, name, endless }) => ({
				from: through(from),
				to: through(to),
				name,
				...(endless === undefined ? {} : { endless }),
			}))
			return {
				handles: own.handles,
				guides: own.guides,
				...(places.length + lines.length === 0 ? {} : { snaps: { points: places, lines } }),
				// Where the matrix is, for a place of it to be referred to, where it has any that are.
				...(own.within !== undefined && own.handles.some(({ place }) => isArgumentPlace(place)) ? { within: own.within } : {}),
				move: own.move === undefined || !free(1) ? inside : own.move,
			}
		},
	],
])

/**
 * The grip of a call of `fn`, if it has one. `inner` gives the grip of an argument
 * that is itself a call, and null if it is not.
 */
const middleOf = (path: Path): Vec => {
	const [[left, top], [right, bottom]] = bounds(path)
	return [(left + right) / 2, (top + bottom) / 2]
}

/** What moves what a call is of, by moving each of them. They are in terms of the call already. */
const movingAll = (grips: readonly (Grip | null)[]) => (delta: Vec): readonly Change[] =>
	grips.flatMap(grip => grip?.move?.(delta) ?? [])

/**
 * A number that goes out from a path, `per` as far as it says, by a handle along the normal
 * at where the path is nearest to its right side. Which way that is, for a path that has a
 * way, is by where `moved` has it go.
 */
const outFromPath =
	(per: number, moved: (path: Path) => Path | null): Maker =>
	([path, distance], inner) => {
		const source = pathOf(path)
		const [[, top], [right, bottom]] = bounds(source)
		const shape = inner(0)
		const found = nearest(source, [right, (top + bottom) / 2])
		if (found === null) return { handles: [], guides: [], sources: [source] }
		const from = found.point as unknown as Vec
		const [nx, ny] = normal(source, found.location) as unknown as Vec
		// How near that way is to where it goes, or, if it goes both ways, how far to the right.
		const out1 = moved(source)
		const nearness = (way: number): number =>
			out1 === null
				? way * (nx || ny)
				: -(nearest(out1, [from[0] + nx * way, from[1] + ny * way])?.distance ?? 0)
		const way = nearness(1) >= nearness(-1) ? 1 : -1
		const along: Vec = [nx * way, ny * way]
		const out = (distance as number) * per
		const at: Vec = [from[0] + along[0] * out, from[1] + along[1] * out]
		return {
			guides: [line(from, at)],
			sources: [source],
			handles: [
				{
					kind: 'offset',
					name: 'distance',
					// It is pulled out from one place, and is no outline of what it is on.
					along: true,
					angle: degrees(along),
					at,
					to: to => [
						change(1, ((to[0] - from[0]) * along[0] + (to[1] - from[1]) * along[1]) / per),
					],
				},
			],
			...(shape?.move === undefined ? {} : { move: movingAll([shape]) }),
		}
	}

makers.set(makeOffset, outFromPath(1, path => offset(path, 1)))
// A stroke goes as far to each side, half of its width.
makers.set(makeOffsetStroke, outFromPath(1 / 2, () => null))

makers.set(makeBlend, ([a, b, ratio], inner) => {
	const from = middleOf(pathOf(a))
	const to = middleOf(pathOf(b))
	const t = ratio as number
	const along = sub(to, from)
	const length = along[0] * along[0] + along[1] * along[1]
	const shapes = [inner(0), inner(1)]
	return {
		guides: [line(from, to)],
		sources: [pathOf(a), pathOf(b)],
		handles: [
			{
				kind: 'offset',
				name: 'ratio',
				angle: degrees(along),
				at: [from[0] + along[0] * t, from[1] + along[1] * t],
				// It goes from 0 to 1, which what is fine enough for a place is not fine enough for.
				fine: true,
				along: true,
				to: at => {
					if (length === 0) return []
					const [x, y] = sub(at, from)
					return [change(2, Math.max(0, Math.min(1, (x * along[0] + y * along[1]) / length)))]
				},
			},
		],
		...(shapes.some(shape => shape?.move !== undefined)
			? { move: movingAll(shapes) }
			: {}),
	}
})

// A QR code is taken hold of as the square it fills.
makers.set(makeQr, makers.get(makeSquare)!)
// A grid is taken hold of as the rectangle it divides.
makers.set(makeGrid, makers.get(makeRect)!)
/** Text as a canvas types into it: what it says is its second argument, and its outlines are what it comes to be. */
const typedGrip = (setting: Setting, origin: Vec, glyphs: Glyphs | null): TextGrip => ({
	value: setting.text,
	origin,
	size: setting.size,
	glyphs,
	kerning: setting.kerning,
	font: setting.font,
	letterSpacing: setting.letterSpacing,
	set: next => [change(1, next)],
	expand: () => [{ route: [], value: new PathValue(outlinesOf(glyphs, origin)) }],
})

// A box of text is taken by its outline, which is shown, as the text is all that is drawn of it.
makers.set(makeTextBox, ([outline, ...rest], inner) => {
	const setting = settingOf(rest, BOX_UNSAID)
	const set = boxLinesOf(pathOf(outline), setting)
	return {
		...(inner(0) ?? NO_GRIP),
		sources: [pathOf(outline)],
		text: typedGrip(setting, [0, set?.top ?? 0], set?.glyphs ?? null),
	}
})

// Text is taken by where it starts, on its baseline. Its size is pulled up from there, as far as
// its capitals reach, and what is between its characters from the end of the line.
makers.set(makeText, ([origin, ...rest]) => {
	const at = origin as Vec
	const setting = settingOf(rest, TEXT_UNSAID)
	// Its style with one part of it said differently, the rest of what is said being as it is.
	const styled = (part: Readonly<Record<string, unknown>>): Change => change(2, { ...styleGiven(rest[1]), ...part })
	const { size: fontSize, letterSpacing } = setting
	const move = (delta: Vec): Change[] => [change(0, add(at, delta))]
	const taken: Handle = { kind: 'translate', name: 'origin', place: 0, at, to: to => [change(0, to)] }
	const set = lineOf(setting)
	const font = set?.glyphs[0]?.font
	const typed = typedGrip(setting, at, set)
	if (!set || !font || fontSize <= 0) {
		return { marks: pointMarks([0], at), handles: [taken], guides: [], move, text: typed }
	}

	const scale = fontSize / font.unitsPerEm
	// The first line is what it is taken by: where it starts and ends, on its baseline, which is
	// not where the text is set from unless it is set from the left of its baseline.
	const first = set.lines[0]!
	// Spaces that end a line hang past where a line set from anywhere but its left ends.
	const hangs = setting.align === 'left' ? 0 : /\s*$/.exec(setting.text.slice(first.from, first.to))![0].length
	const lineEnd = hangs === 0 ? first.x + first.width : caretAt(set, first.to - hangs)[0]
	const start: Vec = [at[0] + first.x, at[1] + first.y]
	const end: Vec = [at[0] + lineEnd, start[1]]
	const level = (name: string, up: number) => ({
		from: [start[0], start[1] - up] as Vec,
		to: [end[0], start[1] - up] as Vec,
		name,
	})
	const capHeight = font.capHeight * scale
	const top: Vec = [start[0], start[1] - capHeight]
	// How far the top of the capitals is above where the text is set from, for each unit of its
	// size, as the baseline moves with the size when it is set from anything else. If they stay
	// where they are whatever the size, the size is pulled by the baseline.
	const capRise = (at[1] - top[1]) / fontSize
	const pulled = Math.abs(capRise) > 1e-6 ? { at: top, rise: capRise } : { at: start, rise: (at[1] - start[1]) / fontSize }
	// How much of what is added between characters the end of the line moves by.
	const share = setting.align === 'center' ? 0.5 : setting.align === 'right' ? 0 : 1
	const spaced = share === 0 ? start : end
	// As many as there are places for it to go: after each character, which a ligature is one of.
	const gaps = new Set(set.glyphs.map(({ index }) => index)).size

	return {
		marks: [
			...pointMarks([0], at, 'below'),
		],
		handles: [
			taken,
			{
				kind: 'arrow',
				name: 'size',
				at: pulled.at,
				angle: pulled.rise > 0 ? -90 : 90,
				// The capitals reach to where it is pulled, whatever size that makes of it.
				to: to => (Math.abs(pulled.rise) > 1e-6 ? [styled({ size: Math.max(0, (at[1] - to[1]) / pulled.rise) })] : []),
			},
			{
				kind: 'arrow',
				name: 'letter spacing',
				at: spaced,
				angle: share === 0 ? 180 : 0,
				fine: true,
				// A line that ends where it is set from goes on to the left for what is added.
				to: to => (gaps === 0 ? [] : [styled({ letterSpacing: letterSpacing + (share === 0 ? spaced[0] - to[0] : (to[0] - spaced[0]) / share) / gaps })]),
			},
		],
		// The baseline, and how far the line goes along it.
		guides: [line(start, end)],
		move,
		text: typed,
		snaps: {
			points: [
				{ at, name: 'origin' },
				...(start[0] === at[0] && start[1] === at[1] ? [] : [{ at: start, name: 'start' }]),
				...(end[0] === at[0] && end[1] === at[1] ? [] : [{ at: end, name: 'end' }]),
			],
			lines: [
				{ ...level('baseline', 0), endless: true },
				level('x-height', font.xHeight * scale),
				level('cap height', capHeight),
				level('ascender', font.ascender * scale),
				level('descender', -font.descender * scale),
			],
		},
	}
})

// What is around a path shows that path, however else it is taken hold of.
const transformed = makers.get(makeTransformed)!
makers.set(makeTransformed, (args, inner, proportional, free) => ({
	...transformed(args, inner, proportional, free),
	sources: [pathOf(args[0])],
}))

makers.set(makeBounds, ([bounded], inner) => {
	const shape = inner(0)
	return {
		guides: [],
		handles: [],
		sources: pathsWithin(bounded),
		...(shape?.move === undefined ? {} : { move: movingAll([shape]) }),
	}
})

/** A number pulled from a corner of what a path is in, inward along its top. */
const fromCorner: Maker = ([path, amount], inner) => {
	const [[, top], [right]] = bounds(pathOf(path))
	const d = amount as number
	const shape = inner(0)
	return {
		guides: [line([right, top], [right - d, top])],
		sources: [pathOf(path)],
		handles: [
			{
				kind: 'offset',
				name: 'amount',
				angle: 0,
				along: true,
				at: [right - d, top],
				to: to => [change(1, Math.max(0, right - to[0]))],
			},
		],
		...(shape?.move === undefined ? {} : { move: movingAll([shape]) }),
	}
}
makers.set(makeRoundCorners, fromCorner)
// Where it starts and ends, each taken along the path it is of, which is shown as it was.
makers.set(makeTrim, ([path, start, end], inner) => {
	const whole = pathOf(path)
	const shape = inner(0)
	// Round and round a path that closes, and only as far as either end of one that does not.
	const closes = whole.curves.length > 0 && whole.curves.every(curve => curve.closed)
	const along = (arg: 1 | 2, name: string, unit: number): Handle => {
		const [tx, ty] = tangentOnPath(whole, unit) as Vec
		return {
			// Along the path where it is, with a head each way it can still go.
			kind: 'slide',
			name,
			fine: true,
			at: pointOnPath(whole, unit) as Vec,
			angle: tx === 0 && ty === 0 ? 0 : (Math.atan2(ty, tx) * 180) / Math.PI,
			heads: closes ? 'both' : unit <= 0 ? 'forward' : unit >= 1 ? 'back' : 'both',
			to: to => [change(arg, unitOf(whole, to))],
		}
	}
	return {
		guides: [],
		sources: [whole],
		handles: [along(1, 'start', clampedUnit(start ?? 0)), along(2, 'end', clampedUnit(end ?? 1))],
		...(shape?.move === undefined ? {} : { move: movingAll([shape]) }),
	}
})
makers.set(makeChamfer, fromCorner)
makers.set(makeCornerCubic, fromCorner)
makers.set(makeCornerShape, fromCorner)

/** A path as it was, and where it is taken from: a line across it, or the center of a change. */
const showingPath =
	(
		handles: (args: readonly unknown[]) => Pick<Grip, 'handles' | 'guides'> = () => ({ handles: [], guides: [] }),
		/** The arguments that are places, which it would otherwise change by being moved from. */
		places: readonly number[] = []
	): Maker =>
	(args, inner) => {
		const shape = inner(0)
		return {
			...handles(args),
			sources: [pathOf(args[0])],
			...(shape?.move === undefined
				? {}
				: {
						move: (delta: Vec) => [
							...shape.move!(delta),
							...places.map(arg => change(arg, add((args[arg] ?? [0, 0]) as Vec, delta))),
						],
					}),
		}
	}

/** The place that the argument `arg` is, which is a place on what is drawn, to be snapped to and selected. */
/** The handle of an argument that is a place, which looks like the place it is: a crosshair. */
const pointHandle = (arg: number, at: Vec): Handle => ({
	kind: 'point',
	at,
	place: arg,
	crosshair: true,
	to: to => [change(arg, to)],
})

/** How far a line is drawn each way, as it goes on past anywhere to look. */
const LINE_REACH = 20000
/** How long the head is that says which way `lerp` goes, at most. */
const LERP_HEAD = 12
/**
 * A head halfway from `a` to `b`, clear of the handles at either end, for which way it goes to be
 * seen, as small as it has to be to fit. Nothing, where they are one place.
 */
function headBetween(a: Vec, b: Vec): Path[] {
	const along = sub(b, a)
	const length = Math.hypot(along[0], along[1])
	if (length === 0) return []
	const angle = degrees(along)
	const head = Math.min(LERP_HEAD, length / 4)
	const middle: Vec = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
	const tip = add(middle, toward(angle, head / 2))
	const back = (turn: number): Vec => add(tip, toward(angle + 180 + turn, head))
	return [polyline(back(-30), tip, back(30))]
}
/** A line, as far as it can be seen, and which side of it a mirror keeps. */
export const lineGuide = (through: Vec, direction: Vec): Path => {
	const [x, y] = direction
	const by = LINE_REACH / (Math.hypot(x, y) || 1)
	return line([through[0] - x * by, through[1] - y * by], [through[0] + x * by, through[1] + y * by])
}
// It stays between its two, and is taken along the way from one to the other.
makers.set(makeMidpoint, ([from, to]) => {
	const [a, b] = [from as Vec, to as Vec]
	return {
		guides: [line(a, b)],
		handles: [],
		move: delta => [change(0, add(a, delta)), change(1, add(b, delta))],
	}
})
makers.set(makeLerp, ([from, to, ratio]) => {
	const [a, b, t] = [from as Vec, to as Vec, ratio as number]
	const along = sub(b, a)
	const length = along[0] * along[0] + along[1] * along[1]
	const angle = (Math.atan2(along[1], along[0]) * 180) / Math.PI
	const at: Vec = [a[0] + along[0] * t, a[1] + along[1] * t]
	return {
		guides: [
			// As far as it is, if that is past either of them.
			line(t < 0 ? at : a, t > 1 ? at : b),
			...headBetween(a, b),
		],
		handles: [
			{
				// It goes from 0 to 1 between them, which what is fine enough for a place is not fine
				// enough for, and on past either, along the line through them, which it points along.
				kind: 'arrow',
				name: 'ratio',
				at,
				angle,
				fine: true,
				to: to => {
					if (length === 0) return []
					const [x, y] = sub(to, a)
					return [change(2, (x * along[0] + y * along[1]) / length)]
				},
			},
			{ ...pointHandle(0, a), name: 'a', linesUpWith: b },
			{ ...pointHandle(1, b), name: 'b', linesUpWith: a },
		],
		move: delta => [change(0, add(a, delta)), change(1, add(b, delta))],
	}
})
// Where it has got to is what says how far, and it goes along with where it is from.
// Either end takes the other along, as far apart as they are, and with OPT, the far one says how far.
// Where it is from being pinned, it stays, and how far is all that there is to say.
makers.set(makePointOffset, ([from, by], _inner, _proportional, free) => {
	const [at, moved] = [from as Vec, by as Vec]
	const tip = add(at, moved)
	const stays = !free(0) && free(1)
	return {
		guides: [line(at, tip)],
		handles: [
			{ ...pointHandle(0, at), linesUpWith: tip },
			{
				kind: 'translate',
				name: 'offset',
				place: 'self',
				at: tip,
				linesUpWith: at,
				to: (to, _, how) => (how?.symmetric || stays ? [change(1, sub(to, at))] : [change(0, sub(to, moved))]),
			},
		],
		move: delta => (stays ? [change(1, add(moved, delta))] : [change(0, add(at, delta))]),
	}
})
makers.set(makeLineFromPoints, ([from, to]) => {
	const [start, end] = [from as Vec, to as Vec]
	return {
		guides: [lineGuide(start, sub(end, start))],
		handles: [
			{ ...pointHandle(0, start), linesUpWith: end },
			{ ...pointHandle(1, end), linesUpWith: start },
		],
		// All of it, for anything to go along it, and for where it crosses another line to be a place.
		snaps: { lines: [{ from: start, to: end, name: 'line', endless: true }] },
		move: delta => [change(0, add(start, delta)), change(1, add(end, delta))],
	}
})
// It has only the place it goes through, with its way given, so that is all there is to take hold of.
for (const [make, angle] of [[makeLineHorizontal, 0], [makeLineVertical, 90]] as const) {
	makers.set(make, ([through]) => {
		const p = through as Vec
		const direction = toward(angle, GIZMO_SIZE)
		return {
			guides: [lineGuide(p, direction)],
			snaps: { lines: [{ from: p, to: add(p, direction), name: 'line', endless: true }] },
			// The place it goes through looks like a point, as it is all there is of where it is.
			handles: [pointHandle(0, p)],
			move: delta => [change(0, add(p, delta))],
		}
	})
}
/** How far either way the arc goes that the angle of a line is turned along, in degrees. */
const LINE_AT_SWEEP = 45
makers.set(makeLineAt, ([through, angle]) => {
	const p = through as Vec
	const turned = (angle ?? 0) as number
	const direction = toward(turned, GIZMO_SIZE)
	return {
		// Around where it goes through, by where its angle is taken hold of, the way that turns it, as a dial goes round.
		guides: [lineGuide(p, direction), arc(p, GIZMO_SIZE, turned - LINE_AT_SWEEP, turned + LINE_AT_SWEEP)],
		snaps: { lines: [{ from: p, to: add(p, direction), name: 'line', endless: true }] },
		handles: [
			pointHandle(0, p),
			{
				// It turns the line, as anything else that turns does, and does not pull along it.
				kind: 'direction',
				rotates: true,
				at: add(p, direction),
				pivot: p,
				angle: turned,
				to: (to, _, how) => [change(1, angleHeld(p, turned, to, how))],
			},
		],
		move: delta => [change(0, add(p, delta))],
	}
})
// It goes with the path it is along, which has the handles: all it has of its own is where it goes.
makers.set(makeLineAlong, ([path, at]) => {
	const { origin, angle } = pathRay(pathOf(path), { offset: (at ?? 0) as number })
	const p = origin as Vec
	const reach = toward(angle, GIZMO_SIZE)
	return {
		guides: [lineGuide(p, reach)],
		snaps: { lines: [{ from: p, to: add(p, reach), name: 'line', endless: true }] },
		handles: [],
	}
})
/** A ray, from where it starts to as far as it can be seen. */
export const rayGuide = (ray: Ray): Path => line(ray.origin as Vec, Ray.at(ray, LINE_REACH) as Vec)
makers.set(makeRayFromPoints, ([from, to]) => {
	const [origin, through] = [from as Vec, to as Vec]
	return {
		guides: [rayGuide(Ray.fromPoints(origin, through) ?? Ray.of(origin, 0))],
		handles: [
			{ ...pointHandle(0, origin), linesUpWith: through },
			{ ...pointHandle(1, through), linesUpWith: origin },
		],
		move: delta => [change(0, add(origin, delta)), change(1, add(through, delta))],
	}
})
makers.set(makeRayAt, ([from, angle]) => {
	const origin = from as Vec
	const turned = (angle ?? 0) as number
	const ray = Ray.of(origin, turned)
	return {
		guides: [rayGuide(ray)],
		handles: [
			// Its origin takes the whole ray along, as a center does, with the angle staying.
			{ kind: 'translate', name: 'origin', place: 0, at: origin, to: to => [change(0, to)] },
			{
				// It turns the ray, as anything else that turns does, and does not pull along it.
				kind: 'direction',
				rotates: true,
				swings: true,
				at: Ray.at(ray, GIZMO_SIZE) as Vec,
				pivot: origin,
				angle: turned,
				to: (to, _, how) => [change(1, angleHeld(origin, turned, to, how))],
			},
		],
		move: delta => [change(0, add(origin, delta))],
	}
})
/** A line that is only written out, as what it comes to has no handles of its own. */
const gripOfLine = ([through, direction]: StraightLine, arg: number): Grip => {
	const end = add(through, direction)
	return {
		guides: [lineGuide(through, direction)],
		handles: [
			{ kind: 'point', at: through, to: to => [change(arg, [to, direction])] },
			{ kind: 'point', at: end, to: to => [change(arg, [through, sub(to, through)])] },
		],
		move: delta => [change(arg, [add(through, delta), direction])],
	}
}
/**
 * What is across a line has none of its own: only those of how that line comes about.
 * It moves with its line, as what it comes to would otherwise change rather than move.
 */
const acrossLine = (keepsASide: boolean): Maker => (args, inner, proportional, free) => {
	const own = inner(1) ?? gripOfLine(args[1] as StraightLine, 1)
	const shape = inner(0)
	const handles = handlesUnder(1, own)
	return {
		...showingPath(() => ({
			guides: own.guides,
			handles: keepsASide ? handles : handles.filter(({ kind }) => kind !== 'button'),
		}))(args, inner, proportional, free),
		...(shape?.move === undefined ? {} : { move: movingAll([shape, own]) }),
	}
}
makers.set(makeMirror, acrossLine(true))
makers.set(makeReflect, acrossLine(false))
// The point is taken hold of where it is or where its image is, which takes it along across the line.
makers.set(makeReflectPoint, (args, inner) => {
	const [at, across] = [args[0] as Vec, args[1] as StraightLine]
	const own = inner(1) ?? gripOfLine(across, 1)
	const image = reflectedAcross(at, across)
	return {
		guides: own.guides,
		handles: [
			// What goes in is marked as where it is taken from, apart from what comes of it.
			{ ...pointHandle(0, at), linesUpWith: image },
			// The image is what the row comes to, for anything else to refer to.
			{ kind: 'translate', name: 'image', place: 'self', at: image, linesUpWith: at, to: to => [change(0, reflectedAcross(to, across))] },
			...handlesUnder(1, own).filter(({ kind }) => kind !== 'button'),
		],
		move: delta => [change(0, add(at, delta)), ...(own.move?.(delta) ?? [])],
	}
})

/** How many mirrors there are, by how far the second of them is from the first, on a ring. */
const mirrorDial = (arg: number, c: Vec, ring: number, count: number, first: number): Handle => ({
	kind: 'dia',
	at: add(c, toward(first + 180 / count, ring)),
	to: to => {
		const apart = Math.min(180, Math.max(3, Math.abs(shortest(degrees(sub(to, c)) - first))))
		return [change(arg, Math.round(180 / apart))]
	},
})
makers.set(makeKaleidoscope, (args, inner, proportional, free) => {
	const [, center, count, angle] = args
	const c = center as Vec
	const mirrors = mirrorsOf(count)
	const first = finite(angle)
	const whole = BOX_ANSWERS.get(makeKaleidoscope)?.(args, inner)?.turned
	// The mirrors alone change what is seen, which turning all of it along with them does not.
	const turning: Handle[] =
		whole === undefined
			? []
			: [
					{
						kind: 'direction',
						rotates: true,
						at: add(c, toward(first, GIZMO_SIZE)),
						pivot: c,
						angle: first,
						to: (to, _, how) => whole(angleHeld(c, first, to, how) - first, c),
					},
				]
	return showingPath(
		() => ({
			// Only as far as the wedge goes, being what it is that is reflected.
			guides: [
				line(c, add(c, toward(first, LINE_REACH))),
				line(c, add(c, toward(first + 180 / mirrors, LINE_REACH))),
			],
			handles: [
				pointHandle(1, c),
				{
					kind: 'direction',
					at: add(c, toward(first, GIZMO_SIZE)),
					pivot: c,
					angle: first,
					to: (to, _, how) => [change(3, angleHeld(c, first, to, how))],
				},
				mirrorDial(2, c, GIZMO_SIZE, mirrors, first),
				...turning,
			],
		}),
		[1]
	)(args, inner, proportional, free)
})
// A tile is a shape, and what it covers an area, each taken hold of as it is by itself.
makers.set(makeKaleidoscopeTile, (args, inner, proportional, free) => {
	const [shape, cell, area] = [inner(0), inner(1), inner(2)]
	const all = [shape, cell, area]
	return {
		...showingPath(() => ({
			guides: [
				pathOf(args[1]),
				outlineOf(args[2] as RectValue),
				...(cell?.guides ?? []),
				...(area?.guides ?? []),
			],
			handles: [...(cell?.handles ?? []), ...(area?.handles ?? [])],
		}))(args, inner, proportional, free),
		// All together or not at all, as moving only some of them changes what is seen.
		move: all.every(grip => grip?.move !== undefined) ? movingAll(all) : undefined,
	}
})

// The cell is a rectangle like any other, and a whole picture moves with its grid, cell for cell.
makers.set(makePixelate, (args, inner, proportional, free) => {
	const [shape, cell] = [inner(0), inner(1)]
	const all = [shape, cell]
	return {
		...showingPath(() => ({
			guides: [outlineOf(args[1] as RectValue), ...(cell?.guides ?? [])],
			handles: cell?.handles ?? [],
		}))(args, inner, proportional, free),
		move: all.every(grip => grip?.move !== undefined) ? movingAll(all) : undefined,
	}
})

makers.set(makeShadow, showingPath(([path, by]) => {
	const center = middleOf(pathOf(path))
	const tip = add(center, by as Vec)
	return {
		guides: [line(center, tip)],
		handles: [{ kind: 'point', at: tip, to: to => [change(1, sub(to, center))] }],
	}
}))
makers.set(makeShadowFrom, showingPath(([path, light, scale]) => {
	const from = light as Vec
	const way = sub(middleOf(pathOf(path)), from)
	const reach = add(from, [way[0] * (scale as number), way[1] * (scale as number)])
	const across = way[0] * way[0] + way[1] * way[1]
	return {
		guides: [line(from, reach)],
		handles: [
			pointHandle(1, from),
			{
				kind: 'arrow',
				at: reach,
				angle: degrees(way),
				to: to => {
					const [x, y] = sub(to, from)
					return across === 0 ? [] : [change(2, (x * way[0] + y * way[1]) / across)]
				},
			},
		],
	}
}, [1]))
makers.set(makeRay, showingPath(([, from, through]) => ({
	guides: [lineGuide(from as Vec, sub(through as Vec, from as Vec))],
	handles: [pointHandle(1, from as Vec), pointHandle(2, through as Vec)],
}), [1, 2]))

const aroundCenter = showingPath(([, center, radius]) => ({
	guides: [circle(center as Vec, radius as number)],
	handles: [
		pointHandle(1, center as Vec),
		radiusHandle(2, center as Vec, 0, radius as number),
	],
}), [1])
makers.set(makeTwirl, aroundCenter)
makers.set(makeBulge, aroundCenter)

for (const fn of [makeZigzag, makeDash, makeSubdivide, makeFlatten, makeSimplify, makeReverse, makeClose, makeSmooth, makeBalloon, makeToCubicBezier, makeArcify, makeCleanup, makeNormalizeWinding, makeFitInto, makeCentroid]) {
	makers.set(fn, showingPath())
}
// A wave is measured from a place, which the path would otherwise go through the wave from.
makers.set(
	makeWave,
	showingPath(([, amplitude, wavelength, phase, angle, origin]) => {
		const [a, length, shift, turned, o] = [
			amplitude as number,
			wavelength as number,
			(phase ?? 0) as number,
			(angle ?? 0) as number,
			(origin ?? [0, 0]) as Vec,
		]
		// Along the way it goes, and across it, which it is pushed by.
		const along = toward(turned, 1)
		const across: Vec = [-along[1], along[0]]
		const at = (x: number, y: number): Vec => [o[0] + along[0] * x + across[0] * y, o[1] + along[1] * x + across[1] * y]
		const local = (to: Vec): Vec => {
			const [dx, dy] = sub(to, o)
			return [dx * along[0] + dy * along[1], dx * across[0] + dy * across[1]]
		}
		// The first crest from where it is measured: where it is pushed furthest, a quarter of the way.
		const crestAlong = (0.25 - shift / 360) * length
		const crest = at(crestAlong, a)
		const reach = at(length, 0)
		return {
			guides: [lineGuide(o, along), line(at(crestAlong, 0), crest)],
			handles: [
				{ ...pointHandle(5, o) },
				// How far it is pushed, across, and where the crest is, along: the phase.
				{
					kind: 'point',
					name: 'crest',
					at: crest,
					to: to => {
						const [x, y] = local(to)
						const turnedBy = Math.round(((((0.25 - x / length) * 360 + 180) % 360) + 360) % 360 * 1000) / 1000 - 180
						// Only as far along as it was taken, so that a crest pulled straight out says nothing of its phase.
						return Math.abs(turnedBy - shift) < 1e-6 ? [change(1, y)] : [change(1, y), change(3, turnedBy)]
					},
				},
				// How long a wave is, and the way it goes, from where it is measured.
				{
					kind: 'direction',
					name: 'wavelength',
					rotates: true,
					at: reach,
					pivot: o,
					angle: turned,
					to: (to, _, how) => [change(2, Math.max(dist(o, to), 1e-3)), change(4, angleHeld(o, turned, to, how))],
				},
			],
		}
	}, [5])
)

/**
 * A matrix taken hold of where it takes `from`, rather than where it takes the origin, which may
 * be nowhere near what it is applied to. It is the same matrix, however it is held.
 */
function matrixGripAt(m: Mat, from: Vec, arg: number): Grip {
	const [a, b, c, d, tx, ty] = m
	const there: Mat = [a, b, c, d, a * from[0] + c * from[1] + tx, b * from[0] + d * from[1] + ty]
	const back = Mat2d.fromTranslation([-from[0], -from[1]])
	const grip = matrixGrip(there, arg)
	return {
		...grip,
		handles: grip.handles.map(handle => ({
			...handle,
			to: (to: Vec, start: Vec, how?: HandleDrag) =>
				handle
					.to(to, start, how)
					.map(({ route, value }) => ({ route, value: Mat2d.mul(value as Mat, back) })),
		})),
	}
}

/** A grip the same, shown `by` this much away from where what it says is. */
function gripMovedBy(grip: Grip, by: Vec): Grip {
	const moved = Mat2d.fromTranslation(by)
	const here = (at: Vec): Vec => add(at, by)
	const there = (at: Vec): Vec => sub(at, by)
	return {
		...grip,
		guides: grip.guides.map(guide => transform(guide, moved)),
		handles: grip.handles.map(handle => handle.stays ? handle : ({
			...handle,
			...(handle.at === undefined ? {} : { at: here(handle.at) }),
			...(handle.path === undefined ? {} : { path: transform(handle.path, moved) }),
			...(handle.pivot === undefined ? {} : { pivot: here(handle.pivot) }),
			...(handle.middle === undefined ? {} : { middle: here(handle.middle) }),
			to: (to: Vec, from: Vec, how?: HandleDrag) => handle.to(there(to), there(from), how),
		})),
	}
}

// What is copied shows what it is a copy of, which is what moves. Its matrix is held at the next
// copy, as what it says is where that one goes.
makers.set(makeReplicate, ([path, by], inner) => {
	const m = by as Mat
	const middle = middleOf(pathOf(path))
	const written = inner(1)
	// What it goes around, if it says: what it is written as is held from there.
	const pivot = written?.handles.find(({ stays }) => stays)?.at
	const [x, y] = sub(middle, pivot ?? [0, 0])
	const own =
		written === null
			? matrixGripAt(m, middle, 1)
			: gripMovedBy(written, [m[0] * x + m[2] * y, m[1] * x + m[3] * y])
	const next: Vec = [
		m[0] * middle[0] + m[2] * middle[1] + m[4],
		m[1] * middle[0] + m[3] * middle[1] + m[5],
	]
	const move = inner(0)?.move
	return {
		handles: own.handles,
		// From what everything goes around, to the path and to its next copy.
		guides: pivot === undefined ? own.guides : [...own.guides, line(pivot, middle), line(pivot, next)],
		sources: [pathOf(path)],
		...(move === undefined ? {} : { move }),
	}
})

// What is combined shows all that goes into it, and moves as one.
const isAPath = (arg: unknown): boolean => arg instanceof PathValue || arg instanceof StyledValue
for (const fn of [makeCompound, makeFuse, makeUnite, makeSubtract, makeIntersect, makeExclude, makeBlendSteps, makeConvexHull, makeRepeatAlong]) {
	makers.set(fn, (args, inner) => {
		const paths = args.filter(isAPath)
		// Each by where it is among all that is given, as a place among them is no path.
		const shapes = args.flatMap((arg, i) => (isAPath(arg) ? [inner(i)] : []))
		return {
			guides: [],
			handles: [],
			sources: (paths as PathValue[]).map(pathOf),
			...(shapes.some(shape => shape?.move !== undefined) ? { move: movingAll(shapes) } : {}),
		}
	})
}

// Crossings show the paths they are of.
makers.set(makeIntersections, ([given]) => ({ guides: [], handles: [], sources: hulledIn([given]).paths }))

// An area is taken hold of as a rectangle is, having the same origin and size.
makers.set(makeArea, makers.get(makeRect)!)

// An artboard is taken hold of by its area: what is on it is measured from that, so goes with it,
// and is not scaled when it is.
makers.set(makeArtboard, (_, inner) => {
	const area = inner(0)
	return {
		guides: [],
		handles: area?.handles ?? [],
		...(area?.move === undefined ? {} : { move: area.move }),
	}
})

/** Where `at` goes, being `x` and `y` times as far from `about`. */
const scaledPlace = ([px, py]: Vec, x: number, y: number, [ax, ay]: Vec): Vec => [
	ax + (px - ax) * x,
	ay + (py - ay) * y,
]
/** A size from its corner, that can go by as much as it likes each way. */
const fromOrigin = (args: readonly unknown[]): BoxAnswer => {
	const [width, height] = args[1] as Vec
	return {
		even: false,
		scaled: (x, y, about) => [change(0, scaledPlace(args[0] as Vec, x, y, about)), change(1, [width * x, height * y])],
	}
}
/** Where `at` goes, being turned by `degrees` around `about`. */
const turnedPlace = (at: Vec, degrees: number, [ax, ay]: Vec): Vec => {
	const [cos, sin] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)]
	const [x, y] = [at[0] - ax, at[1] - ay]
	return [ax + x * cos - y * sin, ay + x * sin + y * cos]
}
/** Turned by going around, and by saying how far round it is at `angleAt`, if it says. */
const turningAround =
	(angleAt?: number) =>
	(args: readonly unknown[]): Pick<BoxAnswer, 'turned'> => ({
		turned: (degrees, about) => [
			change(0, turnedPlace(args[0] as Vec, degrees, about)),
			...(angleAt === undefined ? [] : [change(angleAt, finite(args[angleAt]) + degrees)]),
		],
	})
/** The same, of what says from how far round it goes to how far round, at `start` and `end`. */
const turningAroundFrom =
	(start: number, end: number) =>
	(args: readonly unknown[]): Pick<BoxAnswer, 'turned'> => ({
		turned: (degrees, about) => [
			change(0, turnedPlace(args[0] as Vec, degrees, about)),
			change(start, finite(args[start]) + degrees),
			change(end, finite(args[end]) + degrees),
		],
	})
/** Places, each an argument, which is all there is to it. */
const ofPlaces = (args: readonly unknown[]): BoxAnswer => ({
	even: false,
	scaled: (x, y, about) => args.map((at, i) => change(i, scaledPlace(at as Vec, x, y, about))),
	turned: (degrees, about) => args.map((at, i) => change(i, turnedPlace(at as Vec, degrees, about))),
})
/** Anchors, each of whose places, handles too, goes where the box takes it. */
const ofAnchors = (args: readonly unknown[]): BoxAnswer => {
	const anchors = args[0] as readonly unknown[]
	const each = (place: (at: Vec) => Vec): Change[] => [
		change(
			0,
			anchors.map(anchor =>
				Array.isArray(anchor)
					? place(anchor as unknown as Vec)
					: Object.fromEntries(Object.entries(anchor as object).map(([key, at]) => [key, place(at as Vec)]))
			)
		),
	]
	return {
		even: false,
		scaled: (x, y, about) => each(at => scaledPlace(at, x, y, about)),
		turned: (degrees, about) => each(at => turnedPlace(at, degrees, about)),
	}
}
/** A center and lengths from it, which have only one scale to go by. */
const centerAnd = (...lengths: readonly number[]) => (args: readonly unknown[]): BoxAnswer => ({
	even: true,
	scaled: (x, y, about) => [
		change(0, scaledPlace(args[0] as Vec, x, y, about)),
		...lengths.map(i => change(i, (args[i] as number) * x)),
	],
})
/** The same, of what says how far round it is, which the box goes with. */
const centerAndTurned = (angleAt: number, ...lengths: readonly number[]) => (args: readonly unknown[]): BoxAnswer => {
	const angle = finite(args[angleAt])
	return { ...centerAnd(...lengths)(args), ...(angle === 0 ? {} : { angle }) }
}
/** A center and a radius each way, along axes turned by `angle`, which the box goes with. */
const alongAxes = (args: readonly unknown[], angle: number): BoxAnswer => {
	const c = args[0] as Vec
	const [rx, ry] = args[1] as Vec
	const [cos, sin] = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)]
	return {
		even: false,
		...(angle === 0 ? {} : { angle }),
		scaled: (x, y, about) => {
			const [dx, dy] = sub(c, about)
			const along = (dx * cos + dy * sin) * x
			const across = (dy * cos - dx * sin) * y
			return [
				change(0, [about[0] + along * cos - across * sin, about[1] + along * sin + across * cos]),
				change(1, [rx * x, ry * y]),
			]
		},
	}
}
const NOT_BY_A_BOX = (): null => null

type Asked = (args: readonly unknown[], inner: (arg: number) => Grip | null, free?: (arg: number) => boolean) => BoxAnswer | null

/** How what is made of `answers` goes, being only what they are and `own` besides. */
const answeredTogether = (
	answers: readonly (BoxAnswer | undefined)[],
	{ even = false, keepsAxes = true, own = () => [], ownTurned = () => [], turns = true }: {
		/** What it does by itself comes out the same only by one scale each way. */
		even?: boolean
		/** It lies along what it is made of, so a box along those lies along it. */
		keepsAxes?: boolean
		own?: (x: number, about: Vec, y: number) => readonly Change[]
		/** What it has of its own to turn with what it is made of. */
		ownTurned?: (degrees: number, about: Vec) => readonly Change[]
		/** It comes out the same turned, if what it is made of is. */
		turns?: boolean
	} = {}
): BoxAnswer | null => {
	if (answers.length === 0 || answers.some(answer => answer === undefined)) return null
	const all = answers as readonly BoxAnswer[]
	const angles = new Set(all.map(({ angle = 0 }) => angle))
	const [angle = 0] = angles
	// One scale is the same along any axes, which is all that those on different ones have in common.
	const along = angles.size === 1 && (keepsAxes || angle === 0)
	return {
		even: even || !along || all.some(answer => answer.even),
		...(along && angle !== 0 ? { angle } : {}),
		scaled: (x, y, about) => [
			...all.flatMap(answer => answer.scaled(x, y, about)),
			...own(x, about, y),
		],
		...(turns && all.every(answer => answer.turned !== undefined)
			? {
					turned: (degrees: number, about: Vec) => [
						...all.flatMap(answer => answer.turned!(degrees, about)),
						...ownTurned(degrees, about),
					],
				}
			: {}),
		// What goes along what it is made of is as round, with nothing of its own to be off to a side.
		...(keepsAxes && all.length === 1 && all[0]!.round ? { round: true } : {}),
	}
}
/** The value at `arg`, or what it is when not said. */
const spoken = (fn: unknown, args: readonly unknown[], arg: number): unknown =>
	args[arg] ?? (fn as TypedHostFn).paramTypes?.[arg]?.default
/** Of a path, having lengths at `lengths` and places at `places`, that it has to keep in proportion. */
const inProportion =
	(fn: unknown, { lengths = [], places = [], vectors = [], angles = [], keepsAxes = false }: {
		lengths?: readonly number[]
		places?: readonly number[]
		/** Lengths that go a way, which turn with it. */
		vectors?: readonly number[]
		/** How far round something is said to be. */
		angles?: readonly number[]
		keepsAxes?: boolean
	}): Asked =>
	(args, inner) =>
		answeredTogether([inner(0)?.box], {
			even: true,
			keepsAxes,
			own: (x, about) => [
				...places.map(arg => change(arg, scaledPlace(spoken(fn, args, arg) as Vec, x, x, about))),
				...[...lengths, ...vectors].flatMap(arg => {
					const value = spoken(fn, args, arg)
					// What is not said and is nothing stays that way, however large it gets.
					if (value === 0) return []
					return [change(arg, Array.isArray(value) ? value.map(n => (n as number) * x) : (value as number) * x)]
				}),
			],
			ownTurned: (degrees, about) => [
				...places.map(arg => change(arg, turnedPlace(spoken(fn, args, arg) as Vec, degrees, about))),
				...vectors.map(arg => change(arg, turnedPlace(spoken(fn, args, arg) as Vec, degrees, [0, 0]))),
				...angles.map(arg => change(arg, finite(spoken(fn, args, arg)) + degrees)),
			],
		})
/** What only goes on from what it is made of, at `paths`, or at any that is a path. */
const asItsPaths = (paths?: readonly number[]): Asked => (args, inner) =>
	answeredTogether((paths ?? args.flatMap((arg, i) => (isAPath(arg) ? [i] : []))).map(i => inner(i)?.box))
/** Across a line, which has to be scaled with what it goes across, however it is written. */
const acrossAnswer: Asked = (args, inner) => {
	const line = inner(1)
	const [through, direction] = args[1] as StraightLine
	const written: BoxAnswer = {
		even: true,
		scaled: (x, _, about) => [change(1, [scaledPlace(through, x, x, about), direction])],
		turned: (degrees, about) => [
			change(1, [turnedPlace(through, degrees, about), turnedPlace(direction, degrees, [0, 0])]),
		],
	}
	return answeredTogether([inner(0)?.box, line === null ? written : line.box], { even: true, keepsAxes: false })
}

/**
 * The style of text, which is after where it goes and what it says, `by` times as large: its size,
 * said or not, and what is added between its characters, if any is. The rest of it is in
 * proportion to its size already, and is as it was.
 */
const styleScaled = (args: readonly unknown[], unsaid: StyleUnsaid, by: number): Change => {
	const { size, letterSpacing } = settingOf(args.slice(1), unsaid)
	return change(2, { ...styleGiven(args[2]), size: size * by, ...(letterSpacing === 0 ? {} : { letterSpacing: letterSpacing * by }) })
}

/**
 * What each thing that comes to a path says to the box around it. Everything answers, and a test
 * holds it to that. What comes of something else asks what it comes of, all the way in, and can be
 * scaled by the box if that can. What it has that goes by a scale of its own only keeps its look by
 * one scale each way.
 */
export const BOX_ANSWERS: ReadonlyMap<unknown, Asked> = new Map<unknown, Asked>([
	[makeLineFromPoints, ofPlaces],
	// Scaled, it stays level or upright, and only the place it goes through moves.
	...[makeLineHorizontal, makeLineVertical].map(
		(make): [unknown, Asked] => [
			make,
			([through]) => ({ even: false, scaled: (x, y, about) => [change(0, scaledPlace(through as Vec, x, y, about))] }),
		]
	),
	[
		makeLineAt,
		([through, angle]) => ({
			even: true,
			scaled: (x, _, about) => [change(0, scaledPlace(through as Vec, x, x, about))],
			...turningAround(1)([through, angle]),
		}),
	],
	[makeMirror, acrossAnswer],
	[makeReflect, acrossAnswer],
	[
		makeKaleidoscope,
		(args, inner) => {
			const box = inProportion(makeKaleidoscope, { places: [1] })(args, inner)
			const source = inner(0)?.box?.turned
			return box === null || source === undefined
				? box
				: {
						...box,
						turned: (degrees, about) => [
							...source(degrees, about),
							change(1, turnedPlace(args[1] as Vec, degrees, about)),
							change(3, finite(args[3]) + degrees),
						],
					}
		},
	],
	// A tile only goes on being one by a scale that is the same each way.
	[
		makeKaleidoscopeTile,
		(_, inner) =>
			answeredTogether([inner(0)?.box, inner(1)?.box, inner(2)?.box], { even: true, keepsAxes: false, turns: false }),
	],
	// A grid scales any way with what it is of, and stays upright, as what it says is a row and a column.
	[makePixelate, (_, inner) => answeredTogether([inner(0)?.box, inner(1)?.box], { keepsAxes: false, turns: false })],
	// It is wherever the area is, whatever is fitted into it.
	[makeFitInto, (_, inner) => answeredTogether([inner(1)?.box], { keepsAxes: false, turns: false })],
	[makeArea, fromOrigin],
	[makeArtboard, (_, inner) => inner(0)?.box ?? null],
	[makeOffset, inProportion(makeOffset, { lengths: [1], keepsAxes: true })],
	[makeOffsetStroke, inProportion(makeOffsetStroke, { lengths: [1], keepsAxes: true })],
	[makeRoundCorners, inProportion(makeRoundCorners, { lengths: [1], keepsAxes: true })],
	[makeChamfer, inProportion(makeChamfer, { lengths: [1], keepsAxes: true })],
	[makeCornerCubic, inProportion(makeCornerCubic, { lengths: [1], keepsAxes: true })],
	[makeCornerShape, inProportion(makeCornerShape, { lengths: [1], keepsAxes: true })],
	[makeZigzag, inProportion(makeZigzag, { lengths: [1, 2], keepsAxes: true })],
	[makeWave, inProportion(makeWave, { lengths: [1, 2], places: [5], angles: [4] })],
	[makeDash, inProportion(makeDash, { lengths: [1, 2], keepsAxes: true })],
	[makeTwirl, inProportion(makeTwirl, { places: [1], lengths: [2] })],
	[makeBulge, inProportion(makeBulge, { places: [1], lengths: [2] })],
	[makeShadow, inProportion(makeShadow, { vectors: [1] })],
	[makeShadowFrom, inProportion(makeShadowFrom, { places: [1] })],
	[makeRay, inProportion(makeRay, { places: [1, 2] })],
	...[makeSubdivide, makeFlatten, makeSimplify, makeReverse, makeClose, makeTrim, makeSmooth, makeBalloon, makeToCubicBezier, makeArcify, makeCleanup, makeNormalizeWinding].map(fn => [fn, asItsPaths([0])] as const),
	// What is divided goes on from its outline: the places are what they are, wherever they are from.
	...[makeVoronoi, makeDelaunay].map(fn => [fn, asItsPaths([0])] as const),
	...[makeDistort, makeCopyTo].map(fn => [fn, asItsPaths([0])] as const),
	...[makeBlend, makeBlendSteps].map(fn => [fn, asItsPaths([0, 1])] as const),
	...[makeCompound, makeFuse, makeUnite, makeSubtract, makeIntersect, makeExclude, makeConvexHull].map(fn => [fn, asItsPaths()] as const),
	[makeBounds, (_, inner) => answeredTogether([inner(0)?.box], { keepsAxes: false, turns: false })],
	[
		makeRepeatAlong,
		(args, inner) =>
			answeredTogether([inner(0)?.box, inner(1)?.box], {
				even: true,
				keepsAxes: false,
				own: x => [3, 6].flatMap(arg => (args[arg] ? [change(arg, (args[arg] as number) * x)] : [])),
				// What it stamps goes the way the path does, or stays as it is, by what it says.
				turns: false,
			}),
	],
	[
		// One scale from a place is one scale from where that place is inside, whatever the matrix is.
		makeTransformed,
		([, matrix], inner, free) => {
			// What the matrix says of itself comes first, as that is what this call is about, unless it is pinned.
			const own = inner(1)?.box
			if (own !== undefined && (free?.(1) ?? true)) return own
			const within = inner(0)?.box
			const undo = matrix === undefined ? null : (Mat2d.invert(matrix as Mat) as unknown as Mat | null)
			if (within === undefined || undo === null) return null
			return {
				even: true,
				scaled: (x, _, [ax, ay]) =>
					within.scaled(x, x, [undo[0] * ax + undo[2] * ay + undo[4], undo[1] * ax + undo[3] * ay + undo[5]]),
			}
		},
	],
	// A matrix scaled from a place is its scale, and how far it moves, so as to leave that place where it is.
	// The box goes round with it, so that its axes are the box's, each scaled by itself.
	[
		makeTRS,
		([translation, rotation, scale, pivot]) => {
			const moved = translation as Vec
			const r = finite(rotation ?? 0)
			const [sx, sy] = (scale ?? [1, 1]) as Vec
			const p = (pivot ?? [0, 0]) as Vec
			const t = add(p, moved)
			const [cos, sin] = [Math.cos((r * Math.PI) / 180), Math.sin((r * Math.PI) / 180)]
			return {
				even: false,
				...(r % 360 === 0 ? {} : { angle: r }),
				scaled: (x, y, about) => {
					const [dx, dy] = sub(t, about)
					const along = (dx * cos + dy * sin) * x
					const across = (dy * cos - dx * sin) * y
					const to: Vec = [about[0] + along * cos - across * sin, about[1] + along * sin + across * cos]
					return [change(0, sub(to, p)), change(2, [sx * x, sy * y])]
				},
				// Turned around a place, it is its rotation, and how far it moves, so as to leave that place where it is.
				turned: (degrees, about) => [change(0, sub(turnedPlace(t, degrees, about), p)), change(1, r + degrees)],
			}
		},
	],
	[makeRect, fromOrigin],
	[makeRoundRect, fromOrigin],
	[makeGrid, fromOrigin],
	[makeSquare, centerAnd(1)],
	[makeQr, centerAnd(1)],
	// The box it is set in goes as it does, and its text with it, by the one scale that has.
	[
		makeTextBox,
		(args, inner) =>
			answeredTogether([inner(0)?.box], { even: true, keepsAxes: true, own: x => [styleScaled(args, BOX_UNSAID, x)] }),
	],
	// Text has one scale to go by, which is its size, and what is added between its characters
	// goes by that too, if there is any.
	[
		makeText,
		args => ({
			even: true,
			scaled: (x, y, about) => [change(0, scaledPlace(args[0] as Vec, x, y, about)), styleScaled(args, TEXT_UNSAID, x)],
		}),
	],
	[makeCircle, args => ({ ...centerAnd(1)(args), ...turningAround()(args), round: true })],
	[makeEllipse, args => ({ ...alongAxes(args, (args[2] as number | undefined) ?? 0), ...turningAround(2)(args) })],
	[makeSuperellipse, args => alongAxes(args, 0)],
	[makeNgon, args => ({ ...centerAndTurned(3, 1)(args), ...turningAround(3)(args) })],
	[makeStar, args => ({ ...centerAndTurned(4, 1, 2)(args), ...turningAround(4)(args) })],
	[makeArc, args => ({ ...centerAnd(1)(args), ...turningAroundFrom(2, 3)(args) })],
	[makeFan, args => ({ ...centerAnd(1, 2)(args), ...turningAroundFrom(3, 4)(args) })],
	[makeSpiral, centerAnd(1, 2)],
	// Where it goes is what its function says, which is not a number to scale or turn: no box.
	[makeFormula, () => null],
	[makeLine, ofPlaces],
	[makePolyline, ofPlaces],
	[makeAnchors, ofAnchors],
	[makePolygon, ofPlaces],
	[makeCubic, ofPlaces],
	[makeQuadratic, ofPlaces],
	[makeSemicircle, args => ofPlaces(args.slice(0, 2))],
	[
		makeArcThrough,
		args => ({
			even: false,
			scaled: (x, y, about) => args.map((at, i) => change(i, scaledPlace(at as Vec, x, y, about))),
			turned: (degrees, about) => args.map((at, i) => change(i, turnedPlace(at as Vec, degrees, about))),
		}),
	],
	[
		makeDubinsChain,
		args => ({
			even: true,
			scaled: (x, y, about) => [
				change(
					0,
					(args[0] as DubinsStop[]).map(([at, angle, radius]) => [
						scaledPlace(at, x, y, about),
						angle,
						...(radius === undefined ? [] : [radius * x]),
					])
				),
				change(1, (args[1] as number) * x),
			],
			turned: (degrees, about) => [
				change(
					0,
					(args[0] as DubinsStop[]).map(([at, angle, ...rest]) => [
						turnedPlace(at, degrees, about),
						angle + degrees,
						...rest,
					])
				),
			],
		}),
	],
	[
		makeBelt,
		args => ({
			even: true,
			scaled: (x, y, about) => [
				change(
					0,
					(args[0] as BeltCircle[]).map(([center, radius, clockwise]) => [
						scaledPlace(center, x, y, about),
						radius * Math.abs(x),
						clockwise,
					])
				),
			],
			turned: (degrees, about) => [
				change(
					0,
					(args[0] as BeltCircle[]).map(([center, ...rest]) => [turnedPlace(center, degrees, about), ...rest])
				),
			],
		}),
	],
	[
		makeEllipseFromFoci,
		args => ({
			even: true,
			scaled: (x, y, about) => args.map((at, i) => change(i, scaledPlace(at as Vec, x, y, about))),
			turned: (degrees, about) => args.map((at, i) => change(i, turnedPlace(at as Vec, degrees, about))),
		}),
	],
	// Its places, and the tangent going through one, which goes on going the way it did unless turned.
	[
		makeCircleTangent,
		([a, b, tangent]) => {
			const [through, direction] = tangent as StraightLine
			return {
				even: true,
				scaled: (x, y, about) => [
					change(0, scaledPlace(a as Vec, x, y, about)),
					change(1, scaledPlace(b as Vec, x, y, about)),
					change(2, [scaledPlace(through, x, y, about), direction]),
				],
				turned: (degrees, about) => [
					change(0, turnedPlace(a as Vec, degrees, about)),
					change(1, turnedPlace(b as Vec, degrees, about)),
					change(2, [turnedPlace(through, degrees, about), turnedPlace(direction, degrees, [0, 0])]),
				],
			}
		},
	],
	// Not round, as a circle around its center is: turning it turns the places it goes through.
	...[makeCircleFromDiameter, makeCircleThrough].map(
		(fn): [unknown, (args: readonly unknown[]) => BoxAnswer] => [
			fn,
			args => ({
				even: true,
				scaled: (x, y, about) => args.map((at, i) => change(i, scaledPlace(at as Vec, x, y, about))),
				turned: (degrees, about) => args.map((at, i) => change(i, turnedPlace(at as Vec, degrees, about))),
			}),
		]
	),
	[
		makeCapsule,
		([start, end, radius]) => ({
			even: true,
			scaled: (x, y, about) => [
				change(0, scaledPlace(start as Vec, x, y, about)),
				change(1, scaledPlace(end as Vec, x, y, about)),
				change(2, (radius as number) * x),
			],
			turned: (degrees, about) => [
				change(0, turnedPlace(start as Vec, degrees, about)),
				change(1, turnedPlace(end as Vec, degrees, about)),
			],
		}),
	],
	[
		makeClothoid,
		([start, angle, length, from, to]) => ({
			even: true,
			scaled: (x, y, about) => [
				change(0, scaledPlace(start as Vec, x, y, about)),
				change(2, (length as number) * x),
				change(3, (from as number) / x),
				change(4, (to as number) / x),
			],
			...turningAround(1)([start, angle]),
		}),
	],
	[
		makeD,
		([d]) => ({
			even: false,
			scaled: (x, y, [ax, ay]) => [
				change(0, toD(transform(fromD(d as string), [x, 0, 0, y, ax * (1 - x), ay * (1 - y)]))),
			],
			turned: (degrees, [ax, ay]) => {
				const [cos, sin] = [Math.cos((degrees * Math.PI) / 180), Math.sin((degrees * Math.PI) / 180)]
				return [
					change(0, toD(transform(fromD(d as string), [cos, sin, -sin, cos, ax - cos * ax + sin * ay, ay - sin * ax - cos * ay]))),
				]
			},
		}),
	],
	// Scaled or turned from a place, it is where its places go to that are, and so all that it is applied to.
	// Two of them cannot say more one way than the other, and one cannot say either, being only moved.
	[
		makeFromPoints,
		args => {
			const taken = takenOf(args)
			if (taken.length < 2) return null
			const even = taken.length < 3
			return {
				even,
				scaled: (x, y, about) => taken.map(({ arg, pair: [from, to] }) => change(arg, [from, scaledPlace(to, x, even ? x : y, about)])),
				turned: (degrees, about) => taken.map(({ arg, pair: [from, to] }) => change(arg, [from, turnedPlace(to, degrees, about)])),
			}
		},
	],
	// Copies go by a matrix that says how far, which would have to say it differently.
	[makeReplicate, NOT_BY_A_BOX],
])

export const gripOf = (
	fn: unknown,
	args: readonly unknown[],
	inner: (arg: number) => Grip | null,
	proportional: (arg: number) => boolean = () => false,
	free: (arg: number) => boolean = () => true
): Grip | null => {
	// Asked more than once of each, by what is around it, which is not to double with every level.
	const asked = new Map<number, Grip | null>()
	const once = (arg: number): Grip | null => {
		if (!asked.has(arg)) asked.set(arg, inner(arg))
		return asked.get(arg)!
	}
	// A type called is its constructor, and is held as that is
	const called = isTypeValue(fn) ? (constructorOf(fn) ?? fn) : fn
	const grip = makers.get(called)?.(args, once, proportional, free) ?? null
	const box = grip === null ? null : (BOX_ANSWERS.get(called)?.(args, once, free) ?? null)
	return box === null ? grip : { ...grip!, box }
}

/** Where the program's coordinates are for the argument at `arg` of a call of `fn`. */
export function withinArg(fn: unknown, arg: number, args: readonly unknown[]): Mat | null {
	if (fn === makeTransformed && arg === 0) return args[1] as Mat
	if (fn === makeArtboard && arg === ARTBOARD_LAYERS && isRect(args[0])) {
		const [x, y] = (args[0] as RectValue).origin
		return [1, 0, 0, 1, x, y]
	}
	if (fn === multiply) {
		return (args as Mat[])
			.slice(0, arg)
			.reduce<Mat>((a, b) => Mat2d.mul(a, b) as unknown as Mat, Mat2d.I as unknown as Mat)
	}
	return null
}

const SOLID_COLOR = '#ffffff'

/** A color that fills the whole of a canvas, however far it goes. */
const makeSolid = withDoc(
	makeTypedFn([colorOf(SOLID_COLOR)], said(colorOf(SOLID_COLOR), 'solid', 'ph:paint-bucket'), color => color, ['color']),
	'Fills the whole of the canvas with a `color`, covering what is behind it among the layers.',
	'Solid',
	['background', 'backdrop', 'canvas color', 'bg']
)

/** What of a graph paper a canvas shows, by the same words as what is laid over it. */
export const graphPaperKindType = enumOf({
	dots: 'ph:dots-nine',
	lines: 'ph:grid-four',
})

/** A gray that can be seen on most backgrounds, and that does not get in the way on them. */
const PAPER_COLOR = '#80808040'
const PAPER_WIDTH = 1

/** What is laid over a canvas, and how: `width` is on screen, as how far apart they are is. */
export class GraphPaperValue {
	constructor(
		readonly kind: GraphPaperKind,
		readonly color: string,
		readonly width: number,
		readonly origin: Vec,
		readonly step: number,
		readonly adaptive: boolean
	) {}

	[AS_SOURCE](): AST {
		const said: Array<[string, AST]> = [
			...(this.color === PAPER_COLOR ? [] : [['color', lit(this.color)] as [string, AST]]),
			...(this.width === PAPER_WIDTH ? [] : [['width', lit(this.width)] as [string, AST]]),
			...(this.origin[0] === 0 && this.origin[1] === 0 ? [] : [['origin', toAst(this.origin, null)] as [string, AST]]),
			...(this.step === PAPER_STEP ? [] : [['step', lit(this.step)] as [string, AST]]),
			...(this.adaptive ? [] : [['adaptive', lit(false)] as [string, AST]]),
		]
		return new CallAST(parse('graphPaper'), [lit(this.kind)], said.length > 0 ? new Map(said) : undefined)
	}
}

const isGraphPaper = (value: unknown): value is GraphPaperValue => value instanceof GraphPaperValue

const graphPaperType = said(
	makeType('graphPaper', isGraphPaper, new GraphPaperValue('dots', PAPER_COLOR, PAPER_WIDTH, [0, 0], PAPER_STEP, true)),
	'graphPaper',
	'ph:grid-four'
)

/** What a canvas is seen by, and as much of the project as what is behind it. */
const makeGraphPaper = withDoc(
	withOptional(
		makeTypedFn(
			[graphPaperKindType, colorOf(PAPER_COLOR), numberOf(PAPER_WIDTH), withDefault(point, [0, 0]), numberOf(PAPER_STEP), withDefault(booleanType, true)],
			graphPaperType,
			(kind, color, width, origin, step, adaptive) =>
				new GraphPaperValue(
					kind as GraphPaperKind,
					color as string,
					Math.max(0, width as number),
					origin as Vec,
					(step as number) > 0 ? (step as number) : PAPER_STEP,
					adaptive as boolean
				),
			['kind', 'color', 'width', 'origin', 'step', 'adaptive']
		),
		['color', 'width', 'origin', 'step', 'adaptive']
	),
	'Lays `dots` or `lines` over the whole of the canvas, on and on, in a `color` and a `width`, `step` apart from `origin`. If `adaptive`, they are divided further or left out as the view zooms. They are exported as they are at full size, `step` apart.',
	'Graph Paper',
	['grid', 'dots', 'lines', 'background']
)

const AXES_COLOR = '#80808080'
const AXES_WIDTH = 1

/** The two lines through a place, on and on: `width` is on screen. */
export class AxesValue {
	constructor(
		readonly origin: Vec,
		readonly color: string,
		readonly width: number
	) {}

	[AS_SOURCE](): AST {
		const said: Array<[string, AST]> = [
			...(this.origin[0] === 0 && this.origin[1] === 0 ? [] : [['origin', toAst(this.origin, null)] as [string, AST]]),
			...(this.color === AXES_COLOR ? [] : [['color', lit(this.color)] as [string, AST]]),
			...(this.width === AXES_WIDTH ? [] : [['width', lit(this.width)] as [string, AST]]),
		]
		return new CallAST(parse('axes'), [], said.length > 0 ? new Map(said) : undefined)
	}
}

const isAxes = (value: unknown): value is AxesValue => value instanceof AxesValue

const axesType = said(
	makeType('axes', isAxes, new AxesValue([0, 0], AXES_COLOR, AXES_WIDTH)),
	'axes',
	AXES_ICON
)

/**
 * Where the axes go through, which is locked as it is written by default: what refers to it, a
 * shape snapped to the origin, does not move the axes when it is moved itself.
 */
const axesOrigin = (() => {
	const plain = Object.create(point.plain ?? point, {
		default: { value: [0, 0] },
		defaultAst: { value: parse('@[0 0]') },
	}) as TypeValue
	return point.meta ? withTypeMeta(plain, point.meta) : plain
})()

const makeAxes = withDoc(
	withOptional(
		makeTypedFn(
			[axesOrigin, colorOf(AXES_COLOR), numberOf(AXES_WIDTH)],
			axesType,
			(origin, color, width) => new AxesValue(origin as Vec, color as string, Math.max(0, width as number)),
			['origin', 'color', 'width']
		),
		['origin', 'color', 'width']
	),
	'Draws the two lines through `origin`, across the whole of the canvas, on and on, in a `color` and a `width`.',
	'Axes'
)
// Nothing to take hold of: only its origin, and the two lines through it, to snap to.
makers.set(makeAxes, ([at]) => {
	const origin = (at ?? [0, 0]) as Vec
	return {
		guides: [],
		handles: [],
		snaps: {
			points: [{ at: origin, name: 'origin', code: p => `[${p('arg0/0')} ${p('arg0/1')}]` }],
			lines: [
				{ from: origin, to: add(origin, [GIZMO_SIZE, 0]), name: 'x axis', endless: true },
				{ from: origin, to: add(origin, [0, GIZMO_SIZE]), name: 'y axis', endless: true },
			],
		},
	}
})

/** What shows up on a solid of `color`. */
export const inkOn = (color: string): string =>
	(parsed(color).to('oklch').coords[0] || 0) > 0.6 ? '#000000' : '#ffffff'

const BINDINGS: Readonly<Record<string, unknown>> = {
	path: pathType,
	line: lineType,
	ray: rayType,
	rect: rectType,
	percent: percentType,
	angle: angleType,
	range: rangeType,
	color: colorType,
	gradient: gradientType,
	ease: easeType,
	curve: curveType,
	NonNegative: nonNegativeType,
	Length: lengthType,
	SignedLength: signedLengthType,
	Width: widthType,
	StrokeWidth: strokeWidthType,
	style: makeStyled,
	Paint: paintType,
	TextStyle: textStyleType,
	spray: makeSpray,
	triangleStrip: makeTriangleStrip,
	solid: makeSolid,
	artboard: makeArtboard,
	Sketch: sketchType,
	PointCloud: pointCloudType,
	Field: fieldType,
	distort: withDoc(makeDistort, 'A path or a point cloud, each place of it moved to where `field` has it go: at once, or along the flow of the field in `steps`, for as long as `amount`.', 'Distort', ['field', 'displace', 'deform', 'warp', 'flow', 'advect']),
	graphPaper: makeGraphPaper,
	axes: makeAxes,
	vec2,
	point,
	size,
	mat2d,
}

/** `parent`, with what a canvas adds. */
/** What is said of a name, for people to read, as what it is written at and not what it comes to. */
const ABOUT: Readonly<Record<string, { readonly label: string; readonly doc: string }>> = {
	point: { label: 'Point', doc: 'A place on the canvas, for other things to go by.' },
	Field: { label: 'Field', doc: 'Where any place on the canvas goes to, as a function of a point that gives a point: `(=> [p: point]: point …)`.' },
	PointCloud: { label: 'Point Cloud', doc: 'Places on the canvas, as many as there are, that no line goes through: `[...point]`.' },
	ease: { label: 'Ease', doc: 'How the way from one key to the next is gone through, from 0 to 1: a function of a number that gives a number.' },
	curve: { label: 'Curve', doc: 'A number for each number, by keys in between: `[{t: 0 v: 0} {t: 1 v: 1}]`.' },
	gradient: { label: 'Gradient', doc: 'Colors along a line or out from a point, to fill with in place of one color.' },
	vec2: { label: 'Vector', doc: 'Two numbers, X and Y, which say nothing more of what they are.' },
	size: { label: 'Size', doc: 'How wide and how tall something is, which is nowhere on the canvas by itself.' },
	mat2d: {
		label: 'Matrix',
		doc: 'How a place is moved, turned, scaled and skewed, as six numbers: `a b c d` for the axes, and `tx ty` for where the origin goes.',
	},
	path: { label: 'Path', doc: 'Lines and curves on the canvas, open or closed, as an SVG path has them.' },
	line: { label: 'Line', doc: 'A straight line that goes on and on both ways: a place it goes through, and which way it goes.' },
	ray: { label: 'Ray', doc: 'A straight line that starts at a place and goes on and on one way.' },
	rect: { label: 'Rect', doc: 'An area on the canvas: where its top left corner is, and its size.' },
	percent: { label: 'Percent', doc: 'How much of something, from 0 to 1, shown as a percentage.' },
	color: { label: 'Color', doc: 'A color, written as CSS and SVG would read it.' },
	range: { label: 'Range', doc: 'From one number to another, as a rect is from one place to another, but along one way only: `[start end]`.' },
	angle: { label: 'Angle', doc: 'A number that is an angle, in degrees: clockwise from pointing right, as the canvas goes down.' },
	artboard: {
		label: 'Artboard',
		doc: 'A page of the canvas, over an `area` filled with `fill`, holding `layers` that are measured from its top left corner, and cut off at its edge if it `clip`s. It is exported by itself as that area.',
	},
}

const isMatrix = (value: unknown): value is Mat =>
	Array.isArray(value) && value.length === 6 && value.every(n => typeof n === 'number')

const matrixProduct = (matrices: readonly Mat[]): Mat =>
	matrices.reduce<Mat>((a, b) => Mat2d.mul(a, b) as unknown as Mat, Mat2d.I as unknown as Mat)

/**
 * `*` as a canvas has it: of matrices it is their product, the last applied first, and not one
 * component times another. Anything else it is given is as the language has it.
 */
function timesOfMatrices(times: TypedHostFn): TypedHostFn {
	const said = times.signature
	const shape = said?.shape
	if (said === undefined || shape?.kind !== 'function') return times
	const ofMatrices = makeFunctionType([], mat2d, { variadicTail: mat2d, variadicName: 'xs' })
	const signature: TypeValue = {
		...said,
		typeName: `${said.typeName.slice(0, -1)} ${ofMatrices.typeName})`,
		shape: {
			...shape,
			specialize: args =>
				args.length > 0 && args.every(type => typeFits(type, matrixType))
					? ofMatrices
					: (shape.specialize?.(args) ?? said),
		},
	}
	const fn = makeTypedFn(
		times.paramTypes,
		times.returnType,
		(...xs) => (xs.length > 0 && xs.every(isMatrix) ? matrixProduct(xs) : times(...xs)),
		[],
		times.variadicTail,
		times.variadicName,
		times.alsoTakes
	)
	const inverse = times.inverse
	return withInverse(withSignature(fn, signature), (index, result, args, context) => {
		if (!(args.length > 0 && args.every(isMatrix))) return inverse?.(index, result, args, context)
		if (!isMatrix(result)) return undefined
		// What is before it and after it is undone on either side of what is wanted
		const before = Mat2d.invert(matrixProduct(args.slice(0, index))) as unknown as Mat | null
		const after = Mat2d.invert(matrixProduct(args.slice(index + 1))) as unknown as Mat | null
		return before === null || after === null ? undefined : matrixProduct([before, result, after])
	})
}

/** What `name` is bound to in `env`, the nearest, with what is said of it. */
function boundIn(env: Env, name: string): AST | null {
	for (let frame = env; frame !== null; frame = frame.parent) {
		const bound = frame.bindings?.get(name)
		if (bound !== undefined) return bound.ast
	}
	return null
}

export function withGraphics(parent: Env): Env {
	const bindings = new Map<string, { ast: AST; env: Env }>()
	const times = boundIn(parent, '*')
	const inner = times?.kind === 'meta' ? times.expr : times
	if (inner?.kind === 'host' && isTypedHostFn(inner.value)) {
		const ast = host(timesOfMatrices(inner.value))
		bindings.set('*', { ast: times?.kind === 'meta' ? new MetaAST(times.metadata, ast) : ast, env: null })
	}
	for (const [name, value] of Object.entries(BINDINGS)) {
		const about = ABOUT[name]
		bindings.set(name, {
			ast:
				about === undefined
					? host(value)
					: new MetaAST(
							new RecordAST([
								['label', lit(about.label)],
								['doc', lit(about.doc)],
							]),
							host(value)
						),
			env: null,
		})
	}
	return { ast: new LetAST([], null), parent, bindings }
}
