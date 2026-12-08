/**
 * What is on a canvas, from a program: no drawing in here. A shape's address is the
 * row it comes from, and where it is in that row's value. What moves it goes back
 * from there with `solve`.
 */

import { isProgram } from '@glisp/tweeq/structure'
import { boundOnlyOf, type Program, withoutBinding } from '@glisp/tweeq/structure'
import { Ray } from 'geome'
import {
	AS_SOURCE,
	type AST,
	CallAST,
	isPinned,
	withReplaced,
	coerceTo,
	isCoerce,
	enterNode,
	type Env,
	evaluate,
	infer,
	hide,
	isHidden,
	isTypedHostFn,
	LetAST,
	lit,
	lookupBareName,
	MetaAST,
	named,
	nameOf,
	parse,
	pathTarget,
	pushLetFrame,
	print,
	readByName,
	RecordAST,
	solve,
	SpreadAST,
	SymAST,
	LitAST,
	toAst,
	type TypedHostFn,
	type TypeValue,
	UNSET,
	unwrapLazy,
	VecAST,
	callParameters,
	bodyEnv,
	type FnAST,
	isGlispClosure,
	type GlispClosure,
	resolveTypeSlot,
	withoutCall,
	withPathsInto,
	withPathsMoved,
	host,
	LAMBDA,
} from '@glisp/lang'
import { reach, withParent } from '@glisp/tweeq/rowsClipboard'

import { boxSaid, gripSaid } from './handlesSaid'
import { withPaintRecords } from './styleBefore'
import {
	MAIN,
	elementOptionsOf,
	isGroup,
	layersVectorOf,
	referenceTargetOf,
	layersOf,
	withLayerAdded,
	isProportional,
	layerLabelOf,
	listedSlots,
	keepingRatio,
	type NumberOptions,
	numberOptionsAt,
	referenceAt,
	type Slot,
	textOf,
	titleOf,
	viewOf,
	BODY,
	slotCalled,
} from '@glisp/tweeq/structure'
import { shallowRef } from 'vue'

import { mat2d, vec2 } from 'linearly'
import { fit } from 'pave/path/fitting'
import { toD } from 'pave/path/svg'
import { bounds } from 'pave/path/metrics'
import { rectangle } from 'pave/path/primitives'
import { contains, intersections } from 'pave/path/queries'
import { transform } from 'pave/path/modifiers'

import type { Frame, GraphPaperValue } from './graphics'
import { between, less, partsIn, partsOf, type Place, placeOf, pointAt, simplified, solvedFor, substituted, valuesOfParts, whereIs, writtenAt } from './place'
import { type ArgumentPlace, isArgumentPlace, isGuideOfPoints, LENGTH_ICON, SIGNED_LENGTH_ICON } from './graphics'
import type { GraphPaperKind } from './graphPaper'

import {
	type Change,
	type DimensionSide,
	type Grip,
	type Handle,
	type HandleDrag,
	gripOf,
	type BoxAnswer,
	gripOfPoint,
	isPath,
	isStyled,
	isText,
	baselinesOf,
	type TextGrip,
	kerningWritten,
	type Mat,
	NO_GRIP,
	NO_PAINT,
	PAINT_KEYS,
	paintGiven,
	type Paint,
	lineGuide,
	rayGuide,
	type Path,
	type StraightLine,
	styleOf,
	under,
	type Vec,
	withinArg,
	isArtboard,
	makesArtboard,
	ARTBOARD_LAYERS,
	type ArtboardValue,
	isRect,
	outlineOf,
	otherControl,
	SHOWN_WHOLE,
} from './graphics'

export interface Shape {
	/** The row it comes from. */
	readonly row: string
	readonly draw: string
	readonly value: unknown
	/** How it is drawn, if it says. */
	readonly paint?: Paint
	/** The box it had before it was turned, and by what, which what fills it is placed in. */
	readonly frame?: Frame
	/** What it is cut off by, on the canvas, as what is on an artboard is by its edge. */
	readonly clip?: Path
	/** What shows that it is selected or pointed at, where its whole outline would be too much, as that of text is. */
	readonly mark?: Path
}

/**
 * Whether taking hold of a shape can be anywhere inside of it, which is where it is filled.
 * What is only a line, or has no paint of its own, is taken hold of by its line, for what is
 * seen through it to be reached: an open path would be closed from its end back to its start.
 */
export const hasInside = ({ paint }: Shape): boolean => paint !== undefined && paint.fill !== 'none'

/** How wide the line of a shape is, in what is drawn, if it has one that is painted. */
export const widthOfLine = ({ paint }: Shape): number =>
	paint === undefined || paint.stroke === 'none' ? 0 : paint.width

/** The rows of what is at all within the corners `a` and `b`, once each. */
/** It has an outline, as a path, and not only a place. A frame is drawn differently. */
export const isOutlined = (draw: string): boolean => draw === 'path' || draw === 'frame' || draw === 'artboard'

/** It is drawn as one place: a point, or a matrix, by where it takes the origin to. */
export const isPlaced = (draw: string): boolean => draw === 'point' || draw === 'matrix'

/** What can be seen of a shape as a line, if it is not only a place. */
/** What shows that a shape is selected or pointed at: its line, unless it says something less. */
export const markOfShape = (shape: Shape): Path | null => shape.mark ?? lineOfShape(shape)

export const lineOfShape = ({ draw, value }: Pick<Shape, 'draw' | 'value'>): Path | null => {
	if (isOutlined(draw)) return value as Path
	if (draw === 'ray') return rayGuide(value as Ray)
	if (draw !== 'line') return null
	const [through, direction] = value as StraightLine
	return lineGuide(through, direction)
}

/**
 * The rows of what a box from `a` to `b` takes of `scene`: what it touches, and an artboard only
 * if all of it is inside, so that a box over what is on one takes that and leaves the artboard.
 */
export function rowsWithin(scene: readonly Shape[], a: Vec, b: Vec): string[] {
	const [left, right] = a[0] < b[0] ? [a[0], b[0]] : [b[0], a[0]]
	const [top, bottom] = a[1] < b[1] ? [a[1], b[1]] : [b[1], a[1]]
	const inBox = ([x, y]: Vec): boolean => x >= left && x <= right && y >= top && y <= bottom
	const box = rectangle([left, top], [right, bottom])
	const rows = scene.flatMap(shape => {
		const { row, draw, value } = shape
		// A line goes on for ever, so what counts is whether it goes through.
		if (draw === 'line') {
			const [[x, y], [dx, dy]] = value as StraightLine
			const sides = [[left, top], [right, top], [left, bottom], [right, bottom]].map(
				([cx, cy]) => Math.sign((cx! - x) * dy - (cy! - y) * dx)
			)
			return Math.min(...sides) <= 0 && Math.max(...sides) >= 0 ? [row] : []
		}
		// A ray goes on for ever one way, so it is in what it starts in or goes through.
		if (draw === 'ray') {
			const ray = value as Ray
			return inBox(ray.origin as Vec) || intersections(rayGuide(ray), box).length > 0 ? [row] : []
		}
		const [[l, t], [r, d]] =
			isOutlined(draw) ? bounds(value as Path) : [value as Vec, value as Vec]
		if (!(l <= right && r >= left && t <= bottom && d >= top)) return []
		if (!isOutlined(draw)) return [row]
		// An artboard is what other things are on, and is only in a box that goes around all of it.
		if (draw === 'artboard') return l >= left && r <= right && t >= top && d <= bottom ? [row] : []
		// What is around the box without touching it is not in it, unless it is filled, where the box is.
		const path = value as Path
		const touches =
			path.curves.some(curve => curve.vertices.some(({ point }) => inBox(point as Vec))) ||
			intersections(path, box).length > 0 ||
			(hasInside(shape) && contains(path, [left, top]))
		return touches ? [row] : []
	})
	// What is on an artboard that is in the box goes with it, and is not one more thing in it.
	const boards = scene.filter(({ row, draw }) => draw === 'artboard' && rows.includes(row)).map(({ row }) => row)
	return [...new Set(rows)].filter(row => !boards.some(board => row.startsWith(`${board}/`)))
}

export type ShapeTool =
	| 'rect'
	| 'ellipse'
	| 'ngon'
	| 'star'
	| 'roundRect'
	| 'grid'
	| 'superellipse'
	| 'capsule'
	| 'fan'
	| 'spiral'
	| 'clothoid'

/** How far apart the directions are that a shape is drawn toward, if it is drawn evenly. */
const DRAWN_ANGLE_STEP = 45

/** Whether a shape from `tool` faces the way it is drawn, and so goes by even angles. */
export const facesWhenDrawn = (tool: ShapeTool): boolean =>
	tool === 'ngon' || tool === 'star' || tool === 'capsule' || tool === 'fan' || tool === 'clothoid'

/** As far from `from` as `to` is, at the nearest of the angles that a shape is evenly drawn at. */
export function evenlyFrom(from: Vec, to: Vec): Vec {
	const [dx, dy] = [to[0] - from[0], to[1] - from[1]]
	const angle = Math.round(Math.atan2(dy, dx) / ((DRAWN_ANGLE_STEP * Math.PI) / 180))
	const radians = angle * ((DRAWN_ANGLE_STEP * Math.PI) / 180)
	const reach = Math.hypot(dx, dy)
	return [from[0] + Math.cos(radians) * reach, from[1] + Math.sin(radians) * reach]
}
/** What a shape starts as, that its drag does not say, in proportion to what it does. */
/** How a circle is drawn: within a box, through two points at either end of it, or through three. */
export const ELLIPSE_MODES = ['box', 'diameter', 'threePoints'] as const
export type EllipseMode = (typeof ELLIPSE_MODES)[number]

export const SHAPE_ATTRIBUTES = {
	/** How many sides a polygon or a star has. */
	sides: 5,
	starInner: 0.45,
	corner: 0.2,
	/** How many cells a grid is drawn with, across and down. */
	gridColumns: 4,
	gridRows: 4,
	capsuleRadius: 0.25,
	fanInner: 0.5,
	fanSpread: 45,
	spiralTurns: 3,
	/** It comes to have turned this far, in radians, at the end. */
	clothoidTurn: 3,
	exponent: 2,
	/** How far from where a pencil went its curve can be, on screen, to be simpler for it. */
	smoothness: 2.5,
	/** Whether what a pencil draws is filled, as well as being a line. */
	pencilFill: false,
	dubinsRadius: 20,
	sprayMinRadius: 5,
	sprayMaxRadius: 20,
	sprayJitter: 40,
	/** The other color of what is mixed from two, of which the first is the fill. */
	fill2: '#f9faf9',
	/** How a circle is drawn: within a box, through two points at either end of it, or through three. */
	ellipseMode: 'box' as EllipseMode,
	/** The size an artboard is put down at by a click, by the name of what it is for. */
	artboardPreset: 'desktop',
	/** Whether that is the wider way around. */
	artboardLandscape: true,
	/**
	 * What the tools that select take hold of, each kind by itself: shapes, as paths, text and
	 * groups are; guides, as points, lines and matrices are; the cards of values put on the canvas;
	 * and artboards. One that is left out is there to be seen and worked around, and not taken.
	 */
	selectShapes: true,
	selectGuides: true,
	selectCards: true,
	selectArtboards: true,
}
export type ShapeAttributes = typeof SHAPE_ATTRIBUTES

/** The kinds of thing on a canvas that selecting can take or leave, each by its attribute. */
export type SelectKind = 'selectShapes' | 'selectGuides' | 'selectCards' | 'selectArtboards'

/** Which kind what is drawn as `draw` is, of those that selecting can take or leave. */
export const selectKindOf = (draw: string): Exclude<SelectKind, 'selectCards'> =>
	draw === 'artboard' ? 'selectArtboards' : isOutlined(draw) ? 'selectShapes' : 'selectGuides'

/** Whether what is drawn as `draw` is taken by selecting, as the tools' attributes have it. */
export const selects = (attributes: Pick<ShapeAttributes, SelectKind> | undefined, draw: string): boolean =>
	attributes === undefined || attributes[selectKindOf(draw)]

/**
 * As finely as a pointer can say anything, at this zoom and on this screen: a power of
 * ten, so that it reads well, no coarser than one pixel of it.
 */
export function dragStep(zoom: number, pixelRatio: number): number {
	return 10 ** Math.floor(Math.log10(1 / (zoom * pixelRatio)))
}

const FINEST = 0.01

export function roundedTo(n: number, step: number): number {
	if (step >= 1) return Math.round(n / step) * step
	return Number(n.toFixed(Math.round(-Math.log10(step))))
}

/** `value`, with every number in it no finer than `step`, in the data of a path as well. */
function roundedValue(value: unknown, step: number): unknown {
	if (typeof value === 'number') return roundedTo(value, step)
	if (Array.isArray(value)) return value.map(element => roundedValue(element, step))
	if (typeof value === 'string') {
		return value.replace(/-?\d+\.\d+(?:e-?\d+)?/g, n => String(roundedTo(Number(n), step)))
	}
	return value
}

/** What is to change, no finer than `step`. */
export const roundedChanges = (changes: readonly Change[], step: number): Change[] =>
	changes.map(change => ({ ...change, value: roundedValue(change.value, step) }))

const STYLE = 'style'

const isStyle = (ast: AST): ast is CallAST =>
	ast.kind === 'call' && print(ast.head) === STYLE

/** What a style says of `key`, however it is said. */
const saidIn = (style: CallAST, key: keyof Paint): AST | undefined => {
	const given = paintGiven(style)
	const record = given === undefined ? undefined : bare(given)
	return record?.kind === 'record' ? record.get(key) : undefined
}

/**
 * How to draw as `given` says, but for `part`. What it says by way of something else, as a paint
 * that is referred to or spread in, stays said that way, and only what comes out differently is
 * said over it.
 */
function paintOver(given: AST, old: Paint, part: Partial<Paint>): RecordAST {
	const record = bare(given)
	const fields: Array<RecordAST['fields'][number]> = record.kind === 'record' ? [...record.fields] : [new SpreadAST(given)]
	for (const key of PAINT_KEYS) {
		if (part[key] === undefined) continue
		const value = toAst(part[key], null)
		const where = (is: (field: RecordAST['fields'][number]) => boolean): number =>
			fields.reduce((last, field, i) => (is(field) ? i : last), -1)
		const lastSpread = where(field => field instanceof SpreadAST)
		const at = where(field => !(field instanceof SpreadAST) && field[0] === key)
		if (at > lastSpread) fields[at] = [key, value]
		else if (print(value) !== print(toAst(old[key], null))) fields.push([key, value])
	}
	return new RecordAST(fields)
}

/**
 * `path`, drawn as the bindings at `rows` are put together: each part of how as the one in
 * front has it, or else the next one behind that says anything of it. What is only as it would
 * be anyway says nothing, so a fill in front goes with a line behind it.
 */
export function withPaintOfRows(root: Program, env: Env, rows: readonly string[], path: AST): AST {
	const styles = layersOf(root)
		.filter(name => rows.includes(`binding:${name}`))
		.map(name => rowAt(root, env, `binding:${name}`)?.node)
		.flatMap(node => (node && isStyle(bare(node)) ? [bare(node) as CallAST] : []))
	const said = (key: keyof Paint): AST | undefined => {
		const nothing = print(toAst(NO_PAINT[key], null))
		return styles.map(style => saidIn(style, key)).find(ast => ast && print(ast) !== nothing)
	}
	const styled = styleOf(path, Object.fromEntries(PAINT_KEYS.map(key => [key, said(key)])))
	return styled.args.length > 1 ? styled : path
}

/** How the row at `row` is drawn, if it draws anything, or would if it were not hidden. */
export function paintAt(root: AST, env: Env, row: string): Paint | null {
	const atRow = (s: Shape): boolean => s.row === row
	const shape =
		shapesAtRow(drawnIn(root, env)).get(row)?.find(({ draw }) => !NOT_SHAPES.has(draw)) ??
		hiddenShapesOf(root, env, [row]).find(atRow)
	return shape === undefined ? null : (shape.paint ?? NO_PAINT)
}

/**
 * The rows that what is said of how `row` is drawn goes to: itself, or for a group, which is
 * not drawn as anything of its own, what is drawn in it, hidden or not.
 */
export function rowsPaintedBy(root: AST, env: Env, row: string): string[] {
	if (!holdsRows(root, env, row)) return [row]
	const inside = [...sceneOf(root, env), ...hiddenShapesOf(root, env, [row])]
	return [...new Set(inside.map(shape => shape.row).filter(other => other.startsWith(`${row}/`)))]
}

/** The row to inspect for what the row at `row` is, past the style it is only given. */
export function paintedRow(root: AST, env: Env, row: string): string {
	const node = rowAt(root, env, row)?.node
	return node && isStyle(bare(node)) ? `${row}/arg0` : row
}

/**
 * `root`, with the row at `row` drawn differently, being wrapped in a style if it is not
 * in one, and let out of it once there is nothing to it.
 */
export function withPaint(root: AST, env: Env, row: string, part: Partial<Paint>): AST {
	const reached = reach(root, env, row)
	const last = reached?.chain.at(-1)
	if (!reached || !last) return root
	const node = bare(last.ast)
	const styled = isStyle(node)
	const path = styled ? node.args[0]! : node
	const old = paintAt(root, env, row) ?? NO_PAINT
	const arg = (key: keyof Paint): AST | undefined =>
		part[key] !== undefined ? toAst(part[key], null) : styled ? saidIn(node, key) : undefined
	const nothing = { ...old, ...part }
	if (nothing.fill === 'none' && nothing.stroke === 'none') {
		return styled ? (withoutCall(root, env, node) ?? root) : root
	}
	// A record that says all of it itself is written over. One that takes any of it from elsewhere is said over.
	const given = styled ? paintGiven(node) : undefined
	const record = given === undefined ? undefined : bare(given)
	const own = record === undefined || (record.kind === 'record' && !record.fields.some(field => field instanceof SpreadAST))
	const next = own
		? styleOf(path, Object.fromEntries(PAINT_KEYS.map(key => [key, arg(key)])))
		: new CallAST(parse(STYLE), [path, paintOver(given!, old, part)])
	const kept = last.ast.kind === 'meta' ? new MetaAST(last.ast.metadata, next) : next
	const edited = withParent(reached.chain, last.replace(kept))
	// What is in a style already stays where it is, with or without being said more of.
	return styled ? edited : withPathsInto(edited, env, next)
}

/**
 * `after`, with the row at `row` let out of its style if what it has become is nothing a style
 * takes, as places scattered in a path are not: what was right in `before` is not left wrong.
 */
export function withoutUnfitStyle(before: AST, after: AST, env: Env, row: string): AST {
	const node = rowAt(after, env, row)?.node
	if (node === undefined || !isStyle(bare(node)) || errorsIn(after, env) <= errorsIn(before, env)) return after
	const bared = withoutCall(after, env, bare(node) as CallAST)
	return bared !== null && errorsIn(bared, env) <= errorsIn(before, env) ? bared : after
}

/**
 * The rows of what comes out differently in `after`, whatever it is that does it: what
 * refers to what changed goes with it, so that where it was is no longer anywhere.
 */
export function rowsChanged(before: AST, after: AST, env: Env): Set<string> {
	const drawnBy = (root: AST): Map<string, string> => {
		const drawn = new Map<string, string>()
		for (const { row, value } of sceneOf(root, env)) {
			drawn.set(row, (drawn.get(row) ?? '') + JSON.stringify(value))
		}
		return drawn
	}
	const was = drawnBy(before)
	return new Set([...drawnBy(after)].flatMap(([row, now]) => (was.get(row) === now ? [] : [row])))
}

/** A place on a canvas to snap to, and the row that says where it is, if one does. */
export interface SnapPoint {
	readonly at: Vec
	readonly target: string | null
	/** What it is on what it is on, to say so, if it is called anything. */
	readonly label: string
	/** How it is worked out from the program, if no one row says where it is. */
	readonly code?: Place
	/** It is a line, from `at` to here, that snaps anywhere along it. */
	readonly to?: Vec
	/** The line goes on past both ends: it is the whole straight line through `at` and `to`. */
	readonly endless?: true
	/** What was snapped to along, with `at` being where on it. */
	readonly line?: readonly [Vec, Vec]
	/** It is where that line would go, if it went on. */
	readonly beyond?: boolean
	/** The two ends of a line, as places, for a place on it to be worked out from them. */
	readonly ends?: { readonly from: Place; readonly to: Place }
	/** The row that is this line itself, as a guide line is, for where it crosses another to refer to it. */
	readonly lineRow?: string
	/**
	 * The one place a level or upright line goes through, without end, as an axis goes through its
	 * origin: what is on it is lined up with that place, and goes on being so.
	 */
	readonly through?: Place
	/**
	 * The row of a straight path that is all of this line, as a line primitive is, for where it
	 * would cross another, going on, to refer to it with `line.along`.
	 */
	readonly pathRow?: string
	/**
	 * It goes on past its ends without being asked to, as a line primitive does, and an edge that
	 * has been snapped to while dragging does from then on.
	 */
	readonly goesOn?: true
	/** The lines it is where they cross, from end to end, for them to be shown going on to it. */
	readonly crossed?: readonly (readonly [Vec, Vec])[]
	/** It is only being lined up with the place it goes from, anywhere along it, across or down. */
	readonly linesUp?: true
	/** All of the line is drawn, as a line primitive and an axis are, and not only from `at` to `to`. */
	readonly drawnWhole?: true
	/** The two lines it is where they cross, for it to be in view only where both of them are. */
	readonly between?: readonly [SnapPoint, SnapPoint]
	/**
	 * It is what a shape is about, rather than a place on its edge: its center, an origin, or a point
	 * that is a row of its own. It is lined up with, across and down, without being gone over first.
	 */
	readonly main?: true
}

/** What a place that a shape is about is called, whatever the shape: what is lined up with at once. */
const MAIN_PLACES: ReadonlySet<string> = new Set(['center', 'origin'])

/** How far apart two places on what is drawn can be, and be taken for the same place. */
const SAME_END = 1e-6

/** Where `snap` is, as code: the row that it is, or how it is worked out. */
export const placeOfSnap = (snap: SnapPoint): Place | null =>
	snap.code ?? (snap.target === null ? null : pointAt(snap.target))

/** Whether `snap` is a place on the row at `row`, by what it is worked out from. */
export const isPlaceOf = (snap: SnapPoint, row: string): boolean => {
	const paths = snap.target !== null ? [snap.target] : [...(snap.code?.parts.values() ?? [])]
	return paths.some(path => path === row || path.startsWith(`${row}/`))
}

/** Everywhere on what is drawn that something can snap to. */
export function snapPointsOf(
	root: AST,
	env: Env,
	shapes: readonly Shape[],
	except: ReadonlySet<string> = new Set()
): SnapPoint[] {
	const byRow = [...new Set(shapes.map(({ row }) => row))].map(row => ({
		row,
		points: except.has(row) ? [] : snapPointsOfRow(root, env, shapes, row),
	}))
	const points = byRow.flatMap(({ points }) => points)
	return [...points, ...crossingsOf(byRow, points)]
}

/** Everywhere on the row at `row` that something can snap to. */
function snapPointsOfRow(root: AST, env: Env, shapes: readonly Shape[], row: string): SnapPoint[] {
	return [...snapPointsOfCloud(root, env, shapes, row), ...snapPointsOfGrip(root, env, shapes, row)]
}

/**
 * Each place of a point cloud, which is a place to snap to as a point by itself is: it is said by
 * which of them it is, as `(scatter1 3)`, there being nothing written that is only that one.
 */
function snapPointsOfCloud(root: AST, env: Env, shapes: readonly Shape[], row: string): SnapPoint[] {
	const drawn = shapes.filter(shape => shape.row === row)
	if (drawn.length === 0 || drawn.some(({ draw }) => draw !== 'point')) return []
	const found = rowAt(root, env, row)
	const value = found && evaluate(readByName(found.node), found.env).value
	// A point by itself is two numbers, and a cloud is as many places as are drawn of it.
	if (!Array.isArray(value) || value.length !== drawn.length || !value.every(Array.isArray)) return []
	// Only where it is in the coordinates of what is drawn can it be said, as what is in a matrix is not.
	const said = found!.transform.join() === IDENTITY.join()
	// What comes first is drawn last, so they are in the order they are in the other way round.
	return value.map((_, i): SnapPoint => {
		const name = `__cloud${i}`
		return {
			at: drawn[drawn.length - 1 - i]!.value as Vec,
			label: 'point',
			target: null,
			...(said ? { code: { ast: new CallAST(new SymAST(name), [lit(i)]), parts: new Map([[name, row]]) } } : {}),
		}
	})
}

function snapPointsOfGrip(root: AST, env: Env, shapes: readonly Shape[], row: string): SnapPoint[] {
	{
		const grip = gripAt(root, env, row)
		// In the coordinates of what is drawn, as a row inside a matrix is not.
		if (grip === null || grip.transform.join() !== IDENTITY.join()) return []
		const inside = grip.within === undefined ? row : `${row}/${grip.within}`
		const isLine = shapes.some(shape => shape.row === row && shape.draw === 'line')
		const isAxes = shapes.some(shape => shape.row === row && shape.draw === 'axes')
		// A point that is a row of its own is put there to go by, as the center of a shape is.
		const isPoint = shapes.some(shape => shape.row === row && shape.draw === 'point')
		const main = (label: string) => (isPoint || MAIN_PLACES.has(label) ? { main: true as const } : {})
		// A path that is one straight piece, from its start to its end, and nothing else.
		const segment = shapes.flatMap(shape => {
			if (shape.row !== row || shape.draw !== 'path') return []
			const [curve, ...others] = (shape.value as { curves?: readonly { closed: boolean; vertices: readonly { point: Vec; command: string }[] }[] } | null)?.curves ?? []
			if (curve === undefined || others.length > 0 || curve.closed || curve.vertices.length !== 2) return []
			return curve.vertices[1]!.command === 'L' ? [curve.vertices.map(({ point }) => point)] : []
		})
		const isSegmentOf = (from: Vec, to: Vec): boolean =>
			segment.length === 1 &&
			Math.hypot(segment[0]![0]![0] - from[0], segment[0]![0]![1] - from[1]) <= SAME_END &&
			Math.hypot(segment[0]![1]![0] - to[0], segment[0]![1]![1] - to[1]) <= SAME_END
		// What is there only to turn or count by, or to press, is no place on what is drawn.
		const handles: SnapPoint[] = grip.handles.flatMap(({ at, place, name, code, kind }) =>
			at === undefined || kind === 'button' || (place === undefined && code === undefined && name === undefined)
				? []
				: [
						{
							at,
							...(code === undefined ? {} : { code: placeOf(code, inside) }),
							label: name ?? '',
							target:
								place === 'self'
									? inside
									: place === undefined
										? null
										: writtenPlace(root, env, inside, place),
							...main(name ?? ''),
						},
					]
		)
		const points: SnapPoint[] = [
			...handles,
			...(grip.snaps?.points ?? []).map(({ at, name, code }) => ({
				at,
				...(code === undefined ? {} : { code: placeOf(code, inside) }),
				label: name,
				target: null,
				...main(name),
			})),
		]
		// The ends of a line are places on it already, if they are anything that can be referred to.
		const endAt = (at: Vec): Place | null => {
			for (const point of points) {
				if (Math.hypot(point.at[0] - at[0], point.at[1] - at[1]) > SAME_END) continue
				const place = placeOfSnap(point)
				if (place !== null) return place
			}
			return null
		}
		return [
			...points,
			...(grip.snaps?.lines ?? []).map(({ from, to, name, endless }) => {
				const [start, end] = [endAt(from), endAt(to)]
				return {
					at: from,
					to,
					label: name,
					target: null,
					...(endless === undefined ? {} : { endless }),
					...(start === null || end === null ? {} : { ends: { from: start, to: end } }),
					...(endless && start !== null && end === null && (from[0] === to[0]) !== (from[1] === to[1]) ? { through: start } : {}),
					...(isLine && endless ? { lineRow: inside } : {}),
					...((isLine || isAxes) && endless ? { drawnWhole: true as const } : {}),
					...(!isLine && isSegmentOf(from, to) ? { pathRow: inside, goesOn: true as const } : {}),
				}
			}),
		]
	}
}

/**
 * Where the lines among `points` cross, one row's with another's, as places: each refers to
 * both lines, so that it goes on being where they cross as they move. A line only crosses between
 * its ends, unless it is endless, and a crossing that is a place already, as a corner is, is not one more.
 */
function crossingsOf(byRow: readonly { row: string; points: readonly SnapPoint[] }[], points: readonly SnapPoint[]): SnapPoint[] {
	const lines = byRow.flatMap(({ row, points }) => points.flatMap(point => (point.to === undefined ? [] : [{ row, point }])))
	const near = (a: Vec, b: Vec): boolean => Math.hypot(a[0] - b[0], a[1] - b[1]) <= SAME_END
	const crossings: SnapPoint[] = []
	for (const [i, a] of lines.entries()) {
		for (const b of lines.slice(i + 1)) {
			if (a.row === b.row) continue
			const crossing = crossingOf(a.point, b.point)
			if (crossing === null) continue
			const { at, beyond } = crossing
			if (points.some(point => point.to === undefined && near(point.at, at)) || crossings.some(had => near(had.at, at))) continue
			const code = crossingCodeOf(a.point, b.point)
			if (beyond && code === null) continue
			const crossed = [[a.point.at, a.point.to!], [b.point.at, b.point.to!]] as const
			const between = [a.point, b.point] as const
			crossings.push({ at, label: 'intersection', target: null, between, ...(beyond ? { beyond, crossed } : {}), ...(code === null ? {} : { code }) })
		}
	}
	return crossings
}

/** Whether the line from `from` to `to` goes through the box from `min` to `max`: between its ends, or anywhere along it if `whole`. */
function goesThrough(from: Vec, to: Vec, min: Vec, max: Vec, whole: boolean): boolean {
	let [first, last] = whole ? [-Infinity, Infinity] : [0, 1]
	for (const axis of [0, 1] as const) {
		const by = to[axis] - from[axis]
		if (by === 0) {
			if (from[axis] < min[axis] || from[axis] > max[axis]) return false
			continue
		}
		const [a, b] = [(min[axis] - from[axis]) / by, (max[axis] - from[axis]) / by]
		first = Math.max(first, Math.min(a, b))
		last = Math.min(last, Math.max(a, b))
	}
	return first <= last
}

/**
 * Of `points`, what is in view, which is between the two corners of `seen`: a place that is there,
 * a line that goes through there between its ends, or anywhere along it where all of it is drawn,
 * and where two lines cross there, both of them being in view. What is out of view is not snapped
 * to, nor lined up with, as there is no seeing what it is that something has gone to.
 */
export function snapsInView(points: readonly SnapPoint[], seen: readonly [Vec, Vec]): SnapPoint[] {
	const min: Vec = [Math.min(seen[0][0], seen[1][0]), Math.min(seen[0][1], seen[1][1])]
	const max: Vec = [Math.max(seen[0][0], seen[1][0]), Math.max(seen[0][1], seen[1][1])]
	const inView = (point: SnapPoint): boolean =>
		point.to === undefined
			? goesThrough(point.at, point.at, min, max, false) && (point.between === undefined || point.between.every(inView))
			: goesThrough(point.at, point.to, min, max, point.drawnWhole === true)
	return points.filter(inView)
}

/** Whether two snaps are the same line, from the same place to the same place. */
const sameLine = (a: SnapPoint, b: SnapPoint): boolean =>
	b.to !== undefined &&
	a.to !== undefined &&
	Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) <= SAME_END &&
	Math.hypot(a.to[0] - b.to[0], a.to[1] - b.to[1]) <= SAME_END

/** Of `points`, the line that `snap`, somewhere along a line, is on, if it is one of them. */
export const lineSnappedTo = (points: readonly SnapPoint[], snap: SnapPoint): SnapPoint | null => {
	const line = snap.line
	if (line === undefined) return null
	return points.find(point => point.to !== undefined && sameLine(point, { at: line[0], to: line[1], label: '', target: null })) ?? null
}

/** Whether two snaps are the same place, and neither of them a line. */
const samePlace = (a: SnapPoint, b: SnapPoint): boolean =>
	a.to === undefined && b.to === undefined && Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) <= SAME_END

/** No more than this many are gone by at once, of what has been gone over: the oldest is let go of. */
const MOST_ACQUIRED = 4

/**
 * What is less to go by than a place or a line is where it is: a line going on past its ends, and
 * being lined up with a place on an edge, across or down. Of `points`, what `snap`, snapped to among
 * them, says is to be gone by in those ways from then on: the line it is along, if that does not
 * go on anyway, or the place it is, if that is not lined up with anyway. Null if it is neither.
 */
export function acquirable(points: readonly SnapPoint[], snap: SnapPoint | null): SnapPoint | null {
	if (snap === null) return null
	const line = lineSnappedTo(points, snap)
	if (line !== null) return line.endless !== true && line.goesOn !== true && snap.beyond !== true ? line : null
	if (snap.to !== undefined || snap.line !== undefined || snap.beyond === true || snap.main === true || placeOfSnap(snap) === null) return null
	return points.find(point => samePlace(point, snap)) ?? null
}

/**
 * What `at` is over, of `points`, within `tolerance`, to be gone by from then on: a place on an
 * edge, and the edge it is over between its ends, which a place in the middle of one is on as much
 * as anywhere else along it is. A corner is where two edges end, and is over neither of them.
 */
export function acquirableAt(points: readonly SnapPoint[], at: Vec, tolerance: number): SnapPoint[] {
	const place = acquirable(points, nearestSnap(points.filter(point => point.to === undefined), at, tolerance))
	const line = acquirable(points, nearestSnap(points.filter(point => point.to !== undefined), at, tolerance))
	const near = (a: Vec, b: Vec): boolean => Math.hypot(a[0] - b[0], a[1] - b[1]) <= SAME_END
	const ends = line !== null && place !== null && (near(place.at, line.at) || near(place.at, line.to!))
	return [...(place === null ? [] : [place]), ...(line === null || ends ? [] : [line])]
}

/** `acquired` with `one` the latest of it, once, and no more of it than there is room for. */
export function withOneAcquired(acquired: readonly SnapPoint[], one: SnapPoint | null): readonly SnapPoint[] {
	if (one === null) return acquired
	const same = (other: SnapPoint): boolean => (one.to === undefined ? samePlace(one, other) : sameLine(one, other))
	// What is the latest already is as it was, for nothing to be told of it again.
	const last = acquired.at(-1)
	if (last !== undefined && same(last)) return acquired
	return [...acquired.filter(other => !same(other)), one].slice(-MOST_ACQUIRED)
}

/**
 * `points`, with the lines among them that are `acquired` going on past their ends, as a line
 * primitive does, and with where they would cross the others, going on, as places: what has been
 * gone over is more to go by from then on, and only that, for there not to be too much to snap to
 * at once.
 */
export function withAcquired(points: readonly SnapPoint[], acquired: readonly SnapPoint[]): SnapPoint[] {
	if (acquired.length === 0) return points as SnapPoint[]
	const isAcquired = (point: SnapPoint): boolean => acquired.some(line => sameLine(line, point))
	const extended = points.map(point =>
		point.to !== undefined && point.goesOn !== true && point.endless !== true && isAcquired(point) ? { ...point, goesOn: true as const } : point
	)
	const near = (a: Vec, b: Vec): boolean => Math.hypot(a[0] - b[0], a[1] - b[1]) <= SAME_END
	const lines = extended.filter(point => point.to !== undefined)
	const crossings: SnapPoint[] = []
	for (const a of lines.filter(isAcquired)) {
		for (const b of lines) {
			if (sameLine(a, b)) continue
			const crossing = crossingOf(a, b)
			if (crossing === null || !crossing.beyond) continue
			const { at } = crossing
			if ([...extended, ...crossings].some(point => point.to === undefined && near(point.at, at))) continue
			const code = crossingCodeOf(a, b)
			if (code === null) continue
			const crossed = [[a.at, a.to!], [b.at, b.to!]] as const
			crossings.push({ at, label: 'intersection', target: null, beyond: true, crossed, code })
		}
	}
	return [...extended, ...crossings]
}

/**
 * Where two lines cross, if they do where each of them is: anywhere along one that goes on
 * without end, as the sides of a rect and the axes of a circle do, so that where two of those
 * would meet is a place to snap to, as much as where they are.
 */
function crossingOf(a: SnapPoint, b: SnapPoint): { at: Vec; beyond: boolean } | null {
	const [p, q] = [a.at, b.at]
	const u: Vec = [a.to![0] - p[0], a.to![1] - p[1]]
	const v: Vec = [b.to![0] - q[0], b.to![1] - q[1]]
	const across = u[0] * v[1] - u[1] * v[0]
	if (Math.abs(across) < 1e-9) return null
	const t = ((q[0] - p[0]) * v[1] - (q[1] - p[1]) * v[0]) / across
	const s = ((q[0] - p[0]) * u[1] - (q[1] - p[1]) * u[0]) / across
	const on = (along: number, { endless }: SnapPoint): boolean => endless === true || (along >= -1e-9 && along <= 1 + 1e-9)
	// Where they would cross if they went on, which only a line that can go on as itself does:
	// each that is not there being one that goes on.
	const goesOn = ({ endless, goesOn }: SnapPoint): boolean => endless === true || goesOn === true
	if ((!on(t, a) && !goesOn(a)) || (!on(s, b) && !goesOn(b))) return null
	const beyond = !(on(t, a) && on(s, b))
	return { at: [p[0] + u[0] * t, p[1] + u[1] * t], beyond }
}

/** The crossing of two lines as code, if each line is a row of its own or goes between places. */
/**
 * `place` as the point it is the across and down of, if it is that: `[a b]`, where `a` is `p/0` and
 * `b` is `p/1`, is `p`. A line's end that is itself a reference, as a corner of something else, can
 * only be referred to as a whole, there being nothing written out there to go in to.
 */
function wholePoint(place: Place, which: string): Place {
	const written = place.ast.kind === 'meta' ? place.ast.expr : place.ast
	if (written.kind !== 'vec' || written.elements.length !== 2) return place
	const [across, down] = written.elements.map(element => (element.kind === 'sym' ? place.parts.get(element.name) : undefined))
	if (across === undefined || down === undefined || !across.endsWith('/0') || !down.endsWith('/1')) return place
	const point = across.slice(0, -2)
	if (down.slice(0, -2) !== point) return place
	const name = `__end${which}`
	return { ast: new SymAST(name), parts: new Map([[name, point]]) }
}

/**
 * The line that `point`, a line to snap to, goes along, as code: the row that is it, the path it
 * is all of, the place a level or upright line goes through, or its two ends. Null if nothing says so.
 */
export function lineCodeOf(point: SnapPoint, which = ''): Place | null {
	const { lineRow, pathRow, ends, through } = point
	if (lineRow !== undefined) {
		const name = `__line${which}`
		return { ast: new SymAST(name), parts: new Map([[name, lineRow]]) }
	}
	// A line primitive whose ends cannot be referred to is the line it goes along, both ways.
	if (ends === undefined && pathRow !== undefined) {
		const name = `__path${which}`
		return { ast: new CallAST(parse('line.along'), [new SymAST(name)]), parts: new Map([[name, pathRow]]) }
	}
	// A level or upright line through one place is the horizontal or the vertical line through it.
	if (ends === undefined && through !== undefined) {
		const at = wholePoint(through, `${which}0`)
		const level = point.at[1] === point.to![1]
		return { ast: new CallAST(parse(level ? 'line.horizontal' : 'line.vertical'), [at.ast]), parts: at.parts }
	}
	if (ends === undefined) return null
	const [from, to] = [wholePoint(ends.from, `${which}0`), wholePoint(ends.to, `${which}1`)]
	return {
		ast: new CallAST(parse('line.fromPoints'), [from.ast, to.ast]),
		parts: new Map([...from.parts, ...to.parts]),
	}
}

function crossingCodeOf(a: SnapPoint, b: SnapPoint): Place | null {
	const [first, second] = [lineCodeOf(a, 'A'), lineCodeOf(b, 'B')]
	if (first === null || second === null) return null
	return {
		ast: new CallAST(parse('line.intersection'), [first.ast, second.ast]),
		parts: new Map([...first.parts, ...second.parts]),
	}
}

/**
 * What `at` can line up by, with a place: straight across from it, and straight down. Each goes
 * as far as `at` does, to be shown going from that place to where it has got.
 */
export const axesThrough = (place: Vec, at: Vec, code: Place | null = null): SnapPoint[] => {
	// Going by the place, lined up with it: across, being as high, and down, being as far along.
	const by = code === null ? {} : { ends: { from: code, to: code }, endless: true as const, linesUp: true as const }
	return [
		{ at: place, to: [at[0], place[1]], label: 'horizontal', target: null, ...by },
		{ at: place, to: [place[0], at[1]], label: 'vertical', target: null, ...by },
	]
}

/** How the place `at` on the row at `row` is said, as code to refer to it by, if it is one of its places. */
/**
 * Where what goes across one place meets what goes down another, as a place: as high as `across`
 * and as far along as `down`, referring to each of them for that, where both are written out as
 * their two numbers.
 */
export function axesCrossing(
	across: { readonly at: Vec; readonly code: Place | null },
	down: { readonly at: Vec; readonly code: Place | null }
): SnapPoint {
	const at: Vec = [down.at[0], across.at[1]]
	// Each of a place's two numbers, as what refers to it: of a point that is only referred to as a
	// whole, as one cast to a point is, they are its first and last.
	const parts = (place: Place | null, which: string): Place | null => {
		if (place === null) return null
		const bare = place.ast.kind === 'meta' ? place.ast.expr : place.ast
		const whole = (name: string, row: string): Place => {
			const of = (fn: string) => new CallAST(new SymAST(fn), [new SymAST(name)])
			return { ast: new VecAST([of('first'), of('last')]), parts: new Map([[name, row]]) }
		}
		if (bare.kind === 'sym') {
			const row = place.parts.get(bare.name)
			return row === undefined ? null : whole(bare.name, row)
		}
		if (bare.kind !== 'vec' || bare.elements.length !== 2) return null
		// The two numbers of a row that is a point, which cannot be gone into, are its first and last.
		const [x, y] = bare.elements.map(element => (element.kind === 'sym' ? place.parts.get(element.name) : undefined))
		const row = x?.slice(0, -2)
		if (row !== undefined && x!.endsWith('/0') && y === `${row}/1` && !row.includes('/')) return whole(`__whole${which}`, row)
		return place
	}
	const [a, d] = [parts(across.code, 'Across'), parts(down.code, 'Down')]
	const [[, ay] = [], [dx] = []] = [a === null ? [] : partsOf(a) ?? [], d === null ? [] : partsOf(d) ?? []]
	const code =
		ay === undefined || dx === undefined
			? undefined
			: { ast: new VecAST([dx, ay]), parts: new Map([...a!.parts, ...d!.parts]) }
	// Both are shown, going on, to say where it is.
	const crossed = [[across.at, at], [down.at, at]] as const
	return { at, label: 'intersection', target: null, crossed, ...(code === undefined ? {} : { code }) }
}

/**
 * What `at` lines up with, among the places in `points` that can be referred to: down from the one
 * nearest it across, across from the one nearest it down, within `tolerance`, and where those two
 * meet. Only the nearest each way, for there not to be a line through every place there is, and
 * only with what a shape is about, as its center is: a place on its edge is lined up with once it
 * is one of `acquired`, having been gone over, or with `every`, which is all of them.
 */
export function alignmentsNear(
	points: readonly SnapPoint[],
	at: Vec,
	tolerance: number,
	acquired: readonly SnapPoint[] = [],
	every = false
): SnapPoint[] {
	const goneBy = (point: SnapPoint): boolean => every || point.main === true || acquired.some(other => samePlace(other, point))
	const places = points.filter(point => point.to === undefined && point.beyond !== true && placeOfSnap(point) !== null && goneBy(point))
	const nearest = (axis: 0 | 1): SnapPoint | null => {
		let best: SnapPoint | null = null
		let away = tolerance
		for (const point of places) {
			const distance = Math.abs(point.at[axis] - at[axis])
			// What is near both ways is a place to snap to as it is.
			if (distance < away && Math.abs(point.at[axis === 0 ? 1 : 0] - at[axis === 0 ? 1 : 0]) > tolerance) [best, away] = [point, distance]
		}
		return best
	}
	const [down, across] = [nearest(0), nearest(1)]
	const of = (point: SnapPoint) => ({ at: point.at, code: placeOfSnap(point) })
	const line = (point: SnapPoint, label: 'vertical' | 'horizontal') => axesThrough(point.at, at, placeOfSnap(point)).filter(axis => axis.label === label)
	return [
		...(down === null ? [] : line(down, 'vertical')),
		...(across === null ? [] : line(across, 'horizontal')),
		...(down !== null && across !== null && down !== across ? [axesCrossing(of(across), of(down))] : []),
	]
}

export function placeOnRow(root: AST, env: Env, row: string, at: Vec): Place | null {
	for (const point of snapPointsOf(root, env, sceneOf(root, env).filter(shape => shape.row === row))) {
		if (point.to !== undefined || Math.hypot(point.at[0] - at[0], point.at[1] - at[1]) > SAME_END) continue
		const place = placeOfSnap(point)
		if (place !== null) return place
	}
	return null
}

/** The nearest place to `at` along a line, from `from` to `to`. */
function along(from: Vec, to: Vec, at: Vec): { at: Vec; beyond: boolean; t: number } {
	const [dx, dy] = [to[0] - from[0], to[1] - from[1]]
	const length = dx * dx + dy * dy
	const t = length === 0 ? 0 : ((at[0] - from[0]) * dx + (at[1] - from[1]) * dy) / length
	return { at: [from[0] + dx * t, from[1] + dy * t], beyond: length !== 0 && (t < 0 || t > 1), t }
}

/**
 * The nearest of `points` to `at`, within `tolerance`, one with a row before one without. Where a
 * line would go if it went on counts only with `beyond`, as that is most often not meant, but for
 * a line primitive, which is only a piece of a line, drawn.
 */
export function nearestSnap(
	points: readonly SnapPoint[],
	at: Vec,
	tolerance: number,
	beyond = false
): SnapPoint | null {
	let best: SnapPoint | null = null
	let bestDistance = tolerance
	// Where lines would cross if they went on is a place as well, though not before one that is there.
	for (const point of [...points.filter(({ beyond }) => beyond !== true), ...points.filter(({ beyond }) => beyond === true)]) {
		if (point.to !== undefined) continue
		const distance = Math.hypot(point.at[0] - at[0], point.at[1] - at[1])
		if (distance < bestDistance || (distance === bestDistance && best?.target === null)) {
			best = point
			bestDistance = distance
		}
	}
	if (best !== null) return best
	// Only with no place in reach, as a place is more of a place than a line is, and a
	// line more than where it would go if it went on.
	// A line primitive goes on past its ends anyway, being only a piece of a line drawn.
	for (const onward of [false, true]) {
		for (const point of points) {
			if (point.to === undefined || (onward && !beyond && point.goesOn !== true)) continue
			const on = alongSnapped({ ...point, line: [point.at, point.to] }, at, tolerance)!
			if ((on.beyond ?? false) !== onward) continue
			const distance = Math.hypot(on.at[0] - at[0], on.at[1] - at[1])
			if (distance < bestDistance) {
				best = on
				bestDistance = distance
			}
		}
		if (best !== null) return best
	}
	return null
}

/**
 * The line among `points` nearest `at`, within `tolerance`, that can be referred to as a whole
 * line, as one is asked for: marked as all of it, with its code. A line that does not go on
 * is only near where it is.
 */
export function lineNear(points: readonly SnapPoint[], at: Vec, tolerance: number): SnapPoint | null {
	let best: SnapPoint | null = null
	let bestDistance = tolerance
	for (const point of points) {
		if (point.to === undefined) continue
		const code = lineCodeOf(point)
		if (code === null) continue
		const { at: on, beyond } = along(point.at, point.to, at)
		if (beyond && point.endless !== true && point.goesOn !== true) continue
		const distance = Math.hypot(on[0] - at[0], on[1] - at[1])
		if (distance >= bestDistance) continue
		const line: [Vec, Vec] = [point.at, point.to]
		best = { at: on, target: null, label: point.label, code, line, endless: true }
		bestDistance = distance
	}
	return best
}

/**
 * What was snapped to along a line, somewhere else along it, nearest `at`: as it is for what can
 * only go one way, which can get to the line, and only where its way meets it. An endless line
 * has no beyond: all of it is as much the line as what is between the two places that say it.
 */
export function alongSnapped(snap: SnapPoint, at: Vec, tolerance: number): SnapPoint | null {
	if (snap.line === undefined) return null
	const [from, to] = snap.line
	const { at: on, beyond: past, t } = along(from, to, at)
	const { label, line, ends, endless } = snap
	const beyond = past && endless !== true
	// It goes on being a line that goes on, for what can only go one way to get to it past its ends.
	const extra = { ...(beyond ? { beyond } : {}), ...(endless === undefined ? {} : { endless }), ...(snap.goesOn === true ? { goesOn: true as const } : {}) }
	if (ends === undefined) {
		// A line of its own, with nothing to say where along it, is what is on it projected onto it.
		const projected =
			snap.lineRow !== undefined
				? projectedOnRow(snap.lineRow, from, to, on, tolerance)
				: snap.through !== undefined
					? inLineWith(snap.through, from[1] === to[1] ? 1 : 0, on, tolerance)
					: null
		return { ...(projected ?? { at: on, target: null }), label, line, ...extra }
	}
	// Where a level or upright line goes on past the places that say it, it is only lined up
	// with: one of where it is. Between them it is as much of the way along, endless or not.
	const level = from[1] === to[1] && from[0] !== to[0]
	const upright = from[0] === to[0] && from[1] !== to[1]
	const placed =
		(past || snap.linesUp) && (level || upright)
			? inLineWith(ends[t > 1 ? 'to' : 'from'], level ? 1 : 0, on, tolerance)
			: onLineBetween(ends, from, to, t, tolerance)
	return placed === null ? { at: on, target: null, label, line, ...extra } : { ...placed, label, line, ends, ...extra }
}

/**
 * The place on the line that is the row at `row` nearest `on`, as `line.project` works it out:
 * which goes on being as near it as the line moves. `on` is rounded no more than `tolerance`, and
 * where it is is where that comes to on the line, from `from` to `to`.
 */
function projectedOnRow(row: string, from: Vec, to: Vec, on: Vec, tolerance: number): { at: Vec; target: null; code: Place } {
	const digits = Math.max(0, Math.min(6, Math.ceil(-Math.log10(tolerance / 10))))
	const near: Vec = [Number(on[0].toFixed(digits)), Number(on[1].toFixed(digits))]
	const at = along(from, to, near).at
	const name = '__line'
	return {
		at,
		target: null,
		code: { ast: new CallAST(parse('line.project'), [new SymAST(name), new VecAST(near.map(n => new LitAST(n)))]), parts: new Map([[name, row]]) },
	}
}

/**
 * `on`, lined up with `end` along `axis`, 1 being across: referring to it for that, and only being
 * as far along as it is for the other, rounded no more than `tolerance` across.
 */
function inLineWith(end: Place, axis: 0 | 1, on: Vec, tolerance: number): { at: Vec; target: null; code: Place } | null {
	const parts = partsOf(end)
	if (parts === null) return null
	const free = axis === 1 ? 0 : 1
	const digits = Math.max(0, Math.min(6, Math.ceil(-Math.log10(tolerance / 10))))
	const along = Number(on[free].toFixed(digits))
	const at: Vec = axis === 1 ? [along, on[1]] : [on[0], along]
	const lined = parts[axis]
	const written = new LitAST(along)
	return { at, target: null, code: { ast: new VecAST(axis === 1 ? [written, lined] : [lined, written]), parts: end.parts } }
}

/**
 * The place `t` of the way along a line whose ends can be referred to, which goes on being
 * that much of the way along it as they move. It is rounded no more than `tolerance` across.
 */
function onLineBetween(
	ends: NonNullable<SnapPoint['ends']>,
	from: Vec,
	to: Vec,
	t: number,
	tolerance: number
): { at: Vec; target: null; code: Place } | null {
	const [a, b] = [partsOf(ends.from), partsOf(ends.to)]
	if (a === null || b === null) return null
	const length = Math.hypot(to[0] - from[0], to[1] - from[1])
	const digits = length === 0 ? 0 : Math.min(6, Math.max(2, Math.ceil(-Math.log10(tolerance / 10 / length))))
	const share = Number(t.toFixed(digits))
	// As `lerp` works it out, for it to come to exactly where it is said to be.
	const at: Vec = [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share]
	// The same part is the same code, for it to be seen to be, as both ends of a level edge are.
	const code = joined(ends.from, ends.to, (x, y) => new VecAST([between(x[0], y[0], share), between(x[1], y[1], share)]))
	return code === null ? null : { at, target: null, code }
}

/**
 * Two places as one, by `make` of what each is across and down, each part that both go by being
 * one name, as both ends of a level edge go by the same top.
 */
function joined(a: Place, b: Place, make: (a: readonly [AST, AST], b: readonly [AST, AST]) => AST): Place | null {
	const byPath = new Map<string, string>()
	const parts = new Map<string, string>()
	const renamed = (place: Place): AST => {
		const to = new Map<string, AST>()
		for (const [name, path] of place.parts) {
			const known = byPath.get(path) ?? name
			byPath.set(path, known)
			parts.set(known, path)
			to.set(name, new SymAST(known))
		}
		return substituted(place.ast, to)
	}
	const [x, y] = [partsOf({ ast: renamed(a), parts }), partsOf({ ast: renamed(b), parts })]
	return x === null || y === null ? null : { ast: make(x, y), parts }
}

/**
 * Of the places on what is being moved, those that it was taken by: for it lines up by a
 * place that was taken hold of, and anywhere else on it means nothing in particular.
 */
export const placesTakenBy = (
	own: readonly SnapPoint[],
	[x, y]: Vec,
	tolerance: number
): SnapPoint[] => own.filter(({ at }) => Math.hypot(at[0] - x, at[1] - y) <= tolerance)

/**
 * Where `snap` is, `by` short of it, by referring to it. Along an axis that it only has a number
 * for, as a place along a level or upright line does, that number is what is short of it. Where
 * `shortBy` names a row that is what it is short by, as a box's size is where its far corner was
 * drawn from the snap, it is short by that row, so that the far corner stays there as the box grows.
 */
function offsetFrom(
	snap: SnapPoint,
	by: Vec,
	step: number,
	shortBy: (axis: 0 | 1) => { readonly row: string; readonly half?: boolean } | null = () => null
): Place | null {
	const place = placeOfSnap(snap)
	const parts = place && partsOf(place)
	if (place === null || parts === null) return null
	const named = new Map(place.parts)
	const short = (part: AST, i: 0 | 1): AST => {
		const plain = bare(part)
		if (plain.kind === 'lit' && typeof plain.value === 'number') return new LitAST(roundedTo(plain.value - by[i], step))
		const whole = Math.abs(by[i]) < SAME_PLACE ? null : shortBy(i)
		if (whole === null) return less(part, new LitAST(roundedTo(by[i], step)))
		named.set(`__short${i}`, whole.row)
		const much = new SymAST(`__short${i}`)
		return less(part, whole.half ? new CallAST(new SymAST('/'), [much, new LitAST(2)]) : much)
	}
	return { ast: new VecAST([short(parts[0], 0), short(parts[1], 1)]), parts: named }
}

/**
 * The axes along which the code of a place says only a number: where it was, and nothing it goes
 * by, as a place along a level or upright line says nothing of how far along it is.
 */
function freeAxesOf(place: Place | null): Set<0 | 1> {
	const parts = place && partsOf(place)
	return new Set(parts === null ? [] : ([0, 1] as const).filter(i => bare(parts[i]).kind === 'lit'))
}

/**
 * `snap`, with its code keeping what the vector at `source` says along each axis the code is
 * free along, if that says anything: a start drawn along the top of one thing stays along it, as
 * the end is drawn to the side of another. The axes left are those the snap still says anything about.
 */
function keepingFreeAxes(root: AST, env: Env, source: string, snap: SnapPoint): { snap: SnapPoint; axes: readonly (0 | 1)[] } {
	const all: readonly (0 | 1)[] = [0, 1]
	const free = freeAxesOf(snap.code ?? null)
	if (snap.code === undefined || free.size === 0) return { snap, axes: all }
	const current = reach(root, env, source)?.chain.at(-1)?.ast
	const vector = current === undefined ? null : bare(current)
	if (vector?.kind !== 'vec' || vector.elements.length !== 2) return { snap, axes: all }
	const kept = all.filter(i => free.has(i) && bare(vector.elements[i]!).kind !== 'lit')
	if (kept.length === 0) return { snap, axes: all }
	const parts = partsOf(snap.code)!
	const ast = new VecAST(all.map(i => (kept.includes(i) ? vector.elements[i]! : parts[i])))
	return { snap: { ...snap, code: { ast, parts: snap.code.parts } }, axes: all.filter(i => !kept.includes(i)) }
}

/**
 * `drawn`, with where it starts referring to what it snapped to, which is then its origin,
 * or its center. An ellipse goes out from there. A rect's origin is its top left, and its
 * size is never less than nothing, so one drawn up or left of there is as far from that as it is big.
 */
export function drawnFrom(
	root: Program,
	env: Env,
	name: string,
	tool: ShapeTool,
	snap: SnapPoint,
	to: Vec,
	even: boolean,
	step = FINEST,
	fromCenter = false,
	shape: ShapeAttributes = SHAPE_ATTRIBUTES
): Program {
	const [dx, dy] = [to[0] - snap.at[0], to[1] - snap.at[1]]
	const fromCorner = tool === 'rect' || tool === 'roundRect' || tool === 'grid'
	// What is drawn out both ways does not start at what it snapped to, if it has an end.
	const elsewhere = fromCenter && (fromCorner || tool === 'capsule')
	const anchored = canRefer(snap) && !elsewhere && !(fromCorner && (dx < 0 || dy < 0))
	const next = drawn(root, name, tool, snap.at, to, even, step, anchored, fromCenter, shape)
	const source = `binding:${name}/arg0`
	if (!anchored) {
		// Its origin is not what it snapped to, but it is as far from that as it is big.
		if (!canRefer(snap) || !fromCorner) return next
		const reached = rowAt(next, env, `binding:${name}`)
		const call = reached && bare(reached.node)
		if (call?.kind !== 'call' || call.args[0] === undefined) return next
		const origin = evaluate(call.args[0], reached!.env).value as Vec
		// What it is short of the snap by is its own size, each way it was drawn back from there,
		// or half of it, drawn out from the middle: its size stays a number, and its origin goes by
		// the snap, so that what it is on carries it as it is rather than changing its shape.
		const square = print(call.head) === 'path.square'
		const code = offsetFrom(snap, [snap.at[0] - origin[0], snap.at[1] - origin[1]], step, axis => ({
			row: square ? `binding:${name}/arg1` : `binding:${name}/arg1/${axis}`,
			...(fromCenter ? { half: true } : {}),
		}))
		const offset = code && referred(next, env, source, { ...snap, target: null, code })
		return isProgram(offset) ? offset : next
	}
	const result = referred(next, env, source, snap)
	return isProgram(result) ? result : drawn(root, name, tool, snap.at, to, even, step, false, fromCenter, shape)
}

/** How much of the program cannot be worked out, row by row. */
const errorsIn = (root: AST, env: Env): number =>
	viewOf(root, env).slots.reduce(
		(count, { ast, env: rowEnv }) =>
			count +
			evaluate(readByName(ast), rowEnv).diagnostics.filter(({ level }) => level === 'error').length,
		0
	)

/** Whether it can be referred to, by anything that is somewhere it can be seen from. */
export const canRefer = (snap: SnapPoint): boolean => snap.target !== null || snap.code !== undefined

/** `root`, with what is at `source` referring to what `snap` is, one way or the other. */
function referred(root: AST, env: Env, source: string, snap: SnapPoint): AST | null {
	if (snap.target !== null) return referenceAt(root, env, source, snap.target)
	return snap.code === undefined ? null : writtenAt(root, env, source, snap.code.ast, snap.code.parts)
}

/**
 * `root` with what is at `source` referring to what `snap` is, as a place pulled onto it from a
 * row of an inspector does: null if it cannot, or if that comes back to itself.
 */
export function referredOnto(root: AST, env: Env, source: string, snap: SnapPoint): AST | null {
	const next = referred(root, env, source, snap)
	return next !== null && errorsIn(next, env) <= errorsIn(root, env) ? next : null
}

/** How far apart two places can be, and be the same one but for arithmetic. */
const SAME_PLACE = 1e-9

/**
 * `root`, with the argument at `place` of the row at `row` referring to what `snap` is
 * the place of. Null if it cannot, or if that would not come to where it is: something
 * that itself refers to this row, for one.
 */
/**
 * Where the place `place` of the call at `inside` is written: the argument at that index, or what
 * is in it, which is said by its name where the call says it so, as what can go unsaid often is.
 */
function writtenPlace(root: AST, env: Env, inside: string, place: ArgumentPlace): string {
	const [index, ...rest] = `${place}`.split('/')
	const within = rest.map(part => `/${part}`).join('')
	const found = rowAt(root, env, inside)
	const call = found && bare(found.node)
	if (!found || call?.kind !== 'call' || Number(index) < call.args.length) return `${inside}/arg${index}${within}`
	const name = callParameters(call, enterNode(call, found.env))?.names[Number(index)]
	return name !== undefined && call.kwargs?.has(name) ? `${inside}/kw:${name}${within}` : `${inside}/arg${index}${within}`
}

export function linked(
	root: AST,
	env: Env,
	row: string,
	place: ArgumentPlace,
	snap: SnapPoint
): AST | null {
	const within = gripAt(root, env, row)?.within
	const inside = within === undefined ? row : `${row}/${within}`
	const written = writtenPlace(root, env, inside, place)
	const kept = keepingFreeAxes(root, env, written, snap)
	const next = referred(root, env, written, kept.snap)
	if (next === null) return null
	// Going round in a circle comes to the default, which can be just where it was.
	if (errorsIn(next, env) > errorsIn(root, env)) return null
	const reached = gripAt(next, env, row)?.handles.find(handle => handle.place === place)?.at
	// As near as arithmetic comes: what goes round by a circle is not exact at its top.
	return reached !== undefined && kept.axes.every(i => Math.abs(reached[i] - snap.at[i]) < SAME_PLACE) ? next : null
}

/**
 * Where in the row at `row` its call is, and what moving it changes: the one argument that says
 * where it is, or else each of those that it goes through, as a circle through three places does.
 */
function callOfRow(
	root: AST,
	env: Env,
	row: string
): { inside: string; anchor: string | null; moving: readonly string[] } | null {
	const grip = gripAt(root, env, row)
	if (grip === null) return null
	const inside = grip.within === undefined ? row : `${row}/${grip.within}`
	const depth = grip.within === undefined ? 0 : grip.within.split('/').length
	const routes = (grip.move?.([1, 0]) ?? []).map(change => change.route.slice(depth))
	const moving = routes.every(route => route.length === 1) ? routes.map(route => `arg${route[0]}`) : []
	return { inside, anchor: moving.length === 1 ? moving[0]! : null, moving }
}

/**
 * `root`, with each of the places at `moving` in the call at `inside` as far from where `snap` is
 * as it is from `own`, so that all of it goes with that, as it is: what has no one place that says
 * where it is, as a circle through three has not, is moved by all of them together.
 */
function carriedOnto(root: AST, env: Env, inside: string, moving: readonly string[], own: Place, snap: SnapPoint): AST | null {
	const target = placeOfSnap(snap)
	const targetParts = target && partsOf(target)
	const at = rowAt(root, env, inside)?.env ?? env
	const from = whereIs(root, env, own, at)
	const numbers = numbersGiven(root, env, inside)
	if (target === null || targetParts === null || from === null) return null
	const offset = (part: AST, by: number): AST => {
		const rounded = Number(by.toPrecision(12))
		return by < 0 ? less(part, new LitAST(-rounded)) : simplified(new CallAST(new SymAST('+'), [part, new LitAST(rounded)]))
	}
	let next: AST | null = root
	for (const arg of moving) {
		const point = [0, 1].map(i => numbers.get(`${arg}/${i}`))
		if (point.some(n => n === undefined)) return null
		const ast = new VecAST(targetParts.map((part, i) => offset(part, point[i]! - from[i]!)))
		next = next && writtenAt(next, env, `${inside}/${arg}`, ast, target.parts)
	}
	if (next === null || next === root || errorsIn(next, env) > errorsIn(root, env)) return null
	const now = whereIs(next, env, own, at)
	return now !== null && Math.hypot(now[0] - snap.at[0], now[1] - snap.at[1]) < SAME_END ? next : null
}

/**
 * `root`, with `own`, a place on the call at `inside`, being where `snap` is, and going on being
 * there: each part of it, across and down, by the one of what it is worked out from that `pick`
 * chooses, which is then what `snap` is there less the rest of it, over how much it counts.
 *
 * This is what putting a place on another is, however that comes about: what is moved, pulled or
 * drawn only says which of what it is made of can change for it. Null if none can, a part cannot
 * be said so, as one that goes round by an angle cannot, or it does not come to where it is.
 */
export function attached(
	root: AST,
	env: Env,
	inside: string,
	own: Place,
	snap: SnapPoint,
	pick: (paths: readonly string[]) => string | undefined
): AST | null {
	const target = placeOfSnap(snap)
	const ownParts = partsOf(own)
	const targetParts = target && partsOf(target)
	if (ownParts === null || target === null || targetParts === null) return null
	const relative = (path: string): string | null => (path.startsWith(`${inside}/`) ? path.slice(inside.length + 1) : null)
	const nameOf = new Map([...own.parts].flatMap(([name, path]) => (relative(path) === null ? [] : [[relative(path)!, name] as const])))
	const at = rowAt(root, env, inside)?.env ?? env

	// What each part is to be, by the part of the call it goes by: along the axes the snap says
	// anything about, the others being only where it was, which what is there already is near enough.
	const free = freeAxesOf(target)
	const writes: { by: string; ast: AST }[] = []
	for (const axis of [0, 1] as const) {
		if (free.has(axis)) continue
		const expr = ownParts[axis]
		const paths = partsIn(expr, own.parts).flatMap(name => relative(own.parts.get(name)!) ?? [])
		const by = pick(paths)
		if (by === undefined) continue
		const values = valuesOfParts(root, env, own.parts)
		if (values === null) return null
		const solved = solvedFor(expr, nameOf.get(by)!, targetParts[axis], values, at)
		if (solved === null) return null
		writes.push({ by, ast: solved })
	}
	if (writes.length === 0) return null

	const parts = new Map([...own.parts, ...target.parts])
	let next: AST | null = root
	// The parts of a vector that is not written out, as one that is a reference, are written out with it.
	const whole = (by: string): string | null => {
		const element = /^(.*)\/(\d+)$/.exec(by)
		return element !== null && reach(root, env, `${inside}/${by}`) === null ? element[1]! : null
	}
	const ofWhole = new Map<string, Map<number, AST>>()
	for (const { by, ast } of writes) {
		const vector = whole(by)
		if (vector === null) {
			next = next && writtenAt(next, env, `${inside}/${by}`, ast, parts)
			continue
		}
		const elements = ofWhole.get(vector) ?? new Map<number, AST>()
		elements.set(Number(by.slice(vector.length + 1)), ast)
		ofWhole.set(vector, elements)
	}
	for (const [vector, elements] of ofWhole) {
		const as = [0, 1].map(i => {
			if (elements.has(i)) return elements.get(i)!
			const name = `__kept${i}`
			parts.set(name, `${inside}/${vector}/${i}`)
			return new SymAST(name)
		})
		next = next && writtenAt(next, env, `${inside}/${vector}`, new VecAST(as), parts)
	}
	if (next === null || next === root || errorsIn(next, env) > errorsIn(root, env)) return null
	const now = whereIs(next, env, own, at)
	return now !== null && ([0, 1] as const).every(i => free.has(i) || Math.abs(now[i] - snap.at[i]) < SAME_END) ? next : null
}

/**
 * Where `taken` is on the row at `row` as code: what it says, or else the place of the same name
 * there, as a handle that is only a handle is where a place is, as a radius is at the right of a
 * circle. It is found where it was taken, or where it has been put, as `root` may be moved already.
 */
function placeTaken(root: AST, env: Env, row: string, taken: SnapPoint, at: readonly Vec[]): Place | null {
	const own = placeOfSnap(taken)
	if (own !== null) return own
	const found = snapPointsOf(root, env, sceneOf(root, env).filter(shape => shape.row === row)).find(
		point =>
			point.code !== undefined &&
			point.label === taken.label &&
			at.some(place => Math.hypot(point.at[0] - place[0], point.at[1] - place[1]) < SAME_END)
	)
	return found?.code ?? null
}

/**
 * `root`, in which the row at `row` has been moved for its place `taken` to be on what `snap` is
 * the place of, with what says where it is going by that, so that it stays on it: a place on what
 * is moved can be put on another, as much as another can be put on it. What says where it is is
 * what moving it changes.
 */
export function movedOnto(root: AST, env: Env, row: string, taken: SnapPoint, snap: SnapPoint): AST | null {
	if (!canRefer(snap)) return null
	const call = callOfRow(root, env, row)
	const own = placeTaken(root, env, row, taken, [taken.at, snap.at])
	if (call === null || own === null) return null
	const { inside, anchor, moving } = call
	if (anchor === null) return moving.length > 1 ? carriedOnto(root, env, inside, moving, own, snap) : null
	return attached(root, env, inside, own, snap, paths => paths.find(path => path === anchor || path.startsWith(`${anchor}/`)))
}

/** The numbers of what a call is given, by the paths that a place's code goes by: `arg1/0`, or `arg2`. */
function numbersGiven(root: AST, env: Env, inside: string): Map<string, number> {
	const numbers = new Map<string, number>()
	const found = rowAt(root, env, inside)
	const call = found && bare(found.node)
	if (call?.kind !== 'call') return numbers
	argsOf(call, found!.env).args.forEach((value, i) => {
		if (typeof value === 'number') numbers.set(`arg${i}`, value)
		else if (Array.isArray(value)) value.forEach((part, j) => typeof part === 'number' && numbers.set(`arg${i}/${j}`, part))
	})
	return numbers
}

const isPoint = (value: unknown): value is Vec =>
	Array.isArray(value) && value.length === 2 && value.every(n => typeof n === 'number')

/**
 * If the row at `row` is a point written out as two numbers, what to put in their place: a point
 * as it is, or one cast again as it was, as `^point [1 2]` stays a point whatever it refers to.
 */
function writtenPointAs(root: AST, env: Env, row: string): ((ast: AST) => AST) | null {
	const node = reach(root, env, row)?.chain.at(-1)?.ast
	const written = node && bare(node)
	const isNumbers = (ast: AST | undefined): boolean =>
		ast?.kind === 'vec' && ast.elements.length === 2 && ast.elements.every(element => bare(element).kind === 'lit')
	if (isNumbers(written)) return ast => ast
	if (written?.kind !== 'call' || written.head.kind !== 'sym' || written.head.name !== '^') return null
	const [value, ...rest] = written.args
	return isNumbers(value && bare(value)) ? ast => new CallAST(written.head, [ast, ...rest], written.kwargs) : null
}

/** A place to line up with others: the row it is of, and which of its handles it is, in a program. */
interface PlaceInRow {
	readonly row: string
	readonly handleIn: (ast: AST) => Handle | undefined
}

/**
 * `root`, in which `places`, lined up by a box squashed flat, go by the one of them that stayed where
 * it was in `before` that way: each as far along as it, or as high, so as to stay lined up with it
 * whatever it does, by what `write` makes of each with the code of that. Null if they are not lined
 * up, or were already, or none stayed.
 */
function referringAlong(
	root: AST,
	before: AST,
	env: Env,
	places: readonly PlaceInRow[],
	write: (next: AST, place: PlaceInRow, axis: 0 | 1, code: Place, at: Vec) => AST | null
): AST | null {
	const now = places.map(({ handleIn }) => handleIn(root)?.at)
	const was = places.map(({ handleIn }) => handleIn(before)?.at)
	if (places.length < 2 || now.some(at => at === undefined) || was.some(at => at === undefined)) return null
	const [nowAt, wasAt] = [now as Vec[], was as Vec[]]
	const lined = (points: readonly Vec[], axis: 0 | 1) => points.every(point => Math.abs(point[axis] - points[0]![axis]) < SAME_PLACE)
	const axis = ([0, 1] as const).find(i => lined(nowAt, i))
	if (axis === undefined || lined(wasAt, axis)) return null
	// What did not move is what the rest go by.
	const anchor = nowAt.findIndex((at, i) => Math.hypot(at[0] - wasAt[i]![0], at[1] - wasAt[i]![1]) < SAME_PLACE)
	if (anchor < 0) return null
	const place = placeOnRow(root, env, places[anchor]!.row, nowAt[anchor]!)
	const written = place && bare(place.ast)
	if (place === null || written === null) return null
	// Its number that way: of two written out, that one, or else the first or last of all of it, as
	// a point that is only referred to as a whole is, as one cast to a point is.
	const ofWhole = (ast: AST, parts: ReadonlyMap<string, string>): Place => ({ ast: new CallAST(new SymAST(axis === 0 ? 'first' : 'last'), [ast]), parts })
	const element = written.kind === 'vec' && written.elements.length === 2 ? written.elements[axis]! : null
	const elementRow = element?.kind === 'sym' ? place.parts.get(element.name) : undefined
	const codes = [
		element === null ? ofWhole(written, place.parts) : { ast: element, parts: place.parts },
		...(elementRow?.endsWith(`/${axis}`) ? [ofWhole(new SymAST('__whole'), new Map([['__whole', elementRow.slice(0, -2)]]))] : []),
	]
	let next: AST = root
	places.forEach((place, i) => {
		if (i === anchor) return
		for (const code of codes) {
			const written = write(next, place, axis, code, nowAt[i]!)
			if (written === null || errorsIn(written, env) > errorsIn(next, env)) continue
			next = written
			return
		}
	})
	return next === root ? null : next
}

/**
 * `root`, in which the points at `rows`, lined up by a box squashed flat, go by the one of them that
 * stayed where it was in `before`, that way only: the other way each says what it said, however it
 * says it. Null if they are not lined up, or were already, or none stayed.
 */
export function alignedByReference(root: AST, before: AST, env: Env, rows: readonly string[]): AST | null {
	const places = rows.map(row => ({ row, handleIn: (ast: AST) => gripAt(ast, env, row)?.handles.find(({ place }) => place === 'self') }))
	return referringAlong(root, before, env, places, (next, { row }, axis, code) => {
		const node = reach(next, env, row)?.chain.at(-1)?.ast
		const own = node && bare(node)
		const inCast = own?.kind === 'call' && isCoerce(own)
		const vector = inCast ? own.args[0] && bare(own.args[0]) : own
		if (vector?.kind !== 'vec' || vector.elements.length !== 2) return null
		// Written as a whole, in what it is cast to as it was, for what it refers to to be seen as that.
		const elements = vector.elements.map((element, j) => (j === axis ? code.ast : element))
		const whole = new VecAST(elements)
		return writtenAt(next, env, row, inCast ? new CallAST(own.head, [whole, ...own.args.slice(1)], own.kwargs) : whole, code.parts)
	})
}

/**
 * `root`, in which the parts that the tool that goes by points has chosen, lined up by a box squashed
 * flat, go by the one of them that stayed where it was in `before`, as `alignedByReference` has
 * points: each by its handle, put on where it is, as a place is put on another.
 */
export function alignedPartsByReference(root: AST, before: AST, env: Env, chosen: readonly PartsOfRow[]): AST | null {
	const places = chosen.flatMap(({ row, parts }) =>
		parts.map(part => ({
			row,
			handleIn: (ast: AST) => gripAt(ast, env, row)?.handles.find(handle => handle.vertex === part || placePartOf(handle) === part),
		}))
	)
	return referringAlong(root, before, env, places, (next, { row, handleIn }, axis, code, at) => {
		// The other way it is as far as it is, which what says it with more than a number goes on saying.
		const other = new LitAST(at[axis === 0 ? 1 : 0])
		const snap: SnapPoint = { at, target: null, label: 'aligned', code: { ast: new VecAST(axis === 0 ? [code.ast, other] : [other, code.ast]), parts: code.parts } }
		// As a handle let go there is: an argument of its own refers by itself, and a place worked out
		// by what it changed, from where it was.
		const handle = handleIn(next)
		const was = handleIn(before)
		if (handle === undefined || was === undefined) return null
		return isArgumentPlace(handle.place) ? linked(next, env, row, handle.place, snap) : pulledOnto(next, before, env, row, was, snap)
	})
}

/**
 * `root`, in which `handle` of the row at `row` has been pulled, from where it was in `before`,/**
 * `root`, in which `handle` of the row at `row` has been pulled, from where it was in `before`,
 * for it to be on what `snap` is the place of: with what it changed going by that, so that it
 * stays on it. A corner of a box, pulled onto another, has its size go by where that is.
 */
export function pulledOnto(root: AST, before: AST, env: Env, row: string, handle: Handle, snap: SnapPoint): AST | null {
	if (!canRefer(snap)) return null
	// A point that is only a point, written out, has no arguments to go by: it is what the snap
	// says, as a whole, as where two lines cross or a corner of something else.
	const as = handle.place === 'self' ? writtenPointAs(before, env, row) : null
	if (as !== null) {
		const target = 'target'
		const code = snap.target !== null ? { ast: new SymAST(target), parts: new Map([[target, snap.target]]) } : snap.code!
		const next = writtenAt(root, env, row, as(code.ast), code.parts)
		if (next === null || errorsIn(next, env) > errorsIn(root, env)) return null
		const at = valueOfRow(next, env, row)
		return isPoint(at) && Math.hypot(at[0] - snap.at[0], at[1] - snap.at[1]) < SAME_END ? next : null
	}
	const call = callOfRow(root, env, row)
	if (call === null) return null
	const { inside } = call
	const own =
		handle.code !== undefined
			? placeOf(handle.code, inside)
			: handle.at === undefined
				? null
				: placeTaken(before, env, row, { at: handle.at, label: handle.name ?? '', target: null }, [handle.at])
	if (own === null) return null
	const was = numbersGiven(before, env, inside)
	const changedIn = (after: AST): string[] => [...numbersGiven(after, env, inside)].flatMap(([path, value]) => (was.get(path) === value ? [] : [path]))
	// Let go of where it already was, nothing has changed: what it changes is what moving it would.
	const trial = (): string[] => {
		if (handle.at === undefined) return []
		const nudged = changed(before, env, row, handle.to([handle.at[0] + 1, handle.at[1] + 1], handle.at)).ast
		return nudged === null ? [] : changedIn(nudged)
	}
	const dragged = changedIn(root)
	const moved = dragged.length > 0 ? dragged : trial()
	return attached(root, env, inside, own, snap, paths => paths.find(path => moved.includes(path)))
}

/**
 * `root`, in which the row at `row` has just been drawn with its end at what `snap` is the place
 * of, with the place of it that is there going by that: as its start does, so that what is drawn
 * from one thing to another goes on being so. A box drawn from corner to corner has its size go by
 * the corner it was drawn to. A place there that is an argument of its own is that; one that is
 * worked out goes by what is written as a number, other than what says where it is, if it can.
 */
export function drawnOnto(root: AST, env: Env, row: string, snap: SnapPoint, tolerance = SAME_END): AST | null {
	if (!canRefer(snap)) return null
	const call = callOfRow(root, env, row)
	if (call === null) return null
	const { inside, anchor } = call
	const written = (path: string): boolean => {
		const node = reach(root, env, `${inside}/${path}`)?.chain.at(-1)?.ast
		return node !== undefined && bare(node).kind === 'lit'
	}
	// The place of it that was drawn to what `snap` is: as near as its numbers, rounded as they were
	// drawn, come to it, the nearest first. Going by `snap`, it is then exactly there.
	const away = (point: SnapPoint): number => Math.hypot(point.at[0] - snap.at[0], point.at[1] - snap.at[1])
	const places = snapPointsOf(root, env, sceneOf(root, env).filter(shape => shape.row === row))
		.filter(point => canRefer(point) && away(point) <= tolerance)
		.sort((a, b) => away(a) - away(b))
	for (const place of places) {
		const own = place.target?.startsWith(`${inside}/arg`) ? /^arg(\d+)$/.exec(place.target.slice(inside.length + 1))?.[1] : undefined
		const next =
			own !== undefined
				? linked(root, env, row, Number(own), snap)
				: place.code !== undefined
					? attached(root, env, inside, place.code, snap, paths => {
							// Where it is, rather than how big it is, while that is only a number: what it
							// was drawn to then carries it as it is, rather than changing its shape.
							const free = paths.filter(written)
							const own = (path: string): boolean => anchor !== null && (path === anchor || path.startsWith(`${anchor}/`))
							return free.find(own) ?? free.find(path => !own(path)) ?? free.at(-1)
						})
					: null
		if (next !== null) return next
	}
	return null
}

/** A place a circle is drawn through, and what it was put on, if it was put on anything. */
export interface PlaceDrawn {
	readonly at: Vec
	readonly snap?: SnapPoint | null
}

/**
 * `root` with a circle drawn through `places`, under `name`: with two, at either end of a line
 * through its center, and with three, through all of them. Each that was put on what can be
 * referred to refers to it, so that the circle goes on going through it.
 */
export function drawnThrough(
	root: Program,
	env: Env,
	name: string,
	places: readonly PlaceDrawn[],
	step = FINEST
): Program {
	const written = ([x, y]: Vec): string => `[${roundedTo(x, step)} ${roundedTo(y, step)}]`
	const fn = places.length === 2 ? 'path.circleFromDiameter' : 'path.circleThrough'
	let next: AST = withLayerAdded(root, name, parse(`(${fn} ${places.map(({ at }) => written(at)).join(' ')})`))
	for (const [i, { snap }] of places.entries()) {
		if (!snap || !canRefer(snap)) continue
		next = linked(next, env, `binding:${name}`, i, snap) ?? next
	}
	return next as Program
}

/** The name a shape drawn with `tool` gets for what it is, that `root` does not have yet. */
export function nameFor(root: Program, tool: ShapeTool, even: boolean): string {
	return nameOfKind(root, !even ? tool : tool === 'ellipse' ? 'circle' : tool === 'rect' ? 'square' : tool)
}

/**
 * `root` with a shape drawn from corner to corner, under `name`. As even as it can
 * be, it is what that is called: a square is a rect, and an even ellipse a circle.
 */
export function drawn(
	root: Program,
	name: string,
	tool: ShapeTool,
	from: Vec,
	to: Vec,
	even: boolean,
	step = FINEST,
	anchored = false,
	/** It goes out both ways from `from`, which is then its middle. */
	fromCenter = false,
	shape: ShapeAttributes = SHAPE_ATTRIBUTES
): Program {
	const rounded = (n: number) => roundedTo(n, step)
	const written = ([x, y]: Vec): string => `[${rounded(x)} ${rounded(y)}]`
	const [dx, dy] = [to[0] - from[0], to[1] - from[1]]
	const side = Math.max(Math.abs(dx), Math.abs(dy))
	const end: Vec = even
		? [from[0] + Math.sign(dx || 1) * side, from[1] + Math.sign(dy || 1) * side]
		: to
	const mirrored = ([x, y]: Vec): Vec => [from[0] * 2 - x, from[1] * 2 - y]
	const begin = fromCenter ? mirrored(end) : from
	const center: Vec = [(begin[0] + end[0]) / 2, (begin[1] + end[1]) / 2]
	const corner: Vec = [Math.min(begin[0], end[0]), Math.min(begin[1], end[1])]
	const size: Vec = [Math.abs(end[0] - begin[0]), Math.abs(end[1] - begin[1])]
	const size2: Vec = [end[0] - begin[0], end[1] - begin[1]]
	const capsuleEnd = even ? evenlyFrom(from, to) : to
	const out = Math.max(Math.abs(dx), Math.abs(dy))
	const reach = Math.hypot(dx, dy)
	const toward = (Math.atan2(dy, dx) * 180) / Math.PI
	const heading = even ? Math.round(toward / DRAWN_ANGLE_STEP) * DRAWN_ANGLE_STEP : toward
	// Toward +X is what they are anyway, and needs no saying.
	const turned = rounded(heading) === 0 ? '' : ` ${rounded(heading)}`
	const source =
		tool === 'ngon'
			? `(path.ngon ${written(from)} ${rounded(reach)} ${shape.sides}${turned})`
			: tool === 'star'
			? `(path.star ${written(from)} ${rounded(reach)} ${rounded(reach * shape.starInner)} ${shape.sides}${turned})`
			: tool === 'capsule'
			? `(path.capsule ${written(fromCenter ? mirrored(capsuleEnd) : from)} ${written(capsuleEnd)} ${rounded(reach * shape.capsuleRadius)})`
			: tool === 'fan'
			? `(path.fan ${written(from)} ${rounded(reach * shape.fanInner)} ${rounded(reach)} ${rounded(heading - shape.fanSpread)} ${rounded(heading + shape.fanSpread)})`
			: tool === 'spiral'
			? `(path.spiral ${written(from)} 0 ${rounded(reach)} ${shape.spiralTurns})`
			: tool === 'clothoid'
			? `(path.clothoid ${written(from)} ${rounded(heading)} ${rounded(reach)} 0 ${reach === 0 ? 0 : Number(((2 * shape.clothoidTurn) / reach).toPrecision(3))})`
			: tool === 'roundRect'
			? `(path.roundRect ${written(anchored ? from : corner)} ${written(anchored ? size2 : size)} ${rounded(Math.min(size[0], size[1]) * shape.corner)})`
			: tool === 'grid'
			? `(path.grid ${written(anchored ? from : corner)} ${written(anchored ? size2 : size)} ${shape.gridColumns} ${shape.gridRows})`
			: tool === 'superellipse'
			? `(path.superellipse ${written(anchored ? from : center)} ${written(anchored ? [Math.abs(end[0] - from[0]), Math.abs(end[1] - from[1])] : [size[0] / 2, size[1] / 2])} ${shape.exponent})`
			: anchored && tool === 'rect' && even
			? `(path.square ${written(from)} ${rounded(size2[0])})`
			: tool === 'rect' && even
			? `(path.square ${written(corner)} ${rounded(size[0])})`
			: anchored && tool === 'rect'
			? `(path.rect ${written(from)} ${written(size2)})`
			: anchored && even
			? `(path.circle ${written(from)} ${rounded(out)})`
			: anchored
			? `(path.ellipse ${written(from)} ${written([Math.abs(dx), Math.abs(dy)])})`
			: tool === 'rect'
			? `(path.rect ${written(corner)} ${written(size)})`
			: even
				? `(path.circle ${written(center)} ${rounded(size[0] / 2)})`
				: `(path.ellipse ${written(center)} ${written([size[0] / 2, size[1] / 2])})`
	return withLayerAdded(root, name, parse(source))
}

/**
 * `root` with the capsule at `row` as wide as reaches `at`: its radius is how far `at` is from the
 * line between its ends, so that its outline goes through there. Null for what is not a capsule.
 */
export function capsuleReaching(root: AST, env: Env, row: string, at: Vec, step = FINEST): AST | null {
	const grip = gripAt(root, env, row)
	const widens = grip?.handles.find(handle => handle.kind === 'offset')
	const [a, b] = grip?.handles.flatMap(handle => (handle.kind === 'point' && handle.at !== undefined ? [handle.at] : [])) ?? []
	if (widens === undefined || a === undefined || b === undefined) return null
	const along: Vec = [b[0] - a[0], b[1] - a[1]]
	const length = Math.hypot(along[0], along[1])
	// As far along the line as is nearest, and no further than either end.
	const t = length === 0 ? 0 : Math.min(Math.max(((at[0] - a[0]) * along[0] + (at[1] - a[1]) * along[1]) / (length * length), 0), 1)
	const radius = Math.hypot(at[0] - a[0] - along[0] * t, at[1] - a[1] - along[1] * t)
	// Out to the side by that much, which is what its handle is pulled to.
	const side: Vec = length === 0 ? [0, -1] : [along[1] / length, -along[0] / length]
	const to: Vec = [a[0] + side[0] * radius, a[1] + side[1] * radius]
	return changed(root, env, row, roundedChanges(widens.to(to, widens.at ?? to), step)).ast
}

/** A place a pen has been, and where it was pulled to, if it was. */
export interface Anchor {
	readonly at: Vec
	readonly out?: Vec
	/** How it is come into, if that has been said, rather than being the other way from `out`. */
	readonly into?: Vec
	/** What it was put down on, to refer to if it can. */
	readonly snap?: SnapPoint
	/** The anchors before it that it is lined up with, across or down, to refer to for that. */
	readonly lined?: readonly AnchorLined[]
}

/** That an anchor is as far along `axis` as the anchor at `anchor` is, 0 being across. */
export interface AnchorLined {
	readonly axis: 0 | 1
	readonly anchor: number
}

/** What a curve comes into `anchor` by: the other way from what it goes out by. */
export const inOf = ({ at, out, into }: Anchor): Vec | undefined =>
	into ?? (out && [at[0] * 2 - out[0], at[1] * 2 - out[1]])

/**
 * The anchors of what a pen is drawing, as `path` now has it: something other than the pen having
 * changed it in the middle of drawing it, as taking hold of an anchor or a control does, or
 * going back a step. Where each is and how it curves are the path's, and as many as it has. What
 * the path does not say stays as the pen had it: how the last will go on from where it is, which
 * goes along with it, and what an anchor that has not moved was put down on.
 */
export function anchorsAlong(
	anchors: readonly Anchor[],
	path: Path,
	how?: HandleDrag
): readonly Anchor[] {
	const curve = (path as unknown as { curves: readonly { closed: boolean; vertices: readonly { point: Vec; command: string; args?: readonly Vec[] }[] }[] }).curves[0]
	// Closed, it is being brought back around by the pen itself, which knows how.
	if (curve === undefined || curve.closed || curve.vertices.length === 0) return anchors
	const { vertices } = curve
	const controls = (i: number): readonly Vec[] | null => {
		const vertex = vertices[i]
		return vertex?.command === 'C' && vertex.args?.length === 2 ? vertex.args : null
	}
	const next = vertices.map(({ point }, i): Anchor => {
		const was = anchors[i]
		const stays = was !== undefined && Math.abs(was.at[0] - point[0]) < FINEST && Math.abs(was.at[1] - point[1]) < FINEST
		const at: Vec = stays ? was.at : [point[0], point[1]]
		const into = controls(i)?.[1]
		// What is not written goes with the anchor, wherever that has gone.
		const along = (control: Vec | undefined): Vec | undefined =>
			control === undefined || was === undefined || stays ? control : [control[0] + at[0] - was.at[0], control[1] + at[1] - was.at[1]]
		// The last has nothing to come out to yet, so it goes on from how it is come into.
		const last = along(was?.out)
		const before = was === undefined ? undefined : along(inOf(was))
		const out =
			i !== vertices.length - 1
				? controls(i + 1)?.[0]
				: last === undefined || into === undefined || before === undefined
					? last
					: otherControl(at, into, last, before, how)
		// Come into from where it is, and going nowhere, it is only a corner.
		const corner = out === undefined && into !== undefined && into[0] === at[0] && into[1] === at[1]
		return {
			at,
			...(stays && was.snap !== undefined ? { snap: was.snap } : {}),
			...(stays && was.lined !== undefined ? { lined: was.lined } : {}),
			...(out === undefined ? {} : { out }),
			...(into === undefined || corner ? {} : { into }),
		}
	})
	const same = (a: Vec | undefined, b: Vec | undefined): boolean => a === b || (a !== undefined && b !== undefined && a[0] === b[0] && a[1] === b[1])
	const unchanged =
		next.length === anchors.length &&
		next.every((anchor, i) => {
			const was = anchors[i]!
			return anchor.at === was.at && same(anchor.out, was.out) && same(anchor.into, was.into) && anchor.snap === was.snap && anchor.lined === was.lined
		})
	return unchanged ? anchors : next
}

/** Where a pen would go next, lined up with what it has drawn, and what that lines up by. */
export interface PenGuided {
	readonly at: Vec
	readonly lines: readonly (readonly [Vec, Vec])[]
	/** What it went by, of the anchors, to refer to. */
	readonly lined: readonly AnchorLined[]
}

/**
 * Where a pen at `to` goes, having been to `anchors`, if something says so. Held `even`, it
 * goes from the last of them by even angles, as far as where that crosses in line with
 * another. Otherwise, it is in line across or down with any within `tolerance` of it.
 */
export function penGuided(
	anchors: readonly Anchor[],
	to: Vec,
	tolerance: number,
	even: boolean,
	step = FINEST
): PenGuided | null {
	const last = anchors.at(-1)?.at
	if (last === undefined) return null
	const rounded = ([x, y]: Vec): Vec => [roundedTo(x, step), roundedTo(y, step)]
	// The nearest first, for what was last drawn to be what it goes by, of those alike.
	const others = anchors
		.slice(0, -1)
		.map(({ at }, index) => ({ at, index }))
		.reverse()
	if (even) {
		const free = evenlyFrom(last, to)
		const reach = Math.hypot(free[0] - last[0], free[1] - last[1])
		if (reach === 0) return null
		const way: Vec = [(free[0] - last[0]) / reach, (free[1] - last[1]) / reach]
		let best: { at: Vec; by: Vec; lined: AnchorLined } | null = null
		let away = tolerance
		for (const other of others) {
			for (const axis of [0, 1] as const) {
				if (Math.abs(way[axis]) < 1e-9) continue
				const along = (other.at[axis] - last[axis]) / way[axis]
				if (along <= 0) continue
				const at: Vec = [last[0] + way[0] * along, last[1] + way[1] * along]
				const distance = Math.hypot(at[0] - free[0], at[1] - free[1])
				if (distance < away) [best, away] = [{ at, by: other.at, lined: { axis, anchor: other.index } }, distance]
			}
		}
		const at = rounded(best?.at ?? free)
		// Level with the last, or upright from it, it goes on being, by referring to it for that.
		const fromLast: AnchorLined[] =
			Math.abs(way[1]) < 1e-9
				? [{ axis: 1, anchor: anchors.length - 1 }]
				: Math.abs(way[0]) < 1e-9
					? [{ axis: 0, anchor: anchors.length - 1 }]
					: []
		return {
			at,
			lines: [[last, at], ...(best === null ? [] : [[best.by, at] as const])],
			lined: [...fromLast, ...(best === null ? [] : [best.lined])],
		}
	}
	const inLine = (axis: 0 | 1): { at: Vec; index: number } | null => {
		let best: { at: Vec; index: number } | null = null
		let away = tolerance
		for (const other of [{ at: last, index: anchors.length - 1 }, ...others]) {
			const distance = Math.abs(other.at[axis] - to[axis])
			if (distance < away) [best, away] = [other, distance]
		}
		return best
	}
	const [across, down] = [inLine(0), inLine(1)]
	if (across === null && down === null) return null
	const at: Vec = [across?.at[0] ?? to[0], down?.at[1] ?? to[1]]
	const lines = [across, down].flatMap(by =>
		by === null || (by.at[0] === at[0] && by.at[1] === at[1]) ? [] : [[by.at, at] as const]
	)
	const lined = ([[0, across], [1, down]] as const).flatMap(([axis, by]) => (by === null ? [] : [{ axis, anchor: by.index }]))
	return { at, lines, lined }
}

/**
 * The first of what a pen drew, as it comes to be pulled in closing, by a pointer going on
 * the way the path does. As anywhere a pen is pulled, it goes through the same both ways,
 * unless that is `broken`, and only how it comes back changes, or `uneven`, and how it
 * leaves stays as long as it was.
 */
export function closingPulled(
	first: Anchor,
	pointer: Vec,
	how?: { readonly broken?: boolean; readonly uneven?: boolean; readonly even?: boolean }
): Anchor {
	const { at } = first
	const going = how?.even ? evenlyFrom(at, pointer) : pointer
	const into: Vec = [at[0] * 2 - going[0], at[1] * 2 - going[1]]
	if (how?.broken) return { ...first, into }
	if (!how?.uneven || first.out === undefined) return { ...first, out: going, into }
	return { ...first, out: otherControl(at, into, first.out, inOf(first)!, { smooth: true }), into }
}

const place = ([x, y]: Vec): string => `${roundedTo(x, FINEST)},${roundedTo(y, FINEST)}`

/** An SVG path's data, through `anchors` in turn. */
export function dOfAnchors(anchors: readonly Anchor[], closed: boolean): string {
	const [first] = anchors
	if (first === undefined) return ''
	const stops = closed ? [...anchors.slice(1), first] : anchors.slice(1)
	let from = first
	const parts = [`M ${place(first.at)}`]
	for (const to of stops) {
		const into = inOf(to)
		parts.push(
			from.out === undefined && into === undefined
				? `L ${place(to.at)}`
				: `C ${place(from.out ?? from.at)} ${place(into ?? to.at)} ${place(to.at)}`
		)
		from = to
	}
	if (closed) parts.push('Z')
	return parts.join(' ')
}

/**
 * What a pen has drawn comes to, as the most it can be said to be: the fewer things
 * were done, the more it is one of the shapes that has a name.
 */
export type PenKind = 'line' | 'polyline' | 'polygon' | 'cubic' | 'path'

/** A row a pen has drawn, by what it is called: its kind, and a number. */
const PEN_ROW = /^(line|polyline|polygon|cubic|path)\d+$/

/**
 * The row a pen is in the middle of drawing, in `root` as something else has left it: the one it
 * wrote as `name`, or, a step having been gone back to where it was another kind of thing and so
 * called something else, the one row of a pen's that `base` has not got. Null if it is gone.
 */
export function penRowIn(base: Program, root: Program, name: string): string | null {
	const rows = layersOf(root)
	if (rows.includes(name)) return name
	const before = new Set(layersOf(base))
	const drawn = rows.filter(row => !before.has(row) && PEN_ROW.test(row))
	return drawn.length === 1 ? drawn[0]! : null
}

/**
 * What a tool in the middle of drawing goes on from, something else having changed the program
 * to `root`: all of that but what the tool drew, which is what `wrote` has that `base` has not.
 * So what was changed stays changed when the tool writes what it draws again. Null if what it
 * drew is gone, as it is when it is gone back on, and there is nothing to go on with.
 */
export function baseFollowing(base: Program, wrote: Program, root: Program): Program | null {
	const before = new Set(layersOf(base))
	const own = layersOf(wrote).filter(name => !before.has(name))
	const now = new Set(layersOf(root))
	if (own.some(name => !now.has(name))) return null
	return own.reduce((next, name) => withoutBinding(next, name), root)
}

export function penKind(anchors: readonly Anchor[], closed: boolean): PenKind {
	const curved = anchors.some(anchor => anchor.out !== undefined || anchor.into !== undefined)
	if (curved) return anchors.length === 2 && !closed ? 'cubic' : 'path'
	if (closed) return anchors.length >= 3 ? 'polygon' : 'path'
	if (anchors.length === 2) return 'line'
	return anchors.length > 2 ? 'polyline' : 'path'
}

/** `kind` with the first number that `root` has not got yet. */
export function nameOfKind(root: Program, kind: string): string {
	const taken = new Set([...boundOnlyOf(root).map(([name]) => name), ...layersOf(root)])
	let n = 1
	while (taken.has(`${kind}${n}`)) n++
	return `${kind}${n}`
}

const asPoint = ([x, y]: Vec): string => `[${roundedTo(x, FINEST)} ${roundedTo(y, FINEST)}]`

/** The code for what a pen has drawn, and which argument each place on it is, if any. */
function penSource(anchors: readonly Anchor[], closed: boolean, kind: PenKind): string {
	const points = anchors.map(({ at }) => asPoint(at))
	switch (kind) {
		case 'line':
		case 'polyline':
		case 'polygon':
			return `(path.${kind} ${points.join(' ')})`
		case 'cubic': {
			const [from, to] = anchors as [Anchor, Anchor]
			const out = asPoint(from.out ?? from.at)
			const into = asPoint(inOf(to) ?? to.at)
			return `(path.cubic ${points[0]} ${out} ${into} ${points[1]})`
		}
		case 'path': {
			// A place by itself goes straight through, and one with handles curves toward them.
			// What an open path's ends would curve toward beyond them is nothing to it.
			const written = anchors.map((anchor, i) => {
				const into = !closed && i === 0 ? undefined : inOf(anchor)
				const out = !closed && i === anchors.length - 1 ? undefined : anchor.out
				if (into === undefined && out === undefined) return asPoint(anchor.at)
				const handles = [
					...(into === undefined ? [] : [`in: ${asPoint(into)}`]),
					...(out === undefined ? [] : [`out: ${asPoint(out)}`]),
				]
				return `{at: ${asPoint(anchor.at)} ${handles.join(' ')}}`
			})
			return `(path.anchors [${written.join(' ')}]${closed ? ' closed: true' : ''})`
		}
	}
}

/** Which argument of what a pen has drawn the anchor at `index` is, if it is one. */
function argOfAnchor(kind: PenKind, index: number): number | null {
	if (kind === 'path') return null
	return kind === 'cubic' ? index * 3 : index
}

/**
 * `root` with what a pen has drawn through `anchors`, as what it comes to, and each place
 * that snapped to something referring to that, where it is an argument.
 */
/** How many times as long as what it closes over a stroke has to be, to be taken as closing. */
const PENCIL_CLOSES_OVER = 4

/**
 * `root` with a stroke of a pencil through `points`, as a curve of no more than `tolerance`
 * from them, closed if it ends within `closesWithin` of where it began. Null if it went nowhere.
 */
export function pencilled(
	root: Program,
	points: readonly Vec[],
	tolerance: number,
	closesWithin: number
): { ast: Program; name: string } | null {
	const [first] = points
	if (first === undefined || points.at(-1) === undefined || lengthOf(points) === 0) return null
	const closed = pencilCloses(points, closesWithin)
	const through = (closed ? points.slice(0, -1) : points) as [number, number][]
	return pencilledAs(root, fit(through, { tolerance, closed }))
}

const lengthOf = (points: readonly Vec[]): number =>
	points.reduce(
		(sum, at, i) => (i === 0 ? 0 : sum + Math.hypot(at[0] - points[i - 1]![0], at[1] - points[i - 1]![1])),
		0
	)

/** Whether a stroke through `points` ends where it began, having gone somewhere in between. */
export function pencilCloses(points: readonly Vec[], closesWithin: number): boolean {
	const [first] = points
	const last = points.at(-1)
	if (first === undefined || last === undefined) return false
	return (
		Math.hypot(last[0] - first[0], last[1] - first[1]) <= closesWithin &&
		lengthOf(points) > closesWithin * PENCIL_CLOSES_OVER
	)
}

/**
 * `root`, with the text at each of `rows` written as the outlines of its letters: a path like any
 * other from then on, and no longer text to type into. Null if none of them is text.
 */
export function withTextExpanded(root: AST, env: Env, rows: readonly string[]): AST | null {
	let next: AST | null = null
	for (const row of rows) {
		const now: AST = next ?? root
		const text: TextGrip | undefined = gripAt(now, env, row)?.text
		const found = text && rowAt(now, env, row)
		if (!text || !found) continue
		// What is written there is taken away for the path, rather than worked back to: text has no way
		// of coming to be a given outline.
		for (const { route, value } of text.expand()) {
			const node = nodeAt(found.node, found.env, route)
			if (node !== null) next = withReplaced(next ?? root, new Map([[bare(node), toAst(value, null)]]))
		}
	}
	return next
}

/** Where kerning goes among the arguments of text, if it is not said by name. */
const KERNING_ARGUMENT = 3

/**
 * `root`, with the text at `row` saying `text`, and kerned as `kerning` says, if that is given.
 * The kerning is written as it is, in place of what was written, as a list that gets longer and
 * shorter is not something what is there can be worked back to.
 */
export function withTextTyped(
	root: AST,
	env: Env,
	row: string,
	text: string,
	kerning?: ReadonlyMap<number, number>
): { ast: AST | null; problem: string | null } {
	const grip: TextGrip | undefined = gripAt(root, env, row)?.text
	if (!grip) return { ast: null, problem: 'not text' }
	const changes = grip.set(text)
	const said = grip.value === text ? { ast: root, problem: null } : changed(root, env, row, changes)
	if (kerning === undefined || said.ast === null) return said

	const found = rowAt(said.ast, env, row)
	const node = found && nodeAt(found.node, found.env, changes[0]!.route.slice(0, -1))
	const call = node && bare(node)
	if (!call || call.kind !== 'call') return said
	const written = kerningWritten(kerning)
	let next: CallAST
	if (call.args.length > KERNING_ARGUMENT) {
		next = new CallAST(call.head, call.args.map((arg, i) => (i === KERNING_ARGUMENT ? toAst(written, null) : arg)), call.kwargs)
	} else {
		// Nothing to say is nothing written, rather than an empty list.
		const kwargs = new Map(call.kwargs)
		if (written.length > 0) kwargs.set('kerning', toAst(written, null))
		else kwargs.delete('kerning')
		next = new CallAST(call.head, call.args, kwargs.size > 0 ? kwargs : undefined)
	}
	return { ast: withReplaced(said.ast, new Map<AST, AST>([[call, next]])), problem: null }
}

/**
 * What typing made of `before`, to come to `after`: `removed` characters gone from `at`, and
 * `inserted` put there, which is what is between what the two have in common at either end.
 */
export function typedBetween(before: string, after: string): { at: number; removed: number; inserted: number } {
	let at = 0
	while (at < before.length && at < after.length && before[at] === after[at]) at++
	let same = 0
	while (same < before.length - at && same < after.length - at && before.at(-1 - same) === after.at(-1 - same)) same++
	return { at, removed: before.length - at - same, inserted: after.length - at - same }
}

/**
 * Kerning as it is once text has been typed into: `removed` characters gone from `at`, and
 * `inserted` put there. What is added before a character goes where the character does, and
 * with it if it is taken away. What was before the first of what is put in stays before it.
 */
export function kerningAfterTyping(
	kerning: ReadonlyMap<number, number>,
	at: number,
	removed: number,
	inserted: number
): Map<number, number> {
	const next = new Map<number, number>()
	for (const [index, amount] of kerning) {
		if (index <= at) next.set(index, amount)
		else if (index >= at + removed) next.set(index - removed + inserted, amount)
	}
	return next
}

/** What is added before characters of text that was copied, by where each is among those copied. */
export type KerningCopied = ReadonlyArray<readonly [at: number, amount: number]>

/**
 * The kerning that goes with the characters from `first` to `last` when they are copied: what is
 * added before each but the first, which is between it and one that is not taken along.
 */
export function kerningCopied(kerning: ReadonlyMap<number, number>, first: number, last: number): KerningCopied {
	return [...kerning]
		.filter(([index, amount]) => index > first && index < last && amount !== 0)
		.map(([index, amount]) => [index - first, amount] as const)
		.sort(([a], [b]) => a - b)
}

/** `kerning`, with what was copied along with characters that are now put in at `at`. */
export function kerningPasted(kerning: ReadonlyMap<number, number>, at: number, copied: KerningCopied): Map<number, number> {
	return new Map([...kerning, ...copied.map(([index, amount]) => [at + index, amount] as const)])
}

/** How large text is until it is said otherwise. */
export const TEXT_SIZE = 48

/**
 * How text is set where nothing is said of it, as it is written: nothing, for the text to be as
 * large as it is by itself, which is smaller in a box than from a point.
 */
export const TEXT_STYLE_SOURCE = '{}'

/** What comes after where text goes: what it says, and how it is set, if that says anything. */
const settingWritten = (text: string, style: string): AST[] => {
	const record = parse(style)
	const says = record.kind === 'record' && record.fields.length > 0
	return [toAst(text, null), ...(says ? [record] : [])]
}

const filledWith = (path: AST, fill: string): AST =>
	new CallAST(parse(STYLE), [path, parse(`{fill: ${print(toAst(fill, null))}}`)])

/** `root`, with `text` typed from `at` on its baseline, filled with `fill` and set as `style` says, which is a record as it is written. */
export function typedAs(root: Program, at: Vec, text: string, fill: string, style = TEXT_STYLE_SOURCE): { ast: Program; name: string } {
	const name = nameOfKind(root, 'text')
	const call = new CallAST(parse('path.text'), [parse(asPoint(at)), ...settingWritten(text, style)])
	return { ast: withLayerAdded(root, name, filledWith(call, fill)), name }
}

/**
 * Whether text can be set inside the row at `row`: it is a path that closes, and not text already.
 */
export function holdsText(root: AST, env: Env, row: string): boolean {
	const value = valueOfRow(root, env, row)
	if (isRect(value)) return true
	return isPath(value) && !isText(value) && value.path.curves.some(curve => curve.closed)
}

/**
 * `root`, with the path at `row` being the outline of a box of text that says `text`, filled with
 * `fill` and set as `style` says. The path is what it was, as it is written, and is no longer
 * drawn itself: how it was painted goes, as the text is all there is to see. Null where the row
 * is not a path that text can be set inside of.
 */
export function typedInto(root: AST, env: Env, row: string, text: string, fill: string, style = TEXT_STYLE_SOURCE): AST | null {
	if (!holdsText(root, env, row)) return null
	const found = rowAt(root, env, row)
	if (found === null) return null
	const node = bare(found.node)
	const outline = isStyle(node) ? node.args[0]! : node
	const box = new CallAST(parse('path.textBox'), [outline, ...settingWritten(text, style)])
	return withReplaced(root, new Map<AST, AST>([[node, filledWith(box, fill)]]))
}

/** As much of what text says as a name is good for. */
const MOST_NAME_FROM_TEXT = 24

/**
 * What to call text by what it says: its first line, with what cannot be in a name as `_`, and no
 * more of it than is read at a glance. With a number after it if something is called that already,
 * and null where it says nothing a name could be made of.
 */
export function nameFromText(root: Program, text: string): string | null {
	const [line = ''] = text.trim().split('\n')
	const stem = [...line.replace(/[^\p{L}\p{N}_]+/gu, '_').replace(/^[^\p{L}]+/u, '')]
		.slice(0, MOST_NAME_FROM_TEXT)
		.join('')
		.replace(/_+$/, '')
	if (stem === '') return null
	const taken = new Set([...boundOnlyOf(root).map(([name]) => name), ...layersOf(root)])
	if (!taken.has(stem)) return stem
	let n = 2
	while (taken.has(`${stem}${n}`)) n++
	return `${stem}${n}`
}

/** `root`, with a stroke of a pencil that has come to be the curve `path`. */
export function pencilledAs(root: Program, path: Path): { ast: Program; name: string } {
	const d = toD(path).replace(/-?\d+\.\d+(?:e-?\d+)?/g, n => String(roundedTo(Number(n), FINEST)))
	const name = nameOfKind(root, 'pencil')
	return { ast: withLayerAdded(root, name, parse(`(path.d "${d}")`)), name }
}

export function penned(
	root: Program,
	env: Env,
	anchors: readonly Anchor[],
	closed: boolean
): { ast: Program; name: string } {
	const kind = penKind(anchors, closed)
	const name = nameOfKind(root, kind)
	let ast: AST = withLayerAdded(root, name, parse(penSource(anchors, closed, kind)))
	anchors.forEach(({ snap, lined, at }, i) => {
		const arg = argOfAnchor(kind, i)
		if (arg === null) return
		const source = `binding:${name}/arg${arg}`
		if (snap !== undefined) {
			ast = referred(ast, env, source, snap) ?? ast
			return
		}
		// Lined up with an anchor before it, it goes by that anchor for that, and stays lined up with it.
		const by = (lined ?? []).flatMap(({ axis, anchor }) => {
			const of = argOfAnchor(kind, anchor)
			return of === null || anchor === i ? [] : [{ axis, path: `binding:${name}/arg${of}/${axis}` }]
		})
		if (by.length === 0) return
		const parts = new Map(by.map(({ axis, path }) => [`__lined${axis}`, path]))
		const written = ([0, 1] as const).map(axis => (parts.has(`__lined${axis}`) ? new SymAST(`__lined${axis}`) : lit(at[axis])))
		ast = writtenAt(ast, env, source, new VecAST(written), parts) ?? ast
	})
	return { ast: ast as Program, name }
}

const IDENTITY: Mat = [1, 0, 0, 1, 0, 0]

const bare = (ast: AST): AST => (ast.kind === 'meta' ? ast.expr : ast)

export const drawOf = (type: TypeValue | null): string | null =>
	textOf(type?.meta?.get('draw'))

/** Text is marked by its baselines, and anything else by all of its line. */
const markOf = (value: unknown): { mark?: Path } => {
	const mark = isText(value) ? baselinesOf(value) : null
	return mark === null ? {} : { mark }
}

/** What in `value` is to be drawn, by what `type` says of it and what it holds. */
function shapesIn(type: TypeValue | null, value: unknown, row: string): Shape[] {
	const draw = drawOf(type)
	// What is drawn of a path is what is in it, which only a canvas needs to know.
	if (draw !== null) {
		return [
			isStyled(value)
				? // What is styled can be an area, as what is around something is, which is drawn as its outline.
					{ row, draw, value: isRect(value.path) ? outlineOf(value.path) : value.path.path, paint: value.paint, ...(isRect(value.path) || value.path.frame === undefined ? {} : { frame: value.path.frame }), ...markOf(value.path) }
				: isPath(value)
					? { row, draw, value: value.path, ...markOf(value) }
					: isRect(value)
						? { row, draw, value: outlineOf(value) }
						: draw === 'matrix'
							? // A matrix is where it takes the origin to, to look at: the rest of it is its handles.
								{ row, draw, value: [(value as Mat)[4], (value as Mat)[5]] }
							: { row, draw, value },
		]
	}
	if (type === null || !Array.isArray(value)) return []
	const { shape } = unwrapLazy(type)
	const elementType = (i: number): TypeValue | null =>
		shape.kind === 'vector'
			? shape.element
			: shape.kind === 'tuple'
				? (shape.elements[i] ?? shape.rest ?? null)
				: null
	// What comes first in a vector is in front, so it is drawn last.
	return [...value.entries()].reverse().flatMap(([i, element]) => shapesIn(elementType(i), element, row))
}

/** Turned by `angle` in degrees, around where everything is measured from. */
const turnedBy = ([x, y]: Vec, angle: number): Vec => {
	const [cos, sin] = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)]
	return [x * cos - y * sin, x * sin + y * cos]
}

/**
 * The box around all of what is at `rows` or in them, along axes turned by `angle`, in those
 * axes. Null if there is nothing there with a size to go around.
 */
export function boundsOfRows(
	shapes: readonly Shape[],
	rows: readonly string[],
	angle = 0
): readonly [Vec, Vec] | null {
	const [cos, sin] = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)]
	const intoBox: Mat = [cos, -sin, sin, cos, 0, 0]
	let box: [Vec, Vec] | null = null
	for (const { row, draw, value } of shapes) {
		if (!isOutlined(draw) && !isPlaced(draw)) continue
		if (!rows.some(of => row === of || row.startsWith(`${of}/`))) continue
		const [[left, top], [right, bottom]] =
			isPlaced(draw)
				? [turnedBy(value as Vec, -angle), turnedBy(value as Vec, -angle)]
				: bounds(angle === 0 ? (value as Path) : transform(value as Path, intoBox))
		if (!Number.isFinite(left) || !Number.isFinite(top)) continue
		box =
			box === null
				? [[left, top], [right, bottom]]
				: [
						[Math.min(box[0][0], left), Math.min(box[0][1], top)],
						[Math.max(box[1][0], right), Math.max(box[1][1], bottom)],
					]
	}
	// One place alone has nothing around it.
	return box !== null && box[0][0] === box[1][0] && box[0][1] === box[1][1] ? null : box
}

/** The corners of a box along axes turned by `angle`, on the canvas. */
export const cornersOfBox = ([[left, top], [right, bottom]]: readonly [Vec, Vec], angle = 0): Vec[] =>
	([[left, top], [right, top], [right, bottom], [left, bottom]] as Vec[]).map(at => turnedBy(at, angle))

/** As small as a box can be scaled, as what has gone to nothing has no way back. */
const LEAST_SCALE = 1e-3
/** What an angle goes by, with SHIFT. */
const TURN_STEP = 45
const WAYS = [-1, 0, 1] as const

/**
 * What turns something by the corners of the box around it. A corner goes to where it is pulled,
 * so that taking hold of one does not by itself turn anything, however it stands to what it turns around.
 */
export function cornerTurners(
	[[left, top], [right, bottom]]: readonly [Vec, Vec],
	angle: number,
	turning: Handle
): Handle[] {
	const pivot = turning.pivot!
	const facing = turning.angle ?? 0
	const fromCorner = (to: Vec, by: number): Vec => {
		const [x, y] = turnedBy([to[0] - pivot[0], to[1] - pivot[1]], by)
		return [pivot[0] + x, pivot[1] + y]
	}
	return WAYS.flatMap(wx =>
		WAYS.flatMap((wy): Handle[] => {
			if (wx === 0 || wy === 0) return []
			const at = turnedBy([wx < 0 ? left : right, wy < 0 ? top : bottom], angle)
			const by = facing - (Math.atan2(at[1] - pivot[1], at[0] - pivot[0]) * 180) / Math.PI
			return [
				{
					...turning,
					heldOn: undefined,
					outsideCorner: true,
					at,
					angle: (Math.atan2(wy, wx) * 180) / Math.PI + angle,
					...(turning.turnOf === undefined
						? {}
						: { turnOf: (to: Vec, how?: HandleDrag) => turning.turnOf!(fromCorner(to, by), how) }),
					to(to, from, how) {
						return turning.to(fromCorner(to, by), from, how)
					},
				},
			]
		})
	)
}

/**
 * The handles of the box around something, which is the same for everything, with what is on the
 * sides only for what can go by a different scale each way, as `box` has said.
 */
export function boxHandlesOf(
	[[left, top], [right, bottom]]: readonly [Vec, Vec],
	box: BoxAnswer,
	/** What moving all of it by as much comes to, for a side of a box with nothing across it. */
	move?: (delta: Vec) => readonly Change[]
): Handle[] {
	const angle = box.angle ?? 0
	const middle: Vec = [(left + right) / 2, (top + bottom) / 2]
	const placeOf = (way: -1 | 0 | 1, low: number, mid: number, high: number): number =>
		way < 0 ? low : way > 0 ? high : mid
	return WAYS.flatMap(wx =>
		WAYS.flatMap((wy): Handle[] => {
			if ((wx === 0 && wy === 0) || (box.even && (wx === 0 || wy === 0))) return []
			const at: Vec = [placeOf(wx, left, middle[0], right), placeOf(wy, top, middle[1], bottom)]
			const opposite: Vec = [placeOf(wx, right, middle[0], left), placeOf(wy, bottom, middle[1], top)]
			const isCorner = wx !== 0 && wy !== 0
			// A side of a box that is flat that way has nothing to scale: it moves all of it across instead.
			const flat = !isCorner && move !== undefined && (wx !== 0 ? left === right : top === bottom)
			if (flat) {
				const axis = wx !== 0 ? 0 : 1
				return [
					{
						kind: 'arrow',
						name: 'box',
						grip: true,
						at: turnedBy(at, angle),
						angle: (Math.atan2(wy, wx) * 180) / Math.PI + angle,
						to(toOnCanvas) {
							const by = turnedBy(toOnCanvas, -angle)[axis] - at[axis]
							return move(turnedBy(axis === 0 ? [by, 0] : [0, by], angle))
						},
					},
				]
			}
			return [
				{
					kind: isCorner ? 'point' : 'arrow',
					name: 'box',
					corner: isCorner,
					grip: !isCorner,
					at: turnedBy(at, angle),
					angle: (Math.atan2(wy, wx) * 180) / Math.PI + angle,
					to(toOnCanvas, _, how) {
						const to = turnedBy(toOnCanvas, -angle)
						const about = how?.symmetric ? middle : opposite
						const along = (i: 0 | 1, way: number): number => {
							const across = at[i] - about[i]
							return way === 0 || across === 0
								? 1
								: Math.max((to[i] - about[i]) / across, box.flattens ? 0 : LEAST_SCALE)
						}
						const [x, y] = [along(0, wx), along(1, wy)]
						const even = isCorner && (box.even || how?.even)
						const most = Math.max(x, y)
						return box.scaled(even ? most : x, even ? most : y, turnedBy(about, angle))
					},
				},
			]
		})
	)
}

/** What turns all of what is in a box around its middle, by as far as it is pulled round. */
function turningAll([[left, top], [right, bottom]]: readonly [Vec, Vec], box: BoxAnswer): Handle | null {
	const { turned } = box
	if (turned === undefined) return null
	const pivot = turnedBy([(left + right) / 2, (top + bottom) / 2], box.angle ?? 0)
	const turnOf = (to: Vec, how?: HandleDrag): number => {
		const by = (Math.atan2(to[1] - pivot[1], to[0] - pivot[0]) * 180) / Math.PI
		return how?.even ? Math.round(by / TURN_STEP) * TURN_STEP : by
	}
	return {
		kind: 'direction',
		rotates: true,
		across: true,
		// Places that go round come to more than a pointer says, and what lines up should stay so.
		fine: true,
		pivot,
		angle: 0,
		turnOf,
		to: (to, _, how) => turned(turnOf(to, how), pivot),
	}
}

/**
 * How near a handle of a box is to one of the grip's own for it to be that one: the bounds of what
 * is turned are worked out from its curves, a little off, and a handle there twice flickers as it turns.
 */
const SAME_HANDLE = 1e-3

/** The same grip, with the box around what is selected that it has for it, under what is its own. */
export function withBoxHandles<G extends { grip: Grip & { readonly transform: Mat }; rowOf: readonly string[] }>(
	held: G | null,
	shapes: readonly Shape[],
	rows: readonly string[],
	/** How far round what is selected has been turned, where nothing written says that. */
	turn = 0
): G | null {
	const [row] = rows
	const said = held?.grip.box
	if (held === null || row === undefined || said === undefined) return held
	if (held.grip.transform.join() !== IDENTITY.join()) return held
	const several = said.across === true
	// What turns it of its own, but for one that is apart from the box, as a gizmo's is.
	const turnsIt = ({ rotates, pivot, apart }: Handle): boolean => rotates === true && pivot !== undefined && apart !== true
	const hasItsOwn = !several && held.grip.handles.some(turnsIt)
	// Along axes that are turned, one scale each way would not be what it looks like.
	const answer: BoxAnswer =
		said.angle === undefined && !hasItsOwn && turn % 360 !== 0 ? { ...said, angle: turn, even: true } : said
	const around = boundsOfRows(shapes, rows, answer.angle ?? 0)
	if (around === null) return held
	const own = held.grip.handles.flatMap(({ at }) => (at === undefined ? [] : [at]))
	// Where it has one of its own already, that says more than a box can.
	const handles = boxHandlesOf(around, answer, held.grip.move)
		.map(handle => (several ? { ...handle, across: true } : handle))
		.filter(({ at }) => !own.some(place => Math.hypot(place[0] - at![0], place[1] - at![1]) < SAME_HANDLE))
	// What turns it goes to the corners of the box, and what it was held out on goes with it.
	const turning = several
		? (turningAll(around, answer) ?? undefined)
		: (held.grip.handles.find(turnsIt) ??
			(answer.round ? undefined : (turningAll(around, answer) ?? undefined)))
	const turners = turning ? cornerTurners(around, answer.angle ?? 0, turning) : []
	const kept = held.grip.handles.map(handle => handle !== turning)
	return {
		...held,
		grip: {
			...held.grip,
			box: answer,
			handles: [...handles, ...turners, ...held.grip.handles.filter((_, i) => kept[i])],
			guides: held.grip.guides.filter(guide => guide !== turning?.heldOn),
		},
		rowOf: [...handles.map(() => row), ...turners.map(() => row), ...held.rowOf.filter((_, i) => kept[i])],
	}
}

/** What goes on and on, so is not found by where it is: it is drawn in its place among the layers, and taken from their list. */
const NOT_SHAPES: ReadonlySet<string> = new Set(['solid', 'graphPaper', 'axes'])

export const sceneOf = (root: AST, env: Env): Shape[] =>
	drawnIn(root, env).filter(({ draw }) => !NOT_SHAPES.has(draw))

/**
 * Whether the row at `row` has anything to do with what is drawn: it is drawn, holds what is, or
 * is a part of what is. A number or a function among layers is none of these: it is only there
 * for the rest to go by.
 */
export function isDrawnAt(root: AST, env: Env, row: string): boolean {
	return drawnIn(root, env).some(
		({ row: drawn }) => drawn === row || drawn.startsWith(`${row}/`) || row.startsWith(`${drawn}/`)
	)
}

/**
 * What is hidden of the rows at `rows`, and of what they hold. It is not drawn, but what is
 * selected still has to be seen, to be taken hold of.
 */
export const hiddenShapesOf = (root: AST, env: Env, rows: readonly string[]): Shape[] =>
	rows.length === 0
		? []
		: drawnIn(root, env, true).filter(
				({ row, draw }) =>
					!NOT_SHAPES.has(draw) && rows.some(path => row === path || row.startsWith(`${path}/`))
			)

/**
 * The color of the solid in front of all others, which is what the window goes by and what
 * things are marked on the canvas to be seen on. Null if there is none.
 */
export function solidOf(root: AST, env: Env): string | null {
	const color = drawnIn(root, env)
		.filter(({ draw }) => draw === 'solid')
		.at(-1)?.value
	return typeof color === 'string' ? color : null
}

/** Whether the row at `row` is said of the canvas, so has no fill or line to give it. */
export const isOfCanvasAt = (root: AST, env: Env, row: string): boolean =>
	shapesAtRow(drawnIn(root, env)).get(row)?.some(({ draw }) => NOT_SHAPES.has(draw)) ?? false

export const solidRowsIn = (root: AST, env: Env, hidden: boolean): Shape[] =>
	drawnIn(root, env, hidden).filter(({ draw }) => draw === 'solid')

/** A row of a program that fills the canvas with a color. */
export const solidCall = (color: string): AST => parse(`(solid ${JSON.stringify(color)})`)

export const graphPaperRowsIn = (root: AST, env: Env, hidden: boolean): Shape[] =>
	drawnIn(root, env, hidden).filter(({ draw }) => draw === 'graphPaper')

/** The graph paper the canvas shows, by the last that says so. Null if nothing does. */
export const graphPaperOf = (root: AST, env: Env): GraphPaperValue | null =>
	(graphPaperRowsIn(root, env, false).at(-1)?.value as GraphPaperValue | undefined) ?? null

/** A row of a program that says what of a graph paper to show. */
export const graphPaperCall = (kind: GraphPaperKind): AST => parse(`(graphPaper ${JSON.stringify(kind)})`)

export const axesRowsIn = (root: AST, env: Env, hidden: boolean): Shape[] =>
	drawnIn(root, env, hidden).filter(({ draw }) => draw === 'axes')

/** A row of a program that draws the axes. */
export const axesCall = (): AST => parse('(axes @[0 0])')

/**
 * What is drawn that there is anything on to snap to: the shapes, and the axes, which are not
 * found by where they are, but whose origin and lines are places all the same.
 */
export const snappableIn = (root: AST, env: Env): Shape[] => [...sceneOf(root, env), ...axesRowsIn(root, env, false)]

const drawnMemo = [new WeakMap<AST, WeakMap<object, readonly Shape[]>>(), new WeakMap<AST, WeakMap<object, readonly Shape[]>>()] as const
const atRowMemo = new WeakMap<readonly Shape[], ReadonlyMap<string, readonly Shape[]>>()

/** What is drawn in `shapes` by each row, as much is asked of each of a great many rows. */
function shapesAtRow(shapes: readonly Shape[]): ReadonlyMap<string, readonly Shape[]> {
	const known = atRowMemo.get(shapes)
	if (known !== undefined) return known
	const atRow = new Map<string, Shape[]>()
	for (const shape of shapes) {
		const others = atRow.get(shape.row)
		if (others === undefined) atRow.set(shape.row, [shape])
		else others.push(shape)
	}
	atRowMemo.set(shapes, atRow)
	return atRow
}

/**
 * What the program draws, or else what it would if nothing were hidden, of what is. A program
 * is never changed, only replaced, so that this is worked out once for each that is asked about.
 */
function drawnIn(root: AST, env: Env, hidden = false): readonly Shape[] {
	if (env === null) return workedOutDrawn(root, env, hidden)
	const memo = drawnMemo[hidden ? 1 : 0]
	let ofRoot = memo.get(root)
	if (ofRoot === undefined) memo.set(root, (ofRoot = new WeakMap()))
	let shapes = ofRoot.get(env)
	if (shapes === undefined) ofRoot.set(env, (shapes = workedOutDrawn(root, env, hidden)))
	return shapes
}

function workedOutDrawn(root: AST, env: Env, hidden: boolean): readonly Shape[] {
	const visit = (block: AST, blockEnv: Env, parent: string, inHidden: boolean): Shape[] => {
		const node = bare(block)
		// What is drawn is what a block's vector holds, however it is bound. What comes first is
		// in front, as it is on top in a list of layers, so it is drawn last.
		const elements =
			node.kind === 'vec' ? node.elements : node.kind === 'let' ? (layersVectorOf(node)?.vector.elements ?? null) : null
		if (elements === null) return []
		const slots = new Map(viewOf(node, blockEnv).slots.map(slot => [slot.key, slot]))
		return [...elements.entries()].reverse().flatMap(([i, element]) => {
			const name = nameOf(element)
			const key = name !== null ? `binding:${name}` : node.kind === 'vec' ? `${i}` : `element:${i}`
			const slot = slots.get(key)
			if (slot === undefined) return []
			const isOut = inHidden || isHidden(slot.ast)
			if (isOut && !hidden) return []
			const row = parent === '' ? slot.key : `${parent}/${slot.key}`
			if (isGroup(slot.ast) || isVecOfDrawn(slot.ast, slot.env)) return visit(slot.ast, slot.env, row, isOut)
			const board = artboardAt(slot.ast, slot.env)
			if (board !== null) {
				const own: Shape[] = isOut !== hidden ? [] : [artboardShape(row, board.value)]
				const on = viewOf(board.call, slot.env).slots.find(({ key }) => key === `arg${ARTBOARD_LAYERS}`)
				if (on === undefined) return own
				const m = artboardMatrixOf(board.value)
				const clip = board.value.clip ? outlineOfArtboard(board.value) : undefined
				const inner = visit(on.ast, on.env, `${row}/${on.key}`, isOut).map(shape => movedBy(shape, m))
				return [...own, ...(clip === undefined ? inner : inner.map(shape => clippedBy(shape, clip)))]
			}
			if (isOut !== hidden) return []
			const value = evaluate(readByName(slot.ast), slot.env).value
			return shapesIn(infer(readByName(slot.ast), slot.env), value, row)
		})
	}
	const kind = bare(root).kind
	return kind === 'let' || kind === 'vec' ? visit(root, env, '', false) : []
}

/** A thing a program holds, among what it draws or what that goes by, and the coordinates it is in. */
export interface ElementHeld {
	readonly row: string
	readonly ast: AST
	readonly env: Env
	/** From the coordinates it is in to the canvas's: an artboard's are from its corner. */
	readonly within: Mat
}

/**
 * All that a program holds, whether it is drawn or not, and what its groups and artboards hold,
 * each with the coordinates it is in.
 */
export function elementsHeldIn(root: AST, env: Env): ElementHeld[] {
	const visit = (block: AST, blockEnv: Env, parent: string, within: Mat): ElementHeld[] => {
		const node = bare(block)
		const elements =
			node.kind === 'vec' ? node.elements : node.kind === 'let' ? (layersVectorOf(node)?.vector.elements ?? null) : null
		if (elements === null) return []
		const slots = new Map(viewOf(node, blockEnv).slots.map(slot => [slot.key, slot]))
		return [...elements.entries()].flatMap(([i, element]) => {
			const name = nameOf(element)
			const slot = slots.get(name !== null ? `binding:${name}` : node.kind === 'vec' ? `${i}` : `element:${i}`)
			if (slot === undefined) return []
			const row = parent === '' ? slot.key : `${parent}/${slot.key}`
			const own: ElementHeld = { row, ast: slot.ast, env: slot.env, within }
			if (isGroup(slot.ast) || isVecOfDrawn(slot.ast, slot.env)) return [own, ...visit(slot.ast, slot.env, row, within)]
			const board = artboardAt(slot.ast, slot.env)
			const on = board && viewOf(board.call, slot.env).slots.find(({ key }) => key === `arg${ARTBOARD_LAYERS}`)
			if (!board || !on) return [own]
			const inside = mat2d.mul(within, artboardMatrixOf(board.value)) as unknown as Mat
			return [own, ...visit(on.ast, on.env, `${row}/${on.key}`, inside)]
		})
	}
	const kind = bare(root).kind
	return kind === 'let' || kind === 'vec' ? visit(root, env, '', IDENTITY) : []
}

/** The call of an artboard that `ast` is, and what it comes to, if it is one. */
function artboardAt(ast: AST, env: Env): { readonly call: CallAST; readonly value: ArtboardValue } | null {
	const node = bare(ast)
	if (node.kind !== 'call') return null
	const head = evaluate(node.head, enterNode(node, env)).value
	if (!makesArtboard(head)) return null
	const { value } = evaluate(readByName(ast), env)
	return isArtboard(value) ? { call: node, value } : null
}

/** Whether the row at `row` is an artboard. */
export const isArtboardRow = (root: AST, env: Env, row: string): boolean => {
	const found = rowAt(root, env, row)
	return found !== null && artboardAt(found.node, found.env) !== null
}

/** The artboard at `row`, as it is, if it is one. */
export function artboardOfRow(root: AST, env: Env, row: string): ArtboardValue | null {
	const found = rowAt(root, env, row)
	if (found === null) return null
	const board = artboardAt(found.node, found.env)
	if (board === null) return null
	// What it is measured in is what is around it, an artboard on an artboard being on that.
	return found.transform.join() === IDENTITY.join() ? board.value : null
}

const artboardMatrixOf = ({ area }: ArtboardValue): Mat => [1, 0, 0, 1, area.origin[0], area.origin[1]]

const outlineOfArtboard = ({ area }: ArtboardValue): Path =>
	rectangle(area.origin, [area.origin[0] + area.size[0], area.origin[1] + area.size[1]])

/** What is drawn of an artboard itself: its area, filled. */
const artboardShape = (row: string, board: ArtboardValue): Shape => ({
	row,
	draw: 'artboard',
	value: outlineOfArtboard(board),
	paint: { ...NO_PAINT, fill: board.fill, stroke: 'none' },
})

/** `shape`, where it is on the canvas once what it is in has been moved by `m`. */
function movedBy(shape: Shape, m: Mat): Shape {
	const clip = shape.clip === undefined ? {} : { clip: transform(shape.clip, m) }
	if (isOutlined(shape.draw)) return { ...shape, value: transform(shape.value as Path, m), ...(shape.mark ? { mark: transform(shape.mark, m) } : {}), ...clip }
	if (isPlaced(shape.draw)) return { ...shape, value: vec2.transformMat2d(shape.value as Vec, m as unknown as mat2d) as unknown as Vec, ...clip }
	if (shape.draw === 'line') {
		const [through, direction] = shape.value as StraightLine
		return { ...shape, value: [vec2.transformMat2d(through, m as unknown as mat2d) as unknown as Vec, direction], ...clip }
	}
	if (shape.draw === 'ray') {
		return { ...shape, value: Ray.transform(shape.value as Ray, m as unknown as mat2d) ?? shape.value, ...clip }
	}
	return { ...shape, ...clip }
}

/** `shape`, cut off by `clip` as well as by whatever it was. */
const clippedBy = (shape: Shape, clip: Path): Shape => ({ ...shape, clip: shape.clip ?? clip })

/**
 * Whether a node is a vector of what each draws something, with no names, as what a spray comes to
 * once it has been worked out. Each is a row of its own, as they are in a group.
 */
export function isVecOfDrawn(ast: AST, env: Env): boolean {
	const node = bare(ast)
	if (node.kind !== 'vec' || node.elements.length === 0) return false
	if (drawOf(infer(readByName(ast), env)) !== null) return false
	return viewOf(node, env).slots.every(({ ast: element, env: elementEnv }) => {
		if (isHidden(element)) return true
		const value = evaluate(readByName(element), elementEnv).value
		return shapesIn(infer(readByName(element), elementEnv), value, '').length > 0
	})
}

/** All that is drawn in the end, in that order: what is on the canvas, and what it is on. */
export const paintedIn = (root: AST, env: Env): readonly Shape[] => drawnIn(root, env)

/** Whether the row at `row` draws something of its own, or would if it were not hidden. */
export const drawsAt = (root: AST, env: Env, row: string): boolean =>
	shapesAtRow(drawnIn(root, env)).has(row) || shapesAtRow(drawnIn(root, env, true)).has(row)

/**
 * Source as it is written now, from when things went by other names: what fills a canvas was a
 * `background`, what is laid over it a `grid` that could say it had nothing to lay, and a stop
 * on a Dubins path four numbers in a row, and lines out from a center a function of their own.
 * A program with its own of those names keeps them.
 */
export function writtenAsNow(source: string): string {
	const renamed = (text: string, old: string, name: string, hiddenAs: string): string =>
		new RegExp(`(?<![\\w.-])${old}\\s*=\\s*\\(=>`).test(text)
			? text
			: text
					.replaceAll(`(${old} "none")`, `#_(${name} ${hiddenAs})`)
					.replaceAll(`(${old} `, `(${name} `)
					.replaceAll(`(${old})`, `(${name})`)
	const num = '-?[\\d.]+(?:e-?\\d+)?'
	const flatRow = new RegExp(`\\[\\s*(${num})\\s+(${num})((?:\\s+${num})*)\\s*\\]`, 'g')
	// Lines out from a center came to a group of them, each with what the whole was styled by.
	const rowOfLines = /\[\s*([^\s\][]+)\s+([^\s\][]+)\s+([^\s\][]+)\s*\]/g
	const round = (n: number): number => Math.round(n * 100) / 100
	const radial = (x: string, y: string, rows: string, styled: (line: string) => string): string => {
		const lines = [...rows.matchAll(rowOfLines)].map(([, angle, from, to], i) => {
			const radians = (Number(angle) * Math.PI) / 180
			const at = (along: string): string =>
				`[${round(Number(x) + Math.cos(radians) * Number(along))} ${round(Number(y) + Math.sin(radians) * Number(along))}]`
			return `line${i + 1} = ${styled(`(path.line ${at(from!)} ${at(to!)})`)}`
		})
		return `[${lines.join(' ')}]`
	}
	const radialCall = `\\(path\\.radial\\s+\\[\\s*(${num})\\s+(${num})\\s*\\]\\s+\\[((?:\\s*\\[\\s*${num}\\s+${num}\\s+${num}\\s*\\])*)\\s*\\]\\)`
	const renamedAll = renamed(renamed(source, 'background', 'solid', '"#ffffff"'), 'grid', 'graphPaper', '"dots"')
		// A point moved by as much was nudged, and is offset now, as it holds two apart.
		.replaceAll('(vec2.nudge ', '(vec2.offset ')
		.replace(new RegExp(`\\(style\\s+${radialCall}([^()]*)\\)`, 'g'), (_, x, y, rows, rest) =>
			radial(x, y, rows, line => `(style ${line}${rest})`)
		)
		.replace(new RegExp(radialCall, 'g'), (_, x, y, rows) => radial(x, y, rows, line => line))
		.replaceAll('(path.style ', '(style ')
		.replaceAll('/topLeft', '/origin')
		.replaceAll('topLeft=', 'origin=')
		.replace(/\(path\.dubinsChain\s+\[((?:\s*\[[^[\]()]*\])*)\s*\]/g, (call, rows: string) =>
			call.replace(rows, rows.replace(flatRow, '[[$1 $2]$3]'))
		)
	// How a path is drawn was said to `style` itself, and is a record it is given.
	return withPaintRecords(renamedAll)
}

/**
 * A program as it is written now, with what it draws as named elements of the vector it ends
 * with, `main = [...]`, which is what it comes to. Before, a program drew its bindings, in
 * their order, or those its vector held by name; and a group was a block like that. What a
 * vector held by name goes there under that name, a binding that drew goes there too, what
 * was drawn last coming first, and what only is bound stays where it was.
 */
export function withLayersFromOrder(root: AST, env: Env): AST {
	const holding = (block: LetAST, blockEnv: Env): { kept: (readonly [string, AST])[]; held: AST[] } => {
		const inside = pushLetFrame(block, blockEnv)
		const values = new Map(block.bindings)
		// What the block's own vector holds of its bindings, once, by name, goes there.
		const elements = block.body?.kind === 'vec' ? block.body.elements : null
		const taken = new Set<string>()
		const held: AST[] = []
		if (elements !== null) {
			for (const element of elements) {
				const name = element.kind === 'sym' && values.has(element.name) && !taken.has(element.name) ? element.name : null
				if (name === null) {
					held.push(asGroup(element, inside))
					continue
				}
				taken.add(name)
				held.push(named(name, asGroup(values.get(name)!, inside)))
			}
		} else if (block.body === null) {
			// What drew went by the order of the bindings, the last on top, which is first now.
			for (const [name, value] of [...block.bindings].reverse()) {
				const node = bare(value)
				const read = readByName(value)
				const draws =
					(node.kind === 'let' && node.body === null) ||
					shapesIn(infer(read, inside), evaluate(read, inside).value, name).length > 0
				if (!draws) continue
				taken.add(name)
				held.push(named(name, asGroup(value, inside)))
			}
		}
		return { kept: block.bindings.filter(([name]) => !taken.has(name)), held }
	}
	/** A group from before, a block holding what it draws, as the vector it is now. */
	const asGroup = (value: AST, at: Env): AST => {
		const node = bare(value)
		if (node.kind !== 'let' || (node.body !== null && node.body.kind !== 'vec') || layersVectorOf(node)?.name) return value
		const { kept, held } = holding(node, at)
		const group = kept.length === 0 ? new VecAST(held) : new LetAST(kept, new VecAST(held))
		return value.kind === 'meta' ? new MetaAST(value.metadata, group) : group
	}
	const node = bare(root)
	if (node.kind !== 'let' && node.kind !== 'vec') return root
	if (node.kind === 'vec') return root
	if (node.kind === 'let') {
		const layered = layersVectorOf(node)
		if (layered !== null && layered.name !== null) return asVector(root, env)
		if (node.body !== null && node.body.kind !== 'vec') return root
	}
	const { kept, held } = holding(node, env)
	const program = new LetAST([...kept, [MAIN, new VecAST(held)]], null)
	// What a path from the root went to by its name is in what the program draws now.
	return asVector(
		held.reduce<AST>((moved, element) => {
			const name = nameOf(element)
			return name === null ? moved : withPathsMoved(moved, env, [name], [MAIN, name])
		}, program),
		env
	)
}

/**
 * A program that was a block ending with `main = [...]`, as the vector it is now: what it only
 * bound is named ahead of what it draws, and a path from the root that went by way of `main` goes
 * there without it.
 */
function asVector(root: AST, env: Env): AST {
	const node = bare(root)
	if (node.kind !== 'let') return root
	const layered = layersVectorOf(node)
	if (layered === null || layered.name === null) return root
	const { name: main, vector } = layered
	const moved = vector.elements.reduce<AST>((program, element) => {
		const name = nameOf(element)
		return name === null ? program : withPathsMoved(program, env, [main, name], [name])
	}, node)
	const block = bare(moved)
	const now = block.kind === 'let' ? layersVectorOf(block) : null
	if (block.kind !== 'let' || now === null) return root
	const bound = block.bindings.filter(([name]) => name !== now.name)
	const all = (hidden: ReadonlySet<string>): VecAST =>
		new VecAST([...bound.map(([name, value]) => named(name, hidden.has(name) && !isHidden(value) ? hide(value) : value)), ...now.vector.elements])
	// What was only bound was not drawn, whatever it was: a shape among them is there and out of sight,
	// as it was, for the rest to go by.
	const whole = all(new Set())
	const drawn = new Set(drawnIn(whole, env).map(({ row }) => row.split('/')[0]!))
	const shown = bound.map(([name]) => name).filter(name => drawn.has(`binding:${name}`))
	return shown.length === 0 ? whole : all(new Set(shown))
}

/**
 * The row of the call that a function has been gone into by, if it has: its body is then worked on
 * as that call has it, each parameter being what the call gives it, rather than as it is for no
 * call in particular, where each is only what its type has to begin with.
 */
export const callGoneInto = shallowRef<string | null>(null)

/** The body of `fn` as the call it has been gone into by has it, if it is by a call to it. */
function bodyGoneInto(root: AST, env: Env, fn: FnAST): { node: AST; env: Env } | null {
	const row = callGoneInto.value
	// A call that is itself in the body of a function is where no row gets to.
	if (row === null || row.split('/').includes(BODY)) return null
	const found = rowAt(root, env, row)
	const body = found && bodyOfCall(found.node, found.env)
	return body && body.fn === fn ? body : null
}

/** The row of a function, which is one where it is bound at the top of a program. */
function rowOfFn(root: AST, env: Env, fn: FnAST): string | null {
	return viewOf(root, env).slots.find(slot => bare(slot.ast) === fn)?.key ?? null
}

/**
 * The call that the last of `isolation` was gone into by, if it is a function: the row before
 * it, which is a call to it.
 */
export function callGoneThrough(root: AST, env: Env, isolation: readonly string[]): string | null {
	for (let i = isolation.length - 2; i >= 0; i--) {
		const found = rowAt(root, env, isolation[i]!)
		const body = found && bodyOfCall(found.node, found.env)
		if (body && rowOfFn(root, env, body.fn) === isolation[i + 1]) return isolation[i]!
	}
	return null
}

const MAX_CALLS = 32

/**
 * The body of the function a call is to, if that is one written in a program, with what it sees
 * there: each parameter being what this call gives it.
 */
function bodyOfCall(node: AST, env: Env): { node: AST; env: Env; fn: FnAST } | null {
	const call = bare(node)
	if (call.kind !== 'call') return null
	const inside = enterNode(call, env)
	const head = evaluate(call.head, inside).value
	if (!isGlispClosure(head) || head.ast.body === null) return null
	return { node: head.ast.body, env: bodyEnv(head, call, inside), fn: head.ast }
}

/** Whether what sees `env` is in the body of a function. */
const isInBody = (env: Env): boolean => {
	for (let frame = env; frame !== null; frame = frame.parent) if (frame.ast.kind === 'fn') return true
	return false
}

/** Whether what sees `env` is written in a function that has not been gone into, which other calls share. */
const isSharedAt = (env: Env, open: ReadonlySet<FnAST>): boolean => {
	for (let frame = env; frame !== null; frame = frame.parent) {
		if (frame.ast.kind === 'fn') return !open.has(frame.ast)
	}
	return false
}

/**
 * What the function that `node` calls says of how a call to it is taken hold of, as `handles` in
 * the metadata where it is defined: a function of its parameters. Null if it says nothing.
 */
function handlesSaidOf(node: AST, env: Env, key = 'handles'): unknown {
	const call = bare(node)
	if (call.kind !== 'call' || call.head.kind !== 'sym') return null
	const defined = lookupBareName(call.head.name, enterNode(call, env))
	if (defined === null || 'message' in defined || defined.ast.kind !== 'meta') return null
	const said = defined.ast.metadata.get(key)
	if (said === undefined) return null
	const { value } = evaluate(said, defined.env)
	return isGlispClosure(value) ? value : null
}

/**
 * Where a node in the body of a function is written, for a call to it: a parameter is what the
 * call gives it, and a name from outside is what it is bound to there. Anything else is itself.
 */
function writtenFor(start: AST, startEnv: Env): { node: AST; env: Env } {
	let node = start
	let env = startEnv
	while (node.kind === 'sym' && isInBody(env)) {
		const target = lookupBareName(node.name, env)
		if (target === null || target.ast === node) break
		node = target.ast
		env = target.env
	}
	return { node, env }
}

/** What a name comes to, in the program, however many names away, or a path to a call. */
function follow(start: AST, startEnv: Env): { node: AST; env: Env } | null {
	let node = start
	let env = startEnv
	// A function that only calls itself has no end to come to.
	let calls = 0
	for (let reached = bare(node); ; reached = bare(node)) {
		// A block is what it comes to, seen from inside it: what it ends with, or the last it names.
		if (reached.kind === 'let') {
			const end = reached.body ?? reached.bindings.at(-1)?.[1]
			if (end === undefined) break
			env = enterNode(reached, env)
			node = end
			continue
		}
		if (reached.kind !== 'sym' && reached.kind !== 'path') {
			// A call to a function written in the program is what its body is, given what it is given.
			// But one that says how it is taken hold of is taken as it says, and not by what is in it.
			const body = calls++ < MAX_CALLS && handlesSaidOf(node, env) === null ? bodyOfCall(node, env) : null
			if (body === null) break
			node = body.node
			env = body.env
			continue
		}
		const target =
			reached.kind === 'sym' ? lookupBareName(reached.name, env) : pathTarget(reached.segments, env)
		if (target === null || 'message' in target || target.ast === node) {
			return reached.kind === 'sym' ? null : { node, env }
		}
		// Where else a path goes is a place of its own, which is itself what can be held.
		if (reached.kind === 'path' && bare(target.ast).kind !== 'call') return { node, env }
		node = target.ast
		env = target.env
	}
	return { node, env }
}

/**
 * What a call is given, as what it takes: what failed to come to anything is the default,
 * in each place, as it is for the call itself, so that there is always something to hold.
 */
const argsOf = (call: CallAST, env: Env) => {
	const inside = enterNode(call, env)
	const head = evaluate(call.head, inside).value
	const { paramTypes = [], variadicTail } = (isTypedHostFn(head) ? head : {}) as Partial<TypedHostFn>
	const names = call.kwargs === undefined ? [] : (callParameters(call, inside)?.names ?? [])
	// What a function of the program's own can be called without is what its type falls back to, as
	// it is in the call: so that what says how the call is held is given all of what it goes by.
	const params = isGlispClosure(head) ? head.ast.params : []
	const leftOut = (i: number): unknown => {
		const param = params[i]
		if (param === undefined || !param.optional || param.variadic) return undefined
		return resolveTypeSlot(param.type, (head as GlispClosure).capturedEnv)?.default
	}
	return {
		inside,
		head,
		args: Array.from({ length: Math.max(call.args.length, names.length, params.length) }, (_, i) => {
			const arg = call.args[i] ?? (names[i] === undefined ? undefined : call.kwargs?.get(names[i]!))
			if (arg === undefined) return leftOut(i)
			const { value } = evaluate(arg, inside)
			const type = paramTypes[i] ?? variadicTail
			return type === undefined ? value : coerceTo(type, value)
		}),
	}
}

/** How `start` can be taken hold of, or null if it is nothing of the kind. */
function gripAtNode(start: AST, startEnv: Env, root: AST, rootEnv: Env, open: ReadonlySet<FnAST> = NONE_OPEN): Grip | null {
	const found = follow(start, startEnv)
	if (found === null) return null
	const grip = gripOfNode(found.node, found.env, root, rootEnv, open)
	if (grip === null || grip.handles.length === 0) return grip
	if (drawOf(infer(readByName(found.node), found.env)) !== 'point') return grip
	return asPointHeld(grip, evaluate(readByName(found.node), found.env).value as Vec)
}

/**
 * What comes to a point looks like one where it is, a crosshair, whatever its handle there does:
 * and what has no handle there has one of a point, to take all of it by.
 */
function asPointHeld(grip: Grip, at: Vec): Grip {
	const isThere = (handle: Handle): boolean =>
		handle.at !== undefined && Math.hypot(handle.at[0] - at[0], handle.at[1] - at[1]) <= SAME_END
	if (!grip.handles.some(isThere)) return { ...grip, handles: [...gripOfPoint(at).handles, ...grip.handles] }
	return {
		...grip,
		handles: grip.handles.map(handle => (isThere(handle) && handle.kind !== 'translate' ? { ...handle, crosshair: true as const } : handle)),
	}
}

const NONE_OPEN: ReadonlySet<FnAST> = new Set()

function gripOfNode(node: AST, env: Env, root: AST, rootEnv: Env, open: ReadonlySet<FnAST>): Grip | null {
	const call = bare(node)
	if (call.kind === 'call' && call.head.kind === 'sym' && call.head.name === '|>') return gripOfPipe(call, env, root, rootEnv, open)
	if (call.kind === 'call') {
		const { inside, head, args } = argsOf(call, env)
		const grip = gripOf(
			head,
			args,
			i => {
				const arg = call.args[i]
				const inner = arg === undefined ? null : gripAtNode(arg, inside, root, rootEnv, open)
				return inner === null ? null : under(i, inner)
			},
			i => {
				const arg = call.args[i]
				return arg !== undefined && isProportional(arg, inside)
			},
			i => {
				// What is not said yet can be said. Otherwise, only working it out can tell.
				const arg = call.args[i]
				const value = arg === undefined ? null : evaluate(arg, inside).value
				// What is pinned where it is written stays, whatever it is, as a matrix does.
				if (arg !== undefined && isPinned(arg)) return false
				// A number, or a place, which is two of them: anything else is not asked about.
				const isPlace = Array.isArray(value) && value.length === 2 && value.every(n => typeof n === 'number')
				if (typeof value !== 'number' && !isPlace) return true
				const other = typeof value === 'number' ? value + 1 : (value as number[]).map(n => n + 1)
				// In a function, it is where a call has it: what the call gives, or what is written there.
				const at = writtenFor(arg!, inside)
				return solve(root, rootEnv, at.node, other, { open, at: () => at }).ast !== null
			}
		)
		if (grip !== null) return grip
		const said = handlesSaidOf(node, env)
		if (isGlispClosure(said)) {
			const told = gripSaid(said, args, said.capturedEnv)
			// And what it says to the box around it, if it says that as well.
			const box = told === null ? null : boxSaid(handlesSaidOf(node, env, 'box'), args)
			if (told !== null) return box === null ? told : { ...told, box }
		}
		// What is cast to a point has the handles of what it is, if that has any, as `lerp` has
		// its ends and how far along: and is otherwise a point, all of it, to be taken anywhere.
		const [cast] = call.args
		if (isCoerce(call) && cast !== undefined) {
			const inner = gripAtNode(cast, inside, root, rootEnv, open)
			if (inner !== null && inner.handles.length > 0) return under(0, inner)
		}
	}
	const value = evaluate(readByName(node), env).value
	if (drawOf(infer(readByName(node), env)) === 'point') return gripOfPoint(value as Vec)
	return call.kind === 'call' ? NO_GRIP : null
}

/** Where what came through the steps before goes, among what a step is given, while it is held: no argument of any. */
const CAME = -1

/**
 * `grip`, with only what it changes of what came to it through the steps before: what goes to the
 * step's own arguments is written inside the function the step is, which nothing here reaches.
 * Null for a change of something else, where `strict`, as moving it would then not move all of it.
 */
function cameThrough(changes: readonly Change[], strict: boolean): Change[] | null {
	const came = changes.filter(({ route }) => route[0] === CAME)
	if (strict && came.length !== changes.length) return null
	return came.map(({ route, value, ...rest }) => ({ ...rest, route: route.slice(1), value }))
}

/**
 * How a pipe is taken hold of: as what goes into it, through each of its steps in turn, as each
 * of those is held where what comes to it is one of its arguments. So moving it moves what goes
 * in, as long as each step moves along with that, and the box around it scales what goes in.
 * A step that is no function written out, or one that would have to change of itself too, has the
 * pipe go no further than that: it is then not moved, rather than moved by half.
 */
function gripOfPipe(call: CallAST, env: Env, root: AST, rootEnv: Env, open: ReadonlySet<FnAST>): Grip | null {
	const inside = enterNode(call, env)
	const [input, ...steps] = call.args
	if (input === undefined) return null
	const first = gripAtNode(input, inside, root, rootEnv, open)
	if (first === null) return null
	let grip: Grip | null = under(0, first)
	let came = evaluate(input, inside).value
	for (const written of steps) {
		if (grip === null) break
		const step = bare(written)
		// A function by its name takes what comes as the first of what it takes, and `#(f … % …)` where `%` is.
		const body = written.kind === 'meta' && written.metadata.get(LAMBDA) !== undefined ? bare(written.expr) : null
		const at = body?.kind === 'call' ? body.args.findIndex(arg => arg.kind === 'sym' && arg.name === '%') : step.kind === 'sym' || step.kind === 'path' || step.kind === 'access' ? 0 : -1
		if (at < 0) {
			grip = null
			break
		}
		const head = body?.kind === 'call' ? body.head : step
		const given = body?.kind === 'call' ? body.args.map((arg, i) => (i === at ? host(came) : arg)) : [host(came)]
		const held = gripOf(
			argsOf(new CallAST(head, given), inside).head,
			argsOf(new CallAST(head, given), inside).args,
			i => (i === at ? under(CAME, grip!) : null),
			() => false,
			i => i === at
		)
		if (held === null) {
			grip = null
			break
		}
		grip = throughStep(held)
		came = evaluate(new CallAST(head, given), inside).value
	}
	return grip ?? { handles: [], guides: [] }
}

/** What a step's grip comes to, as a grip of the pipe: only what goes back to what came through it. */
function throughStep(held: Grip): Grip {
	const { move, box } = held
	const handles = held.handles.flatMap(handle => {
		// What only changes the step itself is none of the pipe's to take hold of.
		const at = handle.at
		if (at !== undefined && handle.to(at, at).length > 0 && cameThrough(handle.to(at, at), false)!.length === 0) return []
		return [{ ...handle, parts: undefined, means: undefined, to: (to: Vec, from: Vec, how?: HandleDrag) => cameThrough(handle.to(to, from, how), false)! }]
	})
	return {
		guides: held.guides,
		...(held.sources === undefined ? {} : { sources: held.sources }),
		...(held.snaps === undefined ? {} : { snaps: held.snaps }),
		...(held.marks === undefined ? {} : { marks: held.marks.filter(({ route }) => route[0] === CAME).map(mark => ({ ...mark, route: mark.route.slice(1) })) }),
		handles,
		// It moves only where all of what moves it is what came through: otherwise, not at all.
		...(move === undefined ? {} : (() => {
			const moved = (delta: Vec) => cameThrough(move(delta), true)
			return moved([1, 1]) === null ? {} : { move: (delta: Vec) => moved(delta) ?? [] }
		})()),
		// And it is scaled by scaling that, which is as near as it comes to scaling what it comes to.
		...(box === undefined
			? {}
			: {
					box: {
						...box,
						scaled: (x: number, y: number, about: Vec) => cameThrough(box.scaled(x, y, about), false)!,
						...(box.turned === undefined ? {} : { turned: (by: number, about: Vec) => cameThrough(box.turned!(by, about), false)! }),
					},
				}),
	}
}

/** The node of a row, and where the program's coordinates are for it. */
function rowAt(
	root: AST,
	env: Env,
	row: string
): { node: AST; env: Env; transform: Mat; open: ReadonlySet<FnAST> } | null {
	let node = root
	let nodeEnv = env
	let transform: Mat = IDENTITY
	/** The functions gone into on the way, by a call to each. */
	const open = new Set<FnAST>()
	for (const key of row.split('/').filter(part => part !== '')) {
		const call = bare(node)
		const arg = /^arg(\d+)$/.exec(key)?.[1]
		if (call.kind === 'call' && arg !== undefined) {
			const { head, args } = argsOf(call, nodeEnv)
			const within = withinArg(head, Number(arg), args)
			if (within !== null) transform = mat2d.mul(transform, within) as unknown as Mat
		}
		const slot = slotCalled(viewOf(node, nodeEnv), key)
		if (slot === undefined) return null
		node = slot.ast
		nodeEnv = slot.env
		// The body of a function is as the call it was gone into by has it, if it was by one.
		if (call.kind === 'fn' && key === BODY) {
			open.add(call)
			nodeEnv = bodyGoneInto(root, env, call)?.env ?? nodeEnv
		}
	}
	return { node, env: nodeEnv, transform, open }
}

/** The path that the row at `row` comes to, if it does, with where that is on the canvas. */
export function pathOfRow(
	root: AST,
	env: Env,
	row: string
): { readonly path: Path; readonly transform: Mat } | null {
	const found = rowAt(root, env, row)
	if (found === null) return null
	const { value } = evaluate(readByName(found.node), found.env)
	// An area is its edge, styled or not, as it is where it is drawn.
	const of = isStyled(value) ? value.path : value
	const path = isRect(of) ? outlineOf(of) : isPath(of) ? of.path : null
	return path === null ? null : { path, transform: found.transform }
}

/** The row of what the row at `row` is, past the style it is only given and the names it goes by. */
export function rowWorkedOn(root: AST, env: Env, row: string): string {
	const seen = new Set([row])
	let at = row
	for (;;) {
		const next = referenceTargetOf(root, env, at) ?? paintedRow(root, env, at)
		if (seen.has(next)) return at
		seen.add(next)
		at = next
	}
}

/** The paths that what the row at `row` comes to is made from, which is where to go into it. */
export function innerPathsOf(root: AST, env: Env, row: string): readonly string[] {
	const at = rowWorkedOn(root, env, row)
	const found = rowAt(root, env, at)
	if (found === null) return []
	// A function is made from its body, and so is a call to one written in the program.
	const fn = bare(found.node).kind === 'fn' ? at : rowOfFn(root, env, bodyOfCall(found.node, found.env)?.fn as FnAST)
	if (fn !== null) {
		const body = `${fn}/${BODY}`
		return pathOfRow(root, env, body) === null ? [] : [body]
	}
	if (bare(found.node).kind !== 'call') return []
	return viewOf(found.node, found.env)
		.slots.filter(({ key }) => /^arg\d+$/.test(key))
		.map(({ key }) => `${at}/${key}`)
		.filter(inner => pathOfRow(root, env, inner) !== null)
}

/**
 * The rows whose points are those of what is drawn at `row`, for a tool that goes by points: the
 * row itself if it has any, and otherwise what it is made from, however far in that is, as a
 * path fused of two, moved, and given a style has the points of the two. Not into the body of a
 * function, which other calls share. None if nothing in it has a point.
 */
export function rowsOfPointsIn(root: AST, env: Env, row: string, depth = 0): readonly string[] {
	const grip = gripAt(root, env, row)
	const hasPoints = grip?.handles.some(handle => handle.at !== undefined && (handle.vertex ?? placePartOf(handle)) !== undefined)
	if (hasPoints) return [row]
	if (depth >= MOST_INTO) return []
	return innerPathsOf(root, env, row)
		.filter(inner => !inner.endsWith(`/${BODY}`))
		.flatMap(inner => rowsOfPointsIn(root, env, inner, depth + 1))
}
/** As far into what something is made from as points are looked for. */
const MOST_INTO = 16

/**
 * How the row at `row` can be taken hold of. A row that only refers to another has
 * the handles of that one, as moving it can only mean moving that.
 */
export function gripAt(
	root: AST,
	env: Env,
	row: string
): (Grip & { readonly transform: Mat }) | null {
	const found = rowAt(root, env, row)
	if (found === null) return null
	const grip = gripAtNode(found.node, found.env, root, env, found.open)
	if (grip === null) return null
	// A call to a function has the handles of its body, apart from those that only change what is
	// written there, which other calls share: those are for when it has been gone into.
	if (bodyOfCall(found.node, found.env) === null) return { ...grip, transform: found.transform }
	const isShared = ({ route, row: elsewhere }: Change): boolean => {
		if (elsewhere !== undefined) return false
		const place = placeAt(found.node, found.env, route)
		return place !== null && isSharedAt(place.env, found.open)
	}
	const handles = grip.handles.filter(handle => {
		if (handle.at === undefined) return true
		const changes = handle.to([handle.at[0] + 1, handle.at[1] + 1], handle.at)
		return changes.length === 0 || !changes.every(isShared)
	})
	return { ...grip, handles, transform: found.transform }
}

/** The numbers written in `ast`, in order, and what is written around them. */
const numbersIn = (ast: AST): { numbers: string[]; around: string } => {
	const numbers: string[] = []
	const around = print(ast).replace(/-?\d+(?:\.\d+)?(?:e-?\d+)?/g, number => {
		numbers.push(number)
		return '#'
	})
	return { numbers, around }
}

/**
 * How many of the numbers written in `before` are different in `after`, as an edit that only
 * changes numbers makes them: and as many as there are, where more than numbers changed.
 */
export function numbersChanged(before: AST, after: AST): number {
	const [was, now] = [numbersIn(before), numbersIn(after)]
	if (was.around !== now.around || was.numbers.length !== now.numbers.length) return Math.max(was.numbers.length, now.numbers.length)
	return was.numbers.filter((number, i) => number !== now.numbers[i]).length
}

/** How many rows deep a row is, by the names it goes through. */
const depthOf = (row: string): number => row.split('/').filter(part => part.startsWith('binding:')).length

/**
 * Whether the row at `row` is one of what the sketch at `sketch` has, and not in one of those: of
 * what the program draws, with none.
 */
export const isDirectlyIn = (row: string, sketch: string | null): boolean =>
	(sketch === null || row.startsWith(`${sketch}/`)) && depthOf(row) === (sketch === null ? 0 : depthOf(sketch)) + 1

/** What is only there to see by and to refer to, whose handles are all there is to see of it. */
export const isGuide = (draw: string): boolean =>
	draw === 'point' || draw === 'line' || draw === 'ray' || draw === 'frame' || draw === 'matrix'

/**
 * `held`, with the handles of each of `parts`, picked out of it, that has handles of its own, as a
 * point offset from another has, where it is a shape's origin: those are taken hold of in place of
 * what `held` has there. Only a call in the same coordinates can be with it.
 */
export function withGripsOfParts<G extends { grip: Grip & { readonly transform: Mat }; rowOf: readonly string[] }>(
	held: G | null,
	root: AST,
	env: Env,
	parts: readonly string[]
): G | null {
	if (held === null || parts.length === 0) return held
	const grips = parts.flatMap(part => {
		const node = reach(root, env, part)?.chain.at(-1)?.ast
		if (node === undefined || bare(node).kind !== 'call') return []
		const own = gripAt(root, env, part)
		return own === null || own.transform.join() !== held.grip.transform.join() ? [] : [{ own, part }]
	})
	const extra = grips.flatMap(({ own, part }) => own.handles.map(handle => ({ handle, row: part })))
	if (extra.length === 0) return held
	const near = (a?: Vec, b?: Vec) => a !== undefined && b !== undefined && Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-6
	const kept = held.grip.handles
		.map((handle, i) => ({ handle, row: held.rowOf[i]! }))
		.filter(({ handle }) => !extra.some(other => near(other.handle.at, handle.at)))
	const handles = [...kept, ...extra]
	const guides = [...held.grip.guides, ...grips.flatMap(({ own }) => own.guides)]
	return { ...held, grip: { ...held.grip, handles: handles.map(({ handle }) => handle), guides }, rowOf: handles.map(({ row }) => row) }
}

/** The nearest of `row` and what it is in that is a call, or the row it is in, if none is. */
export function nearestCallOf(root: AST, env: Env, row: string): string {
	const keys = row.split('/')
	for (let upTo = keys.length; upTo > 1; upTo--) {
		const path = keys.slice(0, upTo).join('/')
		const node = reach(root, env, path)?.chain.at(-1)?.ast
		if (node !== undefined && bare(node).kind === 'call') return path
	}
	return keys[0]!
}

/**
 * `gripped`, with the handles of the guides among `shapes` after its own, as they can be taken
 * hold of whatever is selected. Those of `rows` are in it already, and only those that can be
 * reached and are in the same coordinates can be with it. A button is for when it is selected.
 */
export function withGuideHandles(
	gripped: { grip: Grip & { readonly transform: Mat }; rowOf: readonly string[] } | null,
	root: AST,
	env: Env,
	shapes: readonly Shape[],
	rows: readonly string[],
	isReachable: (row: string) => boolean
): { grip: Grip & { readonly transform: Mat }; rowOf: readonly string[] } | null {
	const transform = gripped?.grip.transform ?? IDENTITY
	const guides = [...new Set(shapes.filter(({ draw }) => isGuide(draw)).map(({ row }) => row))]
		.filter(row => !rows.includes(row) && isReachable(row))
		.flatMap(row => {
			const grip = gripAt(root, env, row)
			if (grip === null || grip.transform.join() !== transform.join()) return []
			// Not selected, only what it is itself: what it is made from is there once it is.
			return grip.handles.filter(({ kind, place }) => kind !== 'button' && place === 'self').map(handle => ({ row, handle }))
		})
	if (guides.length === 0) return gripped
	return {
		grip: {
			...(gripped?.grip ?? { guides: [], transform }),
			handles: [...(gripped?.grip.handles ?? []), ...guides.map(({ handle }) => handle)],
		},
		rowOf: [...(gripped?.rowOf ?? []), ...guides.map(({ row }) => row)],
	}
}

/**
 * The part of a row that a handle is, for the tool that goes by parts, where it is a place: an
 * argument that is a point, or the whole of what it is of. A path's own points say so themselves.
 */
export const placePartOf = (handle: Handle): string | undefined =>
	handle.vertex === undefined &&
	handle.segment === undefined &&
	handle.at !== undefined &&
	(handle.kind === 'point' || handle.kind === 'translate')
		? isArgumentPlace(handle.place)
			? `arg${handle.place}`
			: // A point that is all there is to a row, as a point row is, is a part of it too: all of it.
				handle.place === 'self'
				? SELF_PART
				: // A place that is worked out from what is written, as the other corners of a rect are, by its name.
					handle.code !== undefined && handle.name !== undefined && handle.kind === 'point'
					? `${WORKED_OUT}${handle.name}`
					: undefined
		: undefined

/** What the part of a row that is a place worked out from it starts with, before its name. */
export const WORKED_OUT = '@'

/** The row and the name of a place worked out from it, if `path` is that, as `binding:r/@top right` is. */
export function workedOutAt(path: string): { readonly row: string; readonly name: string } | null {
	const at = path.lastIndexOf(`/${WORKED_OUT}`)
	return at < 0 ? null : { row: path.slice(0, at), name: path.slice(at + 2) }
}

/** The part of a row that is all of it, as a point row's one place is. */
export const SELF_PART = 'self'

/** What part of a row a handle is, if it is one: a point or a segment of a path, or a place. */
export const partKeyOf = (handle: Handle): string | undefined => handle.vertex ?? handle.segment ?? placePartOf(handle)

/**
 * `gripped` for a tool that goes by the parts of things, with only what is for that: a path's
 * points, and the places of anything else, to be chosen together and moved as one. Or for a tool
 * that goes by the whole of things, with none of a path's points. The rest is in the way of each.
 */
export function gripOfPointsOrNot<G extends { grip: Grip; rowOf: readonly string[] }>(gripped: G | null, ofPoints: boolean): G | null {
	if (gripped === null) return null
	const handles = gripped.grip.handles.map((handle, i) => ({ handle, row: gripped.rowOf[i]! }))
	const kept = handles.filter(({ handle }) =>
		ofPoints ? handle.ofPoints === true || placePartOf(handle) !== undefined : handle.ofPoints !== true
	)
	// What is between the points goes under them, for them to be seen and to be reached for.
	const isBetween = (handle: Handle) => handle.segment !== undefined || handle.between !== undefined
	const inOrder = [...kept.filter(({ handle }) => isBetween(handle)), ...kept.filter(({ handle }) => !isBetween(handle))]
	return {
		...gripped,
		grip: {
			...gripped.grip,
			handles: inOrder.map(({ handle }) => handle),
			guides: gripped.grip.guides.filter(guide => isGuideOfPoints(guide) === ofPoints),
		},
		rowOf: inOrder.map(({ row }) => row),
	}
}

/** `gripped` for a tool that draws, which goes on from the points of a path, and has no use for what is between them. */
export function gripWithoutSegments<G extends { grip: Grip; rowOf: readonly string[] }>(gripped: G | null): G | null {
	if (gripped === null) return null
	const kept = gripped.grip.handles.map(handle => handle.segment === undefined)
	return {
		...gripped,
		grip: { ...gripped.grip, handles: gripped.grip.handles.filter((_, i) => kept[i]) },
		rowOf: gripped.rowOf.filter((_, i) => kept[i]),
	}
}

/** Some of the points and segments of a row, as `Handle.vertex` and `Handle.segment` call them. */
export interface PartsOfRow {
	readonly row: string
	readonly parts: readonly string[]
}

/** The corners around `chosen`, going by the points that there are of them. Null if that is nothing. */
function boxOfParts(
	grips: readonly { handles: readonly Handle[]; parts: readonly string[] }[],
	/** How far round the box is turned: it is around them along its own sides, turned back by this to be on the canvas. */
	angle = 0
): readonly [Vec, Vec] | null {
	const placesOnCanvas = grips.flatMap(({ handles, parts }) =>
		handles.flatMap((handle): Vec[] => {
			const { vertex, segment, ends, at } = handle
			if (vertex !== undefined && parts.includes(vertex) && at !== undefined) return [at]
			if (segment !== undefined && parts.includes(segment) && ends) return [...ends]
			const place = placePartOf(handle)
			return place !== undefined && parts.includes(place) && at !== undefined ? [at] : []
		})
	)
	const places = angle === 0 ? placesOnCanvas : placesOnCanvas.map(at => turnedBy(at, -angle))
	if (places.length === 0) return null
	return [
		[Math.min(...places.map(([x]) => x)), Math.min(...places.map(([, y]) => y))],
		[Math.max(...places.map(([x]) => x)), Math.max(...places.map(([, y]) => y))],
	]
}

/** What has them go where `map` says, of each row, by a handle that can say so. */
function changesOfParts(
	grips: readonly { row: string; handles: readonly Handle[]; parts: readonly string[] }[],
	map: (at: Vec) => Vec
): Change[] {
	return grips.flatMap(({ row, handles, parts }) => {
		// A path's points go by one handle of theirs, which maps them all; a place goes by itself.
		const ofPath = handles.find(({ vertex, segment }) => parts.includes(vertex ?? segment ?? ''))
		const pathChanges = ofPath === undefined ? [] : ofPath.to([0, 0], [0, 0], { mapping: { parts, map } })
		const places = handles.filter(handle => {
			const place = placePartOf(handle)
			return place !== undefined && parts.includes(place)
		})
		const placeChanges = places.flatMap(handle => handle.to(map(handle.at!), handle.at!))
		return [...pathChanges, ...placeChanges].map(change => ({ ...change, row }))
	})
}

/**
 * `gripped`, for a tool that goes by points, with the box around those of them that are `chosen`,
 * to scale and turn them by, if there is more than one place to go around.
 */
export function withBoxOfParts<G extends { grip: Grip & { readonly transform: Mat }; rowOf: readonly string[] }>(
	gripped: G | null,
	chosen: readonly PartsOfRow[],
	/** How far round they have been turned, which the box goes on being turned by, as one around shapes does. */
	turn = 0
): (G & { readonly around: readonly [Vec, Vec] | null; readonly angle: number }) | null {
	if (gripped === null) return null
	const none = { ...gripped, around: null, angle: 0 }
	const [first] = chosen
	if (first === undefined || gripped.grip.transform.join() !== IDENTITY.join()) return none
	const grips = chosen.map(({ row, parts }) => ({
		row,
		parts,
		handles: gripped.grip.handles.filter((_, i) => gripped.rowOf[i] === row),
	}))
	const angle = turn % 360 === 0 ? 0 : turn
	const around = boxOfParts(grips, angle)
	if (around === null) return none
	const [[left, top], [right, bottom]] = around
	if (left === right && top === bottom) return none
	const answer: BoxAnswer = {
		even: false,
		// Points, which can be lined up and pulled apart again.
		flattens: true,
		...(angle === 0 ? {} : { angle }),
		// Along the sides of the box, each its own way, as points can be, however it is turned.
		scaled: (x, y, about) =>
			changesOfParts(grips, at => {
				const [dx, dy] = turnedBy([at[0] - about[0], at[1] - about[1]], -angle)
				const [sx, sy] = turnedBy([dx * x, dy * y], angle)
				return [about[0] + sx, about[1] + sy]
			}),
		turned: (by, [ax, ay]) => {
			const [cos, sin] = [Math.cos((by * Math.PI) / 180), Math.sin((by * Math.PI) / 180)]
			return changesOfParts(grips, ([px, py]) => [ax + (px - ax) * cos - (py - ay) * sin, ay + (px - ax) * sin + (py - ay) * cos])
		},
	}
	const box = boxHandlesOf(around, answer, delta => changesOfParts(grips, at => [at[0] + delta[0], at[1] + delta[1]])).map(handle => ({
		...handle,
		across: true,
	}))
	const turning = turningAll(around, answer)
	const turners = turning ? cornerTurners(around, angle, turning) : []
	const added = [...box, ...turners]
	return {
		...gripped,
		around,
		angle,
		grip: { ...gripped.grip, handles: [...gripped.grip.handles, ...added] },
		rowOf: [...gripped.rowOf, ...added.map(() => first.row)],
	}
}

/** As fine as what comes of a number typed is written, for what is worked out not to show how. */
const TYPED_STEP = 1e-6

/** What the numbers of a box are said of: all of some rows, or only some parts of them. */
export type Measured = { readonly rows: readonly string[] } | { readonly parts: readonly PartsOfRow[] }

const partsWithHandles = (root: AST, env: Env, parts: readonly PartsOfRow[]) =>
	parts.map(({ row, parts: own }) => ({ row, parts: own, handles: gripAt(root, env, row)?.handles ?? [] }))

/** The corners around what is `measured`. Null if there is nothing there to go by. */
export function boxMeasured(root: AST, env: Env, measured: Measured): readonly [Vec, Vec] | null {
	if ('parts' in measured) return boxOfParts(partsWithHandles(root, env, measured.parts))
	const box = boundsOfRows(sceneOf(root, env), measured.rows)
	if (box !== null) return box
	// One place alone has nothing around it, and is still somewhere.
	const [only] = sceneOf(root, env).filter(({ row }) => measured.rows.includes(row))
	return only !== undefined && isPlaced(only.draw) ? [only.value as Vec, only.value as Vec] : null
}

/** Whether what is `measured` can go by a size, as what is only one place cannot be, and what cannot be scaled. */
export function hasSizeMeasured(root: AST, env: Env, measured: Measured): boolean {
	const box = boxMeasured(root, env, measured)
	if (box === null || (box[0][0] === box[1][0] && box[0][1] === box[1][1])) return false
	return 'parts' in measured || gripOfRows(root, env, measured.rows)?.grip.box !== undefined
}

/**
 * `root`, with what is `measured` having its box at `x` `y`, of `width` by `height`. What is 0 across
 * goes no other way than where it is. What can only go by one scale goes by the one of them that says.
 */
export function withBoxMeasured(
	root: AST,
	env: Env,
	measured: Measured,
	[x, y, width, height]: readonly [number, number, number, number]
): AST | null {
	const box = boxMeasured(root, env, measured)
	if (box === null) return null
	const [[left, top], [right, bottom]] = box
	const [wasWidth, wasHeight] = [right - left, bottom - top]
	const scaleX = wasWidth === 0 ? 1 : width / wasWidth
	const scaleY = wasHeight === 0 ? 1 : height / wasHeight
	if ('parts' in measured) {
		const changes = changesOfParts(partsWithHandles(root, env, measured.parts), ([px, py]) => [x + (px - left) * scaleX, y + (py - top) * scaleY])
		return changes.length === 0 ? null : changed(root, env, measured.parts[0]!.row, roundedChanges(changes, TYPED_STEP)).ast
	}
	let next: AST | null = root
	const [first] = measured.rows
	if (first === undefined) return null
	if (scaleX !== 1 || scaleY !== 1) {
		const answer = gripOfRows(next, env, measured.rows)?.grip.box
		if (answer === undefined) return null
		const one = scaleX !== 1 ? scaleX : scaleY
		const scaled = answer.even ? answer.scaled(one, one, [left, top]) : answer.scaled(scaleX, scaleY, [left, top])
		next = changed(next, env, first, roundedChanges(scaled, TYPED_STEP)).ast
	}
	const moved: Vec = [x - left, y - top]
	if (moved[0] === 0 && moved[1] === 0) return next
	for (const row of measured.rows.flatMap(row => rowsPaintedBy(root, env, row))) {
		if (next === null) return null
		const move = gripAt(next, env, row)?.move
		if (move !== undefined) next = changed(next, env, row, roundedChanges(move(moved), TYPED_STEP)).ast
	}
	return next
}

const SAME_NUMBER = 1e-4

/** Which of X, Y, width and height are any different in `after` from `before`, as those are all that a drag is about. */
export function numbersDifferent(before: readonly [Vec, Vec], after: readonly [Vec, Vec]): number[] {
	const numbers = ([[left, top], [right, bottom]]: readonly [Vec, Vec]): number[] => [left, top, right - left, bottom - top]
	const was = numbers(before)
	return numbers(after).flatMap((value, i) => (Math.abs(value - was[i]!) > SAME_NUMBER ? [i] : []))
}

/**
 * How far across and down a box is what stayed where it was, from `before` to `after`: what a size
 * is said from, when a side has been pulled. The middle, if both ways went, as they do with OPT.
 */
export function whatStayed([[left, top], [right, bottom]]: readonly [Vec, Vec], [[l, t], [r, b]]: readonly [Vec, Vec]): Vec {
	const along = (from: number, to: number, a: number, c: number): number => {
		const [movedFrom, movedTo] = [Math.abs(a - from) > SAME_NUMBER, Math.abs(c - to) > SAME_NUMBER]
		return movedFrom && movedTo ? 0.5 : movedFrom ? 1 : 0
	}
	return [along(left, right, l, r), along(top, bottom, t, b)]
}

/**
 * Where the numbers of a box go: by what was pulled, on the side of it that it goes out toward, or
 * else at its last corner. `shown` is which of X, Y, width and height there are.
 */
export function placeOfNumbers(
	[[left, top], [right, bottom]]: readonly [Vec, Vec],
	shown: readonly number[],
	corner?: Vec,
	stays?: Vec
): { readonly at: Vec; readonly side: DimensionSide | 'corner' } {
	if (corner) {
		return {
			at: [left + corner[0] * (right - left), top + corner[1] * (bottom - top)],
			side: corner[1] === 0 ? 'above' : 'below',
		}
	}
	if (stays === undefined) return { at: [right, bottom], side: 'corner' }
	const [middleX, middleY] = [(left + right) / 2, (top + bottom) / 2]
	if (shown.includes(2)) return stays[0] === 1 ? { at: [left, middleY], side: 'left' } : { at: [right, middleY], side: 'right' }
	return stays[1] === 1 ? { at: [middleX, top], side: 'above' } : { at: [middleX, bottom], side: 'below' }
}

/**
 * The box with its corner `corner` of the way across and down at `to`, what `stays` of the way
 * staying where it is, for those to be what it goes by: it goes no further than to nothing.
 */
export function boxWithCornerAt(
	[[left, top], [right, bottom]]: readonly [Vec, Vec],
	corner: Vec,
	stays: Vec,
	to: Vec
): [number, number, number, number] {
	const along = (from: number, size: number, c: number, s: number, at: number): [number, number] => {
		const fixed = from + s * size
		const next = Math.max((at - fixed) / (c - s), 0)
		return [fixed - s * next, next]
	}
	const [x, width] = along(left, right - left, corner[0], stays[0], to[0])
	const [y, height] = along(top, bottom - top, corner[1], stays[1], to[1])
	return [x, y, width, height]
}

/** What is called, of the points of each of `rows`, for those from `a` to `b` on the canvas. */
export function pointsWithin(root: AST, env: Env, rows: readonly string[], a: Vec, b: Vec): { readonly row: string; readonly points: readonly string[] }[] {
	const [left, right] = a[0] < b[0] ? [a[0], b[0]] : [b[0], a[0]]
	const [top, bottom] = a[1] < b[1] ? [a[1], b[1]] : [b[1], a[1]]
	return rows.flatMap(row => {
		const grip = gripAt(root, env, row)
		if (grip === null) return []
		const [ma, mb, mc, md, me, mf] = grip.transform
		const points = grip.handles.flatMap(handle => {
			// A point of a path, or a place of anything else: what is between points is not gone round.
			const part = handle.vertex ?? placePartOf(handle)
			const { at } = handle
			if (part === undefined || at === undefined) return []
			const [x, y] = [ma * at[0] + mc * at[1] + me, mb * at[0] + md * at[1] + mf]
			return x >= left && x <= right && y >= top && y <= bottom ? [part] : []
		})
		return points.length === 0 ? [] : [{ row, points }]
	})
}

/**
 * What several say to a box around all of them, if all of them have something to say, each
 * change being of the row it comes from. It goes along the canvas, as they need not go along
 * each other, so that what goes along its own axes can only go by one scale.
 */
function boxOfRows(grips: readonly { row: string; grip: Grip }[]): { box: BoxAnswer } | Record<string, never> {
	const answers = grips.flatMap(({ row, grip: { box } }) => (box === undefined ? [] : [{ row, box }]))
	if (answers.length !== grips.length) return {}
	const ofRow = (row: string, changes: readonly Change[]): Change[] =>
		changes.map(change => ({ ...change, row }))
	return {
		box: {
			across: true,
			even: answers.some(({ box }) => box.even || (box.angle ?? 0) !== 0),
			...(answers.every(({ box }) => box.flattens) ? { flattens: true } : {}),
			scaled: (x, y, about) => answers.flatMap(({ row, box }) => ofRow(row, box.scaled(x, y, about))),
			...(answers.every(({ box }) => box.turned !== undefined)
				? {
						turned: (by: number, about: Vec) =>
							answers.flatMap(({ row, box }) => ofRow(row, box.turned!(by, about))),
					}
				: {}),
		},
	}
}

/**
 * How `rows` can be taken hold of at once: the handles of all of them, and whose each is. Null
 * if they have no coordinates in common to put those in, as they can then only be moved. A group
 * goes as one, so that what is in it says what the box can do, and shows no handles of its own.
 */
export function gripOfRows(
	root: AST,
	env: Env,
	rows: readonly string[]
): { grip: Grip & { readonly transform: Mat }; rowOf: readonly string[] } | null {
	const hasGroup = rows.some(row => holdsRows(root, env, row))
	let wholly = true
	const grips = rows.flatMap(row => {
		const isGroup = holdsRows(root, env, row)
		return (isGroup ? rowsPaintedBy(root, env, row) : [row]).flatMap(part => {
			const grip = gripAt(root, env, part)
			if (grip === null) {
				// Something that cannot be scaled with the rest would be left behind by the box.
				wholly = false
				return []
			}
			return [
				{
					row: part,
					grip: isGroup
						? { transform: grip.transform, handles: [], guides: [], ...(grip.box ? { box: grip.box } : {}) }
						: grip,
				},
			]
		})
	})
	const [first, second] = grips
	if (first === undefined) return null
	const rowOf = grips.flatMap(({ row, grip }) => grip.handles.map(() => row))
	if (second === undefined && !hasGroup) return { grip: first.grip, rowOf }
	const transform = first.grip.transform
	if (grips.some(({ grip }) => grip.transform.join() !== transform.join())) return null
	const sources = grips.flatMap(({ grip }) => grip.sources ?? [])
	return {
		grip: {
			transform,
			handles: grips.flatMap(({ grip }) => grip.handles),
			guides: grips.flatMap(({ grip }) => grip.guides),
			...(sources.length > 0 ? { sources } : {}),
			...(wholly ? boxOfRows(grips) : {}),
		},
		rowOf,
	}
}

/**
 * What a double click at `held` selects, having had `before` selected: all that it is made
 * from, or, if it is one of several selected with nothing inside of it, only that one.
 */
export function rowsInside(
	root: AST,
	env: Env,
	held: string,
	before: readonly string[]
): readonly string[] {
	const within = before.length === 1 && before[0]!.startsWith(`${held}/`) ? before[0]! : held
	const inner = innerPathsOf(root, env, within)
	if (inner.length > 0) return inner
	return before.length > 1 && before.includes(held) ? [held] : []
}

const shown = (n: number): string => String(Math.round(n * 1000) / 1000)

const isNumbers = (value: unknown): value is number[] =>
	Array.isArray(value) && value.every(element => typeof element === 'number')

/**
 * What `changes` have made of the row at `row`, a line to each thing that changed: what
 * it is called, and what it is now. What cannot be told as numbers is left out.
 */
export function readoutOf(
	root: AST,
	env: Env,
	row: string,
	changes: readonly Change[],
	before?: AST
): string[] {
	const lines = linesOf(root, env, row, changes)
	if (before === undefined) return lines
	// What is not any different goes unsaid, unless nothing is yet.
	const was = new Set(linesOf(before, env, row, changes))
	const different = lines.filter(line => !was.has(line))
	return different.length > 0 ? different : lines
}

/** What `route` comes to in the row at `row`: what it is called, wants, and is now. */
function readAt(
	root: AST,
	env: Env,
	row: string,
	route: readonly number[]
): {
	label: string
	expected: TypeValue | null
	options: NumberOptions
	value: unknown
	proportional: boolean
} | null {
	const found = rowAt(root, env, row)
	if (found === null) return null
	let label = row.split('/').at(-1)!.replace(/^binding:/, '')
	let expected: TypeValue | null = null
	let options: NumberOptions = {}
	let at = follow(found.node, found.env)
	for (const [i, arg] of route.entries()) {
		if (at === null) return null
		const slot = viewOf(bare(at.node), at.env).slots.find(s => s.key === `arg${arg}`)
		if (slot === undefined) return null
		label = titleOf(slot)
		expected = slot.expected
		options = numberOptionsAt(slot)
		at = i === route.length - 1 ? { node: slot.ast, env: slot.env } : follow(slot.ast, slot.env)
	}
	if (at === null) return null
	return {
		label,
		expected,
		options,
		value: evaluate(readByName(at.node), at.env).value,
		proportional: isProportional(at.node, at.env),
	}
}

/** Whether a row is a block with nothing to return. */
export function isGroupRow(root: AST, env: Env, row: string): boolean {
	const node = rowAt(root, env, row)?.node
	if (!node) return false
	return isGroup(node)
}

/** Whether a row goes as what it holds does, each being a row of its own, having none of its own. */
export function holdsRows(root: AST, env: Env, row: string): boolean {
	const found = rowAt(root, env, row)
	return found !== null && (isGroup(found.node) || isVecOfDrawn(found.node, found.env))
}

/**
 * What taking hold of what is drawn at `row` takes hold of: the outermost group around it, which
 * goes as one. A group that has something in it selected has been gone into, and is left to that,
 * and what is isolated is as far out as anything goes.
 */
export function rowTakenAt(
	root: AST,
	env: Env,
	row: string,
	selected: readonly string[],
	isolated: string | null = null
): string {
	const keys = row.split('/')
	const first = isolated === null ? 1 : isolated.split('/').length + 1
	for (let i = first; i < keys.length; i++) {
		const around = keys.slice(0, i).join('/')
		const isInto = selected.some(other => other.startsWith(`${around}/`))
		// What an artboard holds is not a group: what is on it is taken hold of each by itself.
		const isOnArtboard = keys[i - 1] === `arg${ARTBOARD_LAYERS}` && isArtboardRow(root, env, keys.slice(0, i - 1).join('/'))
		if (!isInto && !isOnArtboard && holdsRows(root, env, around)) return around
	}
	return row
}

/** The row in `group` that what is drawn at `row` is, or is in. */
export const rowInGroup = (group: string, row: string): string =>
	`${group}/${row.slice(group.length + 1).split('/')[0]}`

/** Whether `row` is `of`, or is somewhere in it. */
export const isWithin = (row: string, of: string): boolean => row === of || row.startsWith(`${of}/`)

/**
 * Whether what is drawn at `row` has nothing to do with what is isolated, the last of the rows that
 * have been gone through to get there: it is neither in that, nor what any of them is part of, as
 * what a path is made from is seen for what it makes, however far away it is written.
 */
export function isOutside(row: string, gone: readonly string[]): boolean {
	const isolated = gone.at(-1)
	return isolated !== undefined && !isWithin(row, isolated) && !gone.some(through => isWithin(through, row))
}

/** Whether a row is there, in the program as it is, for it to go on being gone into. */
export const hasRow = (root: AST, env: Env, row: string): boolean => rowAt(root, env, row) !== null

/** Whether there is an inside to a row to go to: a group, or a path made from others. */
export const canIsolate = (root: AST, env: Env, row: string): boolean =>
	holdsRows(root, env, row) || innerPathsOf(root, env, row).length > 0

/**
 * What a double click at `held` comes to: what to select, and what it has gone into, if anything,
 * which for a group is that group, by what is drawn at `drawnRow`, and for a path what it is made
 * of. Null if there is nothing for it to do.
 */
export function diveAt(
	root: AST,
	env: Env,
	held: string,
	drawnRow: string | undefined,
	before: readonly string[]
): { readonly rows: readonly string[]; readonly isolated: string | null } | null {
	if (drawnRow !== undefined && drawnRow.startsWith(`${held}/`) && holdsRows(root, env, held)) {
		return { rows: [rowInGroup(held, drawnRow)], isolated: held }
	}
	const rows = rowsInside(root, env, held, before)
	const [first] = rows
	if (first === undefined) return null
	return { rows, isolated: first === held ? null : first.slice(0, first.lastIndexOf('/')) }
}

/**
 * What a double click on a row in a list comes to, as it does on what the row draws: going into
 * what it is made of, if it has an inside, or else into the row itself, as a point it is given,
 * with that selected. What it adds to `isolation`, which is nothing if it is in there already.
 */
export function diveIntoRow(
	root: AST,
	env: Env,
	row: string,
	isolation: readonly string[],
	before: readonly string[]
): { readonly rows: readonly string[]; readonly isolation: readonly string[] } | null {
	const dive = diveAt(root, env, row, undefined, before)
	if (dive !== null) {
		return { rows: dive.rows, isolation: dive.isolated === null ? isolation : [...new Set([...isolation, row, dive.isolated])] }
	}
	if (isolation.at(-1) === row || rowAt(root, env, row) === null) return null
	return { rows: [row], isolation: [...isolation, row] }
}

/** What is listed in a row, as the project lists it: what is shown whole in it, where it is written. */
export function rowsListedIn(root: AST, env: Env, row: string): string[] {
	const found = rowAt(root, env, row)
	if (found === null) return []
	return listedSlots(found.node, found.env, SHOWN_WHOLE).map(({ key }) => `${row}/${key}`)
}

/** What a row with no name of its own is called: what makes it, past its style, or the name it refers to. */
export function labelOfRow(root: AST, env: Env, row: string): string | null {
	const found = rowAt(root, env, row)
	return found === null ? null : layerLabelOf(found.node, found.env)
}

/** All that there is to select at once, from where it is isolated, as a press would take it. */
export function rowsToTake(root: AST, env: Env, isolated: string | null): string[] {
	if (isolated !== null && !holdsRows(root, env, isolated)) return [...innerPathsOf(root, env, isolated)]
	const drawnInside = sceneOf(root, env).filter(({ row }) => isolated === null || isWithin(row, isolated))
	return [...new Set(drawnInside.map(({ row }) => rowTakenAt(root, env, row, [], isolated)))]
}

/**
 * Whether a row is locked, itself or by anything it is in: it can be selected, to be looked at
 * or referred to, but a drag does not take hold of it, and a range does not take it in.
 */
export function isRowLocked(root: AST, env: Env, row: string): boolean {
	const keys = row.split('/').filter(part => part !== '')
	return keys.some((_, i) => {
		const found = rowAt(root, env, keys.slice(0, i + 1).join('/'))
		return found !== null && isPinned(found.node)
	})
}

/** What a row comes to, past the style it is only given. */
export function valueOfRow(root: AST, env: Env, row: string): unknown {
	const found = rowAt(root, env, paintedRow(root, env, row))
	return found && evaluate(readByName(found.node), found.env).value
}

/** Where one number is in a row: an argument, and which of it, if it is a vector. */
export interface DimensionPlace {
	readonly route: readonly number[]
	readonly index?: number
	/** What it takes for it to be `value`, if that is more than only the number itself. */
	readonly set?: (value: number) => readonly Change[]
}

/** A number a program says, to read and to type, wherever it is that says it. */
export interface Dimension extends DimensionPlace {
	readonly label: string
	readonly value: number
	/** It is worked out from something, rather than being written as a number. */
	readonly expression?: boolean
	readonly options: NumberOptions
	/** How many numbers the vector it is one of has. */
	readonly length: number
}

const pathOfPlace = (row: string, { route, index }: DimensionPlace): string =>
	[row, ...route.map(arg => `arg${arg}`), ...(index === undefined ? [] : [index])].join('/')

/**
 * `root`, with the number at a place being what `text` says, as code, or what is wrong with
 * that: it has to come to a number, without anything else coming to nothing. A `=` in front
 * of it is only a way to begin.
 */
export function withExpressionAt(
	root: AST,
	env: Env,
	row: string,
	place: DimensionPlace,
	text: string
): { ast: AST } | { problem: string } {
	let written: AST
	try {
		written = parse(text.replace(/^\s*=/, ''))
	} catch (error) {
		return { problem: (error as Error).message }
	}
	const reached = reach(root, env, pathOfPlace(row, place))
	const last = reached?.chain.at(-1)
	if (!reached || !last) return { problem: 'this is not written anywhere it can be replaced' }
	const ast = withParent(reached.chain, last.replace(written))
	if (errorsIn(ast, env) > errorsIn(root, env)) return { problem: 'that cannot be worked out' }
	const { value } = evaluate(written, last.env)
	return typeof value === 'number' && Number.isFinite(value)
		? { ast }
		: { problem: 'that does not come to a number' }
}

/** Whether the number at a place is worked out from something else. */
function isExpressionAt(root: AST, env: Env, row: string, place: DimensionPlace): boolean {
	const last = reach(root, env, pathOfPlace(row, place))?.chain.at(-1)
	if (last !== undefined) return bare(last.ast).kind !== 'lit'
	// A part of what is not written out, as a vector that is all a reference, is worked out with the rest of it.
	if (place.index === undefined) return false
	const whole = reach(root, env, pathOfPlace(row, { route: place.route }))?.chain.at(-1)
	return whole !== undefined && bare(whole.ast).kind !== 'vec' && bare(whole.ast).kind !== 'lit'
}

/**
 * The parts of the row at `row` that a handle is exactly, to select by clicking it: the place
 * it is of, or what it says it is, or the one number that it is about, or the one thing that
 * dragging it changes. Only those that are written can be selected.
 */
export function rowsOfHandle(root: AST, env: Env, row: string, handle: Handle): string[] {
	const within = gripAt(root, env, row)?.within
	if (isArgumentPlace(handle.place)) {
		return [writtenPlace(root, env, within === undefined ? row : `${row}/${within}`, handle.place)]
	}
	const rowOf = ({ route, index }: { route: readonly number[]; index?: number }): string[] => {
		if (route.length === 0 || readAt(root, env, row, route) === null) return []
		const path = route.map(arg => `/arg${arg}`).join('')
		return [`${row}${path}${index === undefined ? '' : `/${index}`}`]
	}
	if (handle.parts !== undefined) return handle.parts.flatMap(route => rowOf({ route }))
	const { means, at } = handle
	if (means !== undefined && means.length === 1) return rowOf(means[0]!)
	// What is all of the row is the row.
	if (handle.place === 'self' && at !== undefined && (handle.kind === 'point' || handle.kind === 'translate')) return [row]
	if (at === undefined || handle.place === 'self') return []
	// Of several, only what it changes in value: a corner pulled leaves the corner across from it
	// where it is, and says nothing of it, though it is written out along with the size. One alone
	// is what it is about, even where so little a pull leaves a count where it was.
	const all = handle.to([at[0] + 1.37, at[1] + 2.11], at)
	const changing = all.length > 1 ? all.filter(change => !leavesAsIs(root, env, row, change)) : all
	const changes = changing.length > 0 ? changing : all
	if (changes.length === 0 || new Set(changes.map(({ route }) => route.join('/'))).size !== 1) return []
	const { route, value } = changes[0]!
	if (changes.length > 1 || !Array.isArray(value) || !value.includes(UNSET)) return rowOf({ route })
	const said = value.flatMap((element, i) => (element === UNSET ? [] : [i]))
	return said.length === 1 ? rowOf({ route, index: said[0]! }) : []
}

/**
 * All of the row at `row` that a handle is about, to choose among: what it is exactly, where it is
 * one thing, or else each argument that it is said to be about, or that pulling it changes.
 */
export function parametersOfHandle(root: AST, env: Env, row: string, handle: Handle): string[] {
	const exactly = rowsOfHandle(root, env, row, handle)
	if (exactly.length > 0 || handle.across || handle.place === 'self') return exactly
	const rowOf = ({ route, index }: { route: readonly number[]; index?: number }): string[] =>
		route.length === 0 || readAt(root, env, row, route) === null
			? []
			: [`${row}${route.map(arg => `/arg${arg}`).join('')}${index === undefined ? '' : `/${index}`}`]
	const { means, at } = handle
	const said = means !== undefined && means.length > 0 ? means : at === undefined ? [] : handle.to([at[0] + 1.37, at[1] + 2.11], at).map(({ route }) => ({ route }))
	return [...new Set(said.flatMap(rowOf))]
}

/** Whether `change` would leave the argument it is of as it is, in all it says of it. */
function leavesAsIs(root: AST, env: Env, row: string, { route, value }: Change): boolean {
	const read = readAt(root, env, row, route)
	if (read === null) return false
	const same = (next: unknown, now: unknown): boolean =>
		next === UNSET || (typeof next === 'number' && typeof now === 'number' && Math.abs(next - now) < 1e-9)
	return Array.isArray(value) && Array.isArray(read.value)
		? value.length === read.value.length && value.every((element, i) => same(element, (read.value as unknown[])[i]))
		: same(value, read.value)
}

/** The number at a place in the row at `row`, as it is in `root`. */
export function dimensionAt(
	root: AST,
	env: Env,
	row: string,
	{ route, index, set }: DimensionPlace
): Dimension | null {
	const read = readAt(root, env, row, route)
	if (read === null) return null
	const { label, expected, options, value } = read
	const own = { route, ...(index === undefined ? {} : { index }) }
	const place = {
		...own,
		...(set === undefined ? {} : { set }),
		...(isExpressionAt(root, env, row, own) ? { expression: true } : {}),
	}
	if (index === undefined) {
		if (typeof value !== 'number') return null
		// Out on its own, it has no row to show what it is by.
		const icon = expected === null ? null : textOf(expected.meta?.get('icon'))
		// That it is a length is what being out on the canvas says already: only what says more is shown.
		const says = icon !== null && icon !== LENGTH_ICON && icon !== SIGNED_LENGTH_ICON
		const shown = !says || options.leftIcon !== undefined ? options : { ...options, leftIcon: icon }
		return { ...place, label, value, options: shown, length: 1 }
	}
	const element = isNumbers(value) ? value[index] : undefined
	if (element === undefined || !isNumbers(value)) return null
	const shape = expected === null ? null : unwrapLazy(expected).shape
	const title = shape?.kind === 'tuple' ? textOf(shape.elements[index]?.meta?.get('title')) : null
	return {
		...place,
		label: title ?? `${label} ${index}`,
		value: element,
		options: elementOptionsOf(expected, index),
		length: value.length,
	}
}

/** Where the numbers are in what is at `route`, leaving out what `wanted` leaves alone. */
function placesAt(
	root: AST,
	env: Env,
	row: string,
	route: readonly number[],
	wanted?: unknown
): DimensionPlace[] {
	const value = readAt(root, env, row, route)?.value
	if (typeof value === 'number') return [{ route }]
	if (!isNumbers(value)) return []
	return value.flatMap((_, index) =>
		Array.isArray(wanted) && wanted[index] === UNSET ? [] : [{ route, index }]
	)
}

const inOrder = (a: DimensionPlace, b: DimensionPlace): number =>
	a.route.join() === b.route.join()
		? (a.index ?? 0) - (b.index ?? 0)
		: a.route.join().localeCompare(b.route.join(), undefined, { numeric: true })

/**
 * The numbers that `changes` have got hold of, in the order the call has them, each
 * once. What is no different from `before` is left out, unless nothing is yet.
 */
export function dimensionsOf(
	root: AST,
	env: Env,
	row: string,
	changes: readonly Change[],
	before?: AST
): Dimension[] {
	const seen = new Set<string>()
	const all = changes
		.flatMap(({ route, value }) => placesAt(root, env, row, route, value))
		.filter(({ route, index }) => {
			const key = `${route.join()}/${index}`
			if (seen.has(key)) return false
			seen.add(key)
			return true
		})
		.sort(inOrder)
		.flatMap(place => dimensionAt(root, env, row, place) ?? [])
	if (before === undefined) return all
	const different = all.filter(
		dimension => dimensionAt(before, env, row, dimension)?.value !== dimension.value
	)
	return different.length > 0 ? different : all
}

/**
 * The numbers of a shape just drawn: what is written as numbers, as what it starts from
 * may be something else's, which is not for typing over here. Which to go to first is
 * what the drag said, which is the argument after where it started.
 */
/**
 * The numbers to say while the whole of it is being moved, which are where it is, if there
 * is one place that says so: a rect's or a circle's, but not each of a polyline's.
 */
export const dimensionsMoved = (
	root: AST,
	env: Env,
	row: string,
	changes: readonly Change[],
	before?: AST
): Dimension[] => (changes.length === 1 ? dimensionsOf(root, env, row, changes, before) : [])

export function dimensionsDrawn(
	root: AST,
	env: Env,
	row: string
): { dimensions: Dimension[]; first: number } {
	const found = rowAt(root, env, row)
	const call = found && bare(found.node)
	if (call?.kind !== 'call') return { dimensions: [], first: 0 }
	const dimensions = call.args
		.flatMap((arg, i) =>
			arg.kind === 'vec' || arg.kind === 'lit' ? placesAt(root, env, row, [i]) : []
		)
		.flatMap(place => dimensionAt(root, env, row, place) ?? [])
	return { dimensions, first: Math.max(0, dimensions.findIndex(({ route }) => route[0] === 1)) }
}

/** Whether what `wanted` asks of `node` is written right there, rather than somewhere else. */
function isWritten(node: AST, wanted: unknown): boolean {
	const written = bare(node)
	if (written.kind === 'lit') return true
	if (written.kind !== 'vec' || !Array.isArray(wanted)) return false
	return written.elements.every((element, i) => wanted[i] === UNSET || bare(element).kind === 'lit')
}

/**
 * What has to change for a number to be `value`, however much that comes to. What it
 * would have to take along is left where it is, if that refers to something else: what a
 * shape was put on stays what it is on, and it is only this number that is any different.
 * What goes in proportion goes by the ratio in `ratioFrom`, which is where the typing began,
 * for it to last through a number that is 0 on the way to being typed.
 */
export function dimensionChanges(
	root: AST,
	env: Env,
	row: string,
	dimension: Dimension,
	value: number,
	ratioFrom: AST = root
): readonly Change[] {
	const alone = (): Change => {
		const { route, index } = dimension
		const read = index === undefined ? null : readAt(ratioFrom, env, row, route)
		return read?.proportional && index !== undefined && isNumbers(read.value)
			? { route, value: keepingRatio(null, read.value, index, value).wrote }
			: dimensionChange(dimension, value)
	}
	const changes = dimension.set?.(value)
	if (changes === undefined) return [alone()]
	const found = rowAt(root, env, row)
	const own = dimension.route.join()
	const onlyWritten = changes.every(({ route, value: wanted }) => {
		if (route.join() === own) return true
		const node = found && nodeAt(found.node, found.env, route)
		return node !== null && isWritten(node, wanted)
	})
	return onlyWritten ? changes : [alone()]
}

/**
 * The numbers a drag of `handle` is about: what it says it is about, or else what
 * `changes` have got hold of. What is typed in them goes on from where it was let go of.
 */
export function dimensionsHeld(
	root: AST,
	env: Env,
	row: string,
	handle: Handle,
	changes: readonly Change[],
	before: AST,
	to: Vec,
	how?: HandleDrag
): Dimension[] {
	if (handle.means === undefined) return dimensionsOf(root, env, row, changes, before)
	return handle.means.flatMap(
		({ route, index, set }) =>
			dimensionAt(root, env, row, {
				route,
				...(index === undefined ? {} : { index }),
				set: value => set(value, to, how),
			}) ?? []
	)
}

/**
 * What goes in one place on screen: the numbers of a place go together, as one thing.
 * `corner` is down and across from there.
 */
export interface PlacedDimension {
	readonly dimensions: readonly Dimension[]
	readonly at: Vec
	readonly side: DimensionSide | 'corner'
}

const POINTER_OFFSET = 14
const STACKED_BY = 26

/** Whether what a handle says goes outside of it: all but a place, and the whole of it. */
export const saysOutside = ({ kind, name }: Handle): boolean =>
	kind === 'offset' ||
	kind === 'arrow' ||
	kind === 'chevron' ||
	kind === 'slide' ||
	kind === 'direction' ||
	(kind === 'point' && name === 'vertex')

/**
 * Where the numbers of a handle being dragged go: by the one of its `kind` nearest the
 * pointer, which is the one taken hold of, on the side of it that it goes out toward. An
 * offset has an outline on either side, and goes away from the rest of them, as a ring
 * has a side toward the center that is just as much outside of it.
 */
function outsideOfHandle(
	grip: Grip & { readonly transform: Mat },
	kind: Handle['kind'],
	[pointerX, pointerY]: Vec,
	onScreen: (at: Vec, transform: Mat) => Vec
): { at: Vec; side: DimensionSide } | null {
	const screen = (at: Vec): Vec => onScreen(at, grip.transform)
	const ofKind = grip.handles.flatMap(handle =>
		handle.kind === kind && handle.at !== undefined && saysOutside(handle)
			? [{ handle, at: screen(handle.at) }]
			: []
	)
	const [first] = ofKind
	if (first === undefined) return null
	const distance = ([x, y]: Vec) => Math.hypot(x - pointerX, y - pointerY)
	const { handle, at } = ofKind.reduce((a, b) => (distance(b.at) < distance(a.at) ? b : a), first)
	const between = (from: Vec, to: Vec): Vec => [to[0] - from[0], to[1] - from[1]]

	let out: Vec
	if (handle.angle === undefined) {
		out = handle.pivot === undefined ? [1, 0] : between(screen(handle.pivot), at)
	} else {
		const radians = (handle.angle * Math.PI) / 180
		const [localX, localY] = handle.at!
		out = between(at, screen([localX + Math.cos(radians), localY + Math.sin(radians)]))
	}
	const middle: Vec = [
		ofKind.reduce((sum, o) => sum + o.at[0], 0) / ofKind.length,
		ofKind.reduce((sum, o) => sum + o.at[1], 0) / ofKind.length,
	]
	const away = between(middle, at)
	const back = handle.kind === 'offset' ? away[0] * out[0] + away[1] * out[1] < 0 : handle.inward === true
	const [x, y] = back ? [-out[0], -out[1]] : out
	const side = Math.abs(x) >= Math.abs(y) ? (x < 0 ? 'left' : 'right') : y < 0 ? 'above' : 'below'
	return { at, side }
}

/**
 * The numbers at `places`, each by the part of the shape it belongs to, as it is in
 * `root`, so that it goes along with what it says. What has no such part, as a matrix
 * written out has not, is stacked by the pointer. Those of a handle of the `outsideOf`
 * kind being dragged go outside of it instead.
 */
export function placedDimensions(
	root: AST,
	env: Env,
	row: string,
	places: readonly DimensionPlace[],
	[pointerX, pointerY]: Vec,
	onScreen: (at: Vec, transform: Mat) => Vec,
	outsideOf: Handle['kind'] | null = null
): PlacedDimension[] {
	const grip = gripAt(root, env, row)
	const outside =
		outsideOf !== null && grip
			? outsideOfHandle(grip, outsideOf, [pointerX, pointerY], onScreen)
			: null
	let stacked = 0
	let outsideAfter = 0
	const placed: PlacedDimension[] = []
	for (const place of places) {
		const dimension = dimensionAt(root, env, row, place)
		if (dimension === null) continue
		const mark = grip?.marks?.find(
			({ route, index }) => route.join() === place.route.join() && index === place.index
		)
		if (!mark || !grip) {
			const at: Vec = [pointerX + POINTER_OFFSET, pointerY + POINTER_OFFSET + STACKED_BY * stacked++]
			placed.push({ dimensions: [dimension], at, side: 'corner' })
			continue
		}
		const last = placed.at(-1)
		// A number of another part goes clear of the one before, as it is by the same handle.
		if (outside && last && last.dimensions[0]!.route.join() !== place.route.join()) outsideAfter++
		const at: Vec = outside
			? [outside.at[0], outside.at[1] + (outside.side === 'above' ? -1 : 1) * STACKED_BY * outsideAfter]
			: onScreen(mark.at, grip.transform)
		const side = outside?.side ?? mark.side
		const together =
			last !== undefined &&
			last.side === side &&
			last.at[0] === at[0] &&
			last.at[1] === at[1] &&
			last.dimensions[0]!.route.join() === place.route.join()
		if (together) placed[placed.length - 1] = { ...last, dimensions: [...last.dimensions, dimension] }
		else placed.push({ dimensions: [dimension], at, side })
	}
	return placed
}

const DIMENSION_GAP = 14
const ROOM_MARGIN = 8

/** The top left of something of `size`, to the `side` of `at`, inside of `room`. */
export function placedBeside(
	[x, y]: Vec,
	side: PlacedDimension['side'],
	[width, height]: Vec,
	[roomWidth, roomHeight]: Vec
): Vec {
	const left =
		side === 'left'
			? x - width - DIMENSION_GAP
			: side === 'right'
				? x + DIMENSION_GAP
				: side === 'corner' || side === 'above-start'
					? x
					: x - width / 2
	const top =
		side === 'above' || side === 'above-start'
			? y - height - DIMENSION_GAP
			: side === 'below'
				? y + DIMENSION_GAP
				: side === 'corner'
					? y
					: y - height / 2
	return [
		Math.max(ROOM_MARGIN, Math.min(left, roomWidth - width - ROOM_MARGIN)),
		Math.max(ROOM_MARGIN, Math.min(top, roomHeight - height - ROOM_MARGIN)),
	]
}

/** What has to change, for the number at a place to be `value`. */
export function dimensionChange({ route, index, length }: Dimension, value: number): Change {
	if (index === undefined) return { route, value }
	return { route, value: Array.from({ length }, (_, i) => (i === index ? value : UNSET)) }
}

function linesOf(root: AST, env: Env, row: string, changes: readonly Change[]): string[] {
	const lines = changes.flatMap(({ route, value: wanted }) => {
		const read = readAt(root, env, row, route)
		if (read === null) return []
		const { label, expected, options, value } = read
		// A percentage as a percentage, as it is in a field, and it would mean nothing without saying so.
		if (typeof value === 'number') {
			const { scale, suffix = '' } = options
			return [scale === undefined ? `${label} ${shown(value)}` : `${label} ${shown(value * scale)}${suffix}`]
		}
		if (!isNumbers(value)) return []
		// Of a vector, only what was asked of it, as what it is called on its own.
		if (Array.isArray(wanted) && wanted.includes(UNSET)) {
			const shape = expected === null ? null : unwrapLazy(expected).shape
			return value.flatMap((element, i) => {
				if (wanted[i] === UNSET) return []
				const title =
					shape?.kind === 'tuple' ? textOf(shape.elements[i]?.meta?.get('title')) : null
				return [`${title ?? `${label} ${i}`} ${shown(element)}`]
			})
		}
		return [`${label} ${value.map(shown).join(', ')}`]
	})
	return [...new Set(lines)]
}

/** What `route` goes down to from `start`, through the calls on the way. */
function nodeAt(start: AST, startEnv: Env, route: readonly number[]): AST | null {
	return placeAt(start, startEnv, route)?.node ?? null
}

/** The same, with what it sees there. In a function, it is where a call to it has it written. */
function placeAt(start: AST, startEnv: Env, route: readonly number[]): { node: AST; env: Env } | null {
	let node = start
	let env = startEnv
	for (const arg of route) {
		const found = follow(node, env)
		if (found === null) return null
		const call = bare(found.node)
		if (call.kind !== 'call') return null
		const inside = enterNode(call, found.env)
		const name = call.kwargs === undefined ? undefined : callParameters(call, inside)?.names[arg]
		const next = call.args[arg] ?? (name === undefined ? undefined : call.kwargs?.get(name))
		if (next === undefined) return null
		env = inside
		node = next
	}
	return writtenFor(node, env)
}

/**
 * `ast`, with the argument on the call at `route` being `added`: next if it comes next, and by
 * its name if there are others not said before it.
 */
function withArgument(ast: AST, route: readonly number[], added: AST, env: Env): AST | null {
	const call = bare(ast)
	const [arg, ...rest] = route
	if (call.kind !== 'call' || arg === undefined) return null
	const args = [...call.args]
	if (rest.length === 0) {
		if (arg < args.length) return null
		if (arg > args.length) {
			const name = callParameters(call, enterNode(call, env))?.names[arg]
			if (name === undefined) return null
			const named = new CallAST(call.head, args, new Map([...(call.kwargs ?? []), [name, added]]))
			return ast.kind === 'meta' ? new MetaAST(ast.metadata, named) : named
		}
		args.push(added)
	} else {
		const within = args[arg] && withArgument(args[arg], rest, added, env)
		if (!within) return null
		args[arg] = within
	}
	const next = new CallAST(call.head, args, call.kwargs)
	return ast.kind === 'meta' ? new MetaAST(ast.metadata, next) : next
}

/** `root` with an argument that was left unsaid on the row at `row` said. */
function withAddedArgument(
	root: AST,
	env: Env,
	row: string,
	route: readonly number[],
	value: unknown
): AST | null {
	const reached = reach(root, env, row)
	const last = reached?.chain.at(-1)
	if (!reached || !last) return null
	// Where the call is, which is where what it calls goes by its name: a function of the program's
	// own is not known from outside of it, and one left out before this is said by name.
	const next = withArgument(last.ast, route, toAst(value, null), last.env)
	return next === null ? null : withParent(reached.chain, last.replace(next))
}

const isPlainRecord = (value: unknown): value is Readonly<Record<string, unknown>> =>
	typeof value === 'object' && value !== null && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype

/**
 * `root`, with the record at `place` coming to `value`, where working backward cannot make it so
 * for there being more said in `value` than is written: each part that is to be something else is
 * written where it is said, or worked backward from what says it, and what is not said yet is said
 * after the rest. What is not written as a record, as one referred to is not, is spread into one
 * that says what is different after it, and so is left as it is for whatever else refers to it.
 */
function recordChanged(root: AST, env: Env, place: { node: AST; env: Env } | null, value: unknown): AST | null {
	if (place === null || !isPlainRecord(value)) return null
	const now = evaluate(place.node, place.env).value
	if (!isPlainRecord(now)) return null
	const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)
	const keys = Object.keys(value).filter(key => !same(now[key], value[key]))
	if (keys.length === 0) return root
	const written = bare(place.node)
	if (written.kind !== 'record') {
		const over = new RecordAST([new SpreadAST(place.node), ...keys.map(key => [key, toAst(value[key], null)] as const)])
		return withReplaced(root, new Map<AST, AST>([[place.node, over]]))
	}
	// What is written out is written anew, and what is worked out is left to be worked backward.
	const worked: [AST, unknown][] = []
	const said = new Set<string>()
	const fields = written.fields.map(field => {
		if ('kind' in field || !keys.includes(field[0])) return field
		said.add(field[0])
		if (isWrittenOut(field[1])) return [field[0], toAst(value[field[0]], null)] as const
		worked.push([field[1], value[field[0]]])
		return field
	})
	const added = keys.filter(key => !said.has(key)).map(key => [key, toAst(value[key], null)] as const)
	let next: AST | null = withReplaced(root, new Map<AST, AST>([[written, new RecordAST([...fields, ...added], written.optional)]]))
	for (const [node, to] of worked) {
		if (next === null) break
		const solved: AST | null = solve(next, env, node, to).ast ?? null
		// A value of a host's own that nothing written can be changed to make, as a gradient whose
		// ends were not said is, is written as it says it is: where it is made, and not where it
		// is referred to, which would be for something else to say.
		const says = typeof (to as { [AS_SOURCE]?: unknown } | null)?.[AS_SOURCE] === 'function'
		next = solved ?? (says && bare(node).kind === 'call' ? withReplaced(next, new Map<AST, AST>([[node, toAst(to, null)]])) : null)
	}
	return next
}

/** Whether `ast` is a value written as it is, with nothing in it to work out. */
const isWrittenOut = (ast: AST): boolean => {
	const node = bare(ast)
	return (
		node.kind === 'lit' ||
		(node.kind === 'vec' && node.elements.every(isWrittenOut)) ||
		(node.kind === 'record' && node.fields.every(field => !('kind' in field) && isWrittenOut(field[1])))
	)
}

/** Whether there is a NaN anywhere in `value`: itself, or in a vector or a record, however far in. */
function hasNaN(value: unknown): boolean {
	if (typeof value === 'number') return Number.isNaN(value)
	if (Array.isArray(value)) return value.some(hasNaN)
	if (value === null || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) return false
	return Object.values(value).some(hasNaN)
}

/**
 * `root` with `changes` made to the row at `row`, each in turn, as each edit makes a
 * new program for the next. Null, with why, if one of them cannot be.
 */
export function changed(
	root: AST,
	env: Env,
	row: string,
	changes: readonly Change[]
): { ast: AST | null; problem: string | null } {
	// What is not a number is nothing to write, wherever it came from: a program stays as it was.
	if (changes.some(({ value }) => hasNaN(value))) return { ast: null, problem: 'that comes to what is not a number' }
	// What is written as it is goes first, so that what is worked out from it, as a center can be
	// from a radius, already comes to what it is to be, rather than what it refers to being changed.
	const written = (change: Change): boolean => {
		const found = rowAt(root, env, change.row ?? row)
		const node = found && nodeAt(found.node, found.env, change.route)
		return node !== null && isWritten(node, change.value)
	}
	const inOrder = [...changes.filter(written), ...changes.filter(change => !written(change))]
	let next = root
	// What the rest of the changes say stays as they say it, so that one of them is not had by
	// way of another: a corner pulled down grows the height, and does not move the top.
	const saidBy = (change: Change): AST[] => {
		const found = rowAt(next, env, change.row ?? row)
		const node = found && nodeAt(found.node, found.env, change.route)
		return node ? partsSaid(node, change.value) : []
	}
	const heldFor = (change: Change): ReadonlySet<AST> => {
		const own = new Set(saidBy(change))
		return new Set(inOrder.filter(other => other !== change).flatMap(saidBy).filter(node => !own.has(node)))
	}
	for (const change of inOrder) {
		const { route, value, row: elsewhere } = change
		const of = elsewhere ?? row
		const found = rowAt(next, env, of)
		const node = found && nodeAt(found.node, found.env, route)
		if (!node) {
			const added = withAddedArgument(next, env, of, route, value)
			if (added === null) return { ast: null, problem: 'that is no longer there' }
			next = added
			continue
		}
		const held = heldFor(change)
		const at = (now: AST) => {
			const there = rowAt(now, env, of)
			return there && placeAt(there.node, there.env, route)
		}
		const { ast, diagnostics } = solve(next, env, node, value, { held, open: found!.open, at })
		// A place that can go only one way goes as far as it can: the rest stays.
		const some =
			ast ?? translatedTo(next, root, env, of, route, value) ?? partsChanged(next, env, of, route, value, held) ?? recordChanged(next, env, at(next), value)
		if (some === null) {
			return { ast: null, problem: diagnostics[0]?.message ?? 'cannot be moved' }
		}
		next = some
	}
	return { ast: next, problem: null }
}

/** The parts of `node` that `value` says anything of: each element it says, or all of it. */
function partsSaid(node: AST, value: unknown): AST[] {
	if (value === UNSET) return []
	const written = bare(node)
	if (Array.isArray(value) && written.kind === 'vec' && written.elements.length === value.length) {
		return written.elements.flatMap((element, i) => partsSaid(element, value[i]))
	}
	return node === written ? [node] : [node, written]
}

/** Whether `ast` is a place written out: two numbers, as they are. */
export const isWrittenPlace = (ast: AST): ast is VecAST =>
	ast.kind === 'vec' && ast.elements.length === 2 && ast.elements.every(element => bare(element).kind === 'lit')

/**
 * `root`, with the place at `route` of the row at `row` moved to `value` by moving as far all that it
 * is worked out from that is written there as a place: what is made of places goes as they do, as
 * what is across a line goes with the line and what it is of, when all of a shape is moved. What it
 * refers to is not moved by it. Null if it is not a place, or it would not come to that.
 */
function translatedTo(
	root: AST,
	/** As it was before what is being done now, which is how far it is to go from. */
	before: AST,
	env: Env,
	row: string,
	route: readonly number[],
	value: unknown
): AST | null {
	if (!isPoint(value)) return null
	const found = rowAt(root, env, row)
	const node = found && nodeAt(found.node, found.env, route)
	const now = readAt(before, env, row, route)?.value
	if (!node || !isPoint(now)) return null
	const [dx, dy] = [value[0] - now[0], value[1] - now[1]]
	const replaced = new Map<AST, AST>()
	const visit = (ast: AST, isPlace: boolean): void => {
		const it = bare(ast)
		if (isPlace && isWrittenPlace(it)) {
			const [x, y] = it.elements.map(element => (bare(element) as LitAST).value as number) as [number, number]
			replaced.set(it, new VecAST([new LitAST(roundedTo(x + dx, FINEST)), new LitAST(roundedTo(y + dy, FINEST))]))
			return
		}
		if (it.kind !== 'call') return
		const head = evaluate(it.head, env).value
		if (!isTypedHostFn(head)) return
		it.args.forEach((arg, i) => {
			const type = head.paramTypes[i] ?? head.variadicTail
			const draws = type === undefined ? null : drawOf(type)
			if (draws === 'point' || draws === 'line' || draws === 'path') visit(arg, draws === 'point')
		})
	}
	visit(node, false)
	if (replaced.size === 0) return null
	const next = withReplaced(root, replaced)
	const got = readAt(next, env, row, route)?.value
	return isPoint(got) && Math.hypot(got[0] - value[0], got[1] - value[1]) < 1e-6 * (1 + Math.hypot(dx, dy)) ? next : null
}

/** `root`, with each part of what is wanted that can be there, or null if none can. */
function partsChanged(
	root: AST,
	env: Env,
	row: string,
	route: readonly number[],
	value: unknown,
	held: ReadonlySet<AST>
): AST | null {
	if (!Array.isArray(value)) return null
	const inOrder = (order: readonly number[]): AST => {
		let next = root
		for (const i of order) {
			const part = value[i]
			if (part === UNSET) continue
			const found = rowAt(next, env, row)
			const node = found && nodeAt(found.node, found.env, route)
			const only = value.map((_, j) => (j === i ? part : UNSET))
			next = (node && solve(next, env, node, only, { held }).ast) ?? next
		}
		return next
	}
	const order = value.map((_, i) => i)
	// What can go only along a slant, as along a line, goes by one axis or the other: whichever
	// comes nearer to where it is wanted. What each axis says of its own comes to the same either way.
	const tries = value.length === 2 ? [inOrder(order), inOrder([...order].reverse())] : [inOrder(order)]
	const missBy = (next: AST): number => {
		const found = rowAt(next, env, row)
		const node = found && nodeAt(found.node, found.env, route)
		const got = node && evaluate(node, found.env).value
		if (!Array.isArray(got)) return Infinity
		return Math.hypot(...value.map((part, i) => (part === UNSET || typeof part !== 'number' || typeof got[i] !== 'number' ? 0 : got[i] - part)))
	}
	const changed = tries.filter(next => next !== root)
	if (changed.length === 0) return null
	return changed.reduce((best, next) => (missBy(next) < missBy(best) ? next : best))
}

/** Where a box is drawn from or to, and what is there, if anything. */
export interface Corner {
	readonly at: Vec
	readonly snap: SnapPoint | null
}

/**
 * The corners a box is drawn between, as the one it goes from, up and left, and the one it goes
 * to: each way, the one that is less that way, with what it is on that way. Drawn back the other
 * way, what it ends on is where it goes from, that way, and what it started on is how far it goes,
 * as it would be drawn forwards. Null for a corner on nothing either way.
 */
export function cornersInOrder(start: Corner, end: Corner): { from: Corner; to: Corner } {
	const lessOn = (axis: 0 | 1): readonly [Corner, Corner] => (end.at[axis] < start.at[axis] ? [end, start] : [start, end])
	const [[fromX, toX], [fromY, toY]] = [lessOn(0), lessOn(1)]
	return { from: cornerOf(fromX, fromY), to: cornerOf(toX, toY) }
}

/** A corner across as `across` is, and down as `down` is, on what each of them is on that way. */
function cornerOf(across: Corner, down: Corner): Corner {
	if (across === down) return across
	const at: Vec = [across.at[0], down.at[1]]
	const part = ({ at, snap }: Corner, axis: 0 | 1): Place | null => {
		const place = snap === null || !canRefer(snap) ? null : placeOfSnap(snap)
		if (place === null) return null
		const parts = partsOf(place)
		if (parts !== null) return { ast: parts[axis], parts: place.parts }
		return { ast: new CallAST(new SymAST(axis === 0 ? 'first' : 'last'), [place.ast]), parts: place.parts }
	}
	const [x, y] = [part(across, 0), part(down, 1)]
	if (x === null && y === null) return { at, snap: null }
	const written = (place: Place | null, axis: 0 | 1): AST => place?.ast ?? new LitAST(at[axis])
	const code: Place = { ast: new VecAST([written(x, 0), written(y, 1)]), parts: new Map([...(x?.parts ?? []), ...(y?.parts ?? [])]) }
	return { at, snap: { at, target: null, label: '', code } }
}
