<script setup lang="ts">
import { isProgram } from '@glisp/tweeq/structure'
import { type Program } from '@glisp/tweeq/structure'
import type { AST, LetAST } from '@glisp/lang'
import { type GlispDocument } from '@glisp/tweeq'
import { copiedRows, pastedRows, reach, withParent } from '@glisp/tweeq/rowsClipboard'
import { capitalCase, layersOf, renameBindingAt, REWRITE_ICONS, rewritesOf, titleOf, withoutBinding } from '@glisp/tweeq/structure'
import { Icon } from 'tweeq/Icon'
import { iconOfFunction } from './functionIcons'
import { useEventListener, useResizeObserver } from '@vueuse/core'
import { mat2d, vec2 } from 'linearly'
import { toPath2D } from 'pave/path/canvas'
import { bounds } from 'pave/path/metrics'
import { transform } from 'pave/path/modifiers'
import { useAppConfigStore } from 'tweeq/stores/appConfig'
import { useZUI } from 'tweeq/use/useZUI'
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, useTemplateRef, watch, watchEffect } from 'vue'
import { caretAt, indexAt } from '@qnu/typography'

import Cards from './Cards.vue'
import { cardsOf, rowsReferringTo, withCardAt, withCardValue, withCardWidth } from './cards'
import Dimensions from './Dimensions.vue'
import Rulers from './Rulers.vue'
import {
	type Modulation,
	modulationAt,
	type PathAnchor,
	endOf,
	penEndAt,
	withAnchorAdded,
	withAnchorsClosed,
	withAnchorsJoined,
	withPointRemoved,
	withPointInserted,
} from './modulate'
import { evenFrom, otherControl, type Change, type AxesValue, type Frame, type Grip, type GraphPaperValue, type Handle, type HandleDrag, type Mat, NO_PAINT, type Paint, type Path, type Vec, inkOn, isArgumentPlace, isGradient, isGradientEnd, GRADIENT_GUIDES, onlyShapes } from './graphics'
import { endsIn, flatFill, sampledStops } from './gradient'
import { dotTile, graphPaperPositions, graphPaperStep } from './graphPaper'
import { rowsAbout, viewBetween } from './rows'
import {
	changed,
	type Dimension,
	type PlacedDimension,
	dimensionChanges,
	dimensionsHeld,
	solidOf,
	dimensionsDrawn,
	dimensionsMoved,
	dimensionsOf,
	dragStep,
	drawn,
	drawnFrom,
	capsuleReaching,
	drawnThrough,
	type EllipseMode,
	type PlaceDrawn,
	gripAt,
	TEXT_SIZE,
	typedAs,
	typedInto,
	kerningCopied,
	kerningPasted,
	type KerningCopied,
	holdsText,
	nameFromText,
	kerningAfterTyping,
	typedBetween,
	withGripsOfParts,
	withTextTyped,
	gripOfRows,
	alignedByReference,
	alignedPartsByReference,
	callGoneInto,
	callGoneThrough,
	diveAt,
	diveIntoRow,
	paintedRow,
	innerPathsOf,
	rowsOfPointsIn,
	isOutside,
	isWithin,
	rowsPaintedBy,
	rowTakenAt,
	linked,
	nameFor,
	axesThrough,
	axesCrossing,
	alignmentsNear,
	placeOnRow,
	type AnchorLined,
	nearestSnap,
	acquirable,
	acquirableAt,
	withOneAcquired,
	snapsInView,
	withAcquired,
	alongSnapped,
	movedOnto,
	pulledOnto,
	drawnOnto,
	isPlaceOf,
	closingPulled,
	penGuided,
	penned,
	hasInside,
	widthOfLine,
	placedDimensions,
	saysOutside,
	withExpressionAt,
	readoutOf,
	roundedChanges,
	roundedTo,
	rowsChanged,
	isRowLocked,
	rowsWithin,
	selects,
	type Anchor,
	boundsOfRows,
	cornersOfBox,
	withBoxHandles,
	hiddenShapesOf,
	pathOfRow,
	paintedIn,
	sceneOf,
	type Shape,
	SHAPE_ATTRIBUTES,
	isArtboardRow,
	type ShapeAttributes,
	type ShapeTool,
	type SnapPoint,
	snappableIn,
	snapPointsOf,
	evenlyFrom,
	facesWhenDrawn,
	placesTakenBy,
	anchorsAlong,
	baseFollowing,
	inOf,
	penRowIn,
	nameOfKind,
	pencilCloses,
	pencilled,
	pencilledAs,
	rowsOfHandle,
	parametersOfHandle,
	isGuide,
	isPlaced,
	isDirectlyIn,
	numbersChanged,
	isOutlined,
	lineOfShape,
	markOfShape,
	withGuideHandles,
	withBoxOfParts,
	boxMeasured,
	hasSizeMeasured,
	withBoxMeasured,
	numbersDifferent,
	whatStayed,
	boxWithCornerAt,
	placeOfNumbers,
	type Measured,
	type PartsOfRow,
	gripOfPointsOrNot,
	partKeyOf,
	placePartOf,
	WORKED_OUT,
	gripWithoutSegments,
	pointsWithin,
	canRefer,
	lineNear,
	cornersInOrder,
	penKind,
} from './scene'
import { artboardDrawn, boardAt, boardOf, canvasLayersOf, nameForArtboard, presetNamed, sizeOf, withArtboardAdded, withLayersTakenIn, withLayerWhere, withLayerOnto } from './artboards'
import { htmlOfText, textOfHtml } from './richText'
import { type GuideEnd, guideDimensions, guideDrawn, type GuideKind } from './guideTool'
import { type RulerAxis, rulerAt, type RulerPlace } from './rulers'
import { BRUSHES, type Brush, type BrushContext, brushed, type BrushName, type Guides, isBrush, isProgramTool, programBrush } from './brushes'
import { toolsOfProgram } from './programTools'
import { fitFurther, NOTHING_SETTLED, pathOfFit, type PencilFit, samplesOf, type Steady, steadied } from './pencilFit'
import { paintOfLine, sidesAfterKey, withPaintDrawn } from './toolAttributes'
import { useHostDelete } from '@glisp/tweeq'

const props = defineProps<{
	document: GlispDocument
	/** The rows selected, as the tree has them too. */
	selected: readonly string[]
	/** What is pressed is to be chosen, and nothing else comes of the press. */
	picking?: boolean
	/** Where the program's origin is on screen, until the view has been moved. */
	origin: readonly [number, number]
	/** What a press does, if it draws. */
	drawing?: ShapeTool | 'artboard' | 'guide' | 'pen' | 'pencil' | 'text' | BrushName | `program:${string}` | null
	/** What is taken hold of is the points of a path, and not the whole of anything. */
	byPoints?: boolean
	/** What it draws from, of which what it draws has a copy. */
	attributes?: { readonly paint: Paint; readonly shape: ShapeAttributes; readonly textStyle?: string }
	/** A drag says its numbers exactly, and they can be typed once it is let go of. */
	dimensions?: boolean
	/** A drag or a drawing goes to what it comes near. */
	snapping?: boolean
	/** It goes as well to where a line would be if it went on past its ends. */
	snappingBeyond?: boolean
	/** Whether what is snapped to is referred to, rather than only its numbers written: on unless it says. */
	referring?: boolean
	/** Where something is about to be added, to say so while it is being chosen. */
	addingAt?: Vec | null
	/** Where the rulers go, along the top and down the side of it, or none. */
	rulers?: RulerPlace | null
	/** Whether what is written at `path` can refer to the card at `row`. */
	canLinkCard?: (row: string, path: string) => boolean
	/** Whether the action `id` would be done at once, as what is selected is all it needs. */
	actionRunsNow?: (id: string) => boolean
	/** The rows that have just fired, or been done, to light up for a moment. */
	firing?: readonly string[]
	/** A field to show: where it has each place go to, over all that is seen. */
	field?: ((place: Vec) => Vec) | null
}>()

const emit = defineEmits<{
	select: [rows: readonly string[]]
	/** A card was pulled onto what is written at `path`, which is to refer to it. */
	linkCard: [row: string, path: string]
	/** The action `id`, kept on the canvas, is to be done once it has what it needs. */
	askAction: [id: string]
	/** Something has been pressed on, while choosing, and whether Option was down, which asks for it to be referred to. */
	pick: [row: string, referring: boolean]
	/** A right click, and the row of what it was on, if anything. */
	menu: [x: number, y: number, row: string | null]
	/** A right click on a handle of the row at `row`, and where what it is about is written. */
	handleMenu: [x: number, y: number, parameters: readonly string[], row: string]
	/** One of what the tools draw from has been changed from the canvas, as by a key while drawing. */
	attribute: [name: keyof ShapeAttributes, value: number]
	/** The parts of rows that have been chosen, as the rows of the arguments they are, for the inspector to pick out too. */
	chosen: [rows: readonly string[]]
}>()

const SOURCE_ALPHA = 0.5
/** How a guide that is selected is told from one that is not, being always in the same color. */
const GUIDE_HIGHLIGHT_ALPHA = 0.25
const GUIDE_HIGHLIGHT_WIDTH = 7
const POINT_HIGHLIGHT_RADIUS = 14
/** How far apart, on the screen, the places are that a field is shown at, about. */
const FIELD_STEP = 32
/** How many parts a line of a field is drawn in, each fainter than the one before. */
const FIELD_PARTS = 8
/** The same at the least, where they are on a graph paper, which may be finer than can be told apart. */
const FIELD_LEAST = 16
/** How see-through what a field is shown by is, over what is drawn. */
const FIELD_ALPHA = 0.7
/** The same of a point that is one of several of a row, as those of a point cloud are, which are too near each other for as much. */
const CLOUD_HIGHLIGHT_RADIUS = 6
/** How much there is to see of what is outside of what is isolated. */
const OUTSIDE_ALPHA = 0.25
const UNPAINTED_ALPHA = 0.25

const VIEW_KEY = 'glisp.canvas.view'
const VIEW_SAVE_MS = 200

/** How the view was left, in this browser. */
function storedView(): mat2d | null {
	try {
		const stored = JSON.parse(localStorage.getItem(VIEW_KEY) ?? 'null') as unknown
		return Array.isArray(stored) &&
			stored.length === 6 &&
			stored.every(n => typeof n === 'number' && Number.isFinite(n))
			? (stored as unknown as mat2d)
			: null
	} catch {
		return null
	}
}

const $canvas = useTemplateRef<HTMLCanvasElement>('$canvas')
const size = ref<[number, number]>([0, 0])
/** From the program's coordinates to the screen's. */
const view = shallowRef<mat2d>(storedView() ?? mat2d.fromTranslation([...props.origin]))
/** The row of what the pointer is over, which is about to be selected. */
const hovered = ref<string | null>(null)
const hoveredHandle = ref<number | null>(null)
/**
 * Among points, the points of what the pointer is over that is not selected yet, and the one it
 * is on, if any: what a click there would choose, along with selecting what it is of.
 */
const peeked = shallowRef<{
	readonly row: string
	readonly handles: readonly { readonly handle: Handle; readonly row: string }[]
	readonly mat: mat2d
	readonly index: number | null
} | null>(null)
/** A point chosen by the click that selects what it is of, to be chosen once that is selected. */
let chosenOnSelect: string | null = null
/** The handle being dragged, which is all there is to see of the pointer meanwhile. */
const draggedHandle = ref<number | null>(null)
/**
 * The row whose handles these still are, a part of it having been selected by clicking
 * one. To the canvas it is that row that is selected, or there would be nothing to go on with.
 */
const keptRow = defineModel<string | null>('keptRow', { default: null })
/** The row gone into, outside of which everything is faint and out of reach. */
const isolation = defineModel<readonly string[]>('isolation', { default: () => [] })

// A function gone into by a call to it is worked on as that call has it, for as long as it is gone into.
watchEffect(
	() => {
		const { root, env } = props.document
		callGoneInto.value = callGoneThrough(root.value, env.value, isolation.value)
	},
	{ flush: 'sync' }
)
onBeforeUnmount(() => {
	callGoneInto.value = null
})
/**
 * The artboard that is being worked on, which is shown as such, and stays so until another is:
 * the one that something was last drawn onto, or that what was last selected is on, or is.
 */
const activeBoard = defineModel<string | null>('activeBoard', { default: null })
const isolated = computed(() => isolation.value.at(-1) ?? null)
const taken = computed(() => rowsAbout(props.selected, keptRow.value))
/**
 * How far round what is selected has been turned, where nothing written says that. It is only
 * how the box around it is seen, and it lasts for as long as those stay selected.
 */
const boxTurn = shallowRef(0)
watch(taken, (rows, before) => {
	if (keptRow.value !== null && !rows.includes(keptRow.value)) keptRow.value = null
	if (rows.join() !== before.join()) boxTurn.value = 0
})
/** A place on the canvas turned round its origin by `angle` degrees, as a box's sides are. */
const turnedOnCanvas = ([x, y]: Vec, angle: number): Vec => {
	const [cos, sin] = [Math.cos((angle * Math.PI) / 180), Math.sin((angle * Math.PI) / 180)]
	return [x * cos - y * sin, x * sin + y * cos]
}
/** Two places on screen on the line that something going by even angles is on. */
const evenLine = shallowRef<readonly [Vec, Vec] | null>(null)
/** What is being referred to, or would be if pressed here: which is said in the color of that. */
const linking = shallowRef<SnapPoint | null>(null)
/**
 * The anchor a pen has got to, if it has been pulled, which nothing drawn says yet: what
 * comes out of it is not a part of the path until there is somewhere for that to go.
 */
const penPulled = shallowRef<{ readonly at: Vec; readonly out: Vec; readonly into?: Vec } | null>(null)
/** Where a pencil has been, and the program it is being drawn on, until it is let go of. */
const pencilStroke = shallowRef<readonly Vec[] | null>(null)
let pencilBase: Program | null = null
let pencilFit: PencilFit = NOTHING_SETTLED
let pencilSteady: Steady | null = null
/** A brush while it is in the middle of something, which can take any number of presses. */
let brush: {
	readonly def: Brush
	state: unknown
	base: Program
	readonly at: Vec
	/** The program as the brush last wrote it: anything else is something other than the brush having changed it. */
	wrote: Program
} | null = null
/** The artboard that what is being drawn will go onto, by where it was begun, while it is drawn. */
const drawingOnto = shallowRef<string | null>(null)
/** The layers there were when that was begun: what is not one of them is what is being drawn. */
let drawnBefore: ReadonlySet<string> = new Set()
const brushGuides = shallowRef<Guides | null>(null)
/** Where the pointer is, for a brush that shows how far around it reaches. */
const brushPointer = shallowRef<Vec | null>(null)
/** Where the pointer really is, which is ahead of the stroke by what steadying it holds back. */
let pencilTip: Vec | null = null
/** How far on screen a pencil goes before that is somewhere else. */
const PENCIL_STEP = 1
const BRUSH_SEEDS = 1_000_000
/** How long on screen the stretch still changing can be, at most: all that ever moves behind a pencil. */
const PENCIL_LONGEST = 100
const PENCIL_LONGEST_PER_SMOOTHNESS = 20
/** The corners, on screen, of a range being drawn. */
const range = shallowRef<{ from: Vec; to: Vec } | null>(null)
/** How much finer than a pixel what a handle changes is, where that is small. */
const FINE_BY = 100

/** As finely as a pointer can say anything, as things are on screen now. */
const pointerStep = (): number => dragStep(view.value[0], window.devicePixelRatio)

const roundedPlace = (x: number, y: number): Vec => {
	const [wx, wy] = fromScreen(x, y)
	const step = pointerStep()
	return [roundedTo(wx, step), roundedTo(wy, step)]
}

/** A way to take something, to see what it takes with it. */
const TRIAL: Vec = [37.3, 41.9]
const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1]]
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1]]

/** The rows that would come out differently, for what is at `row` to change like this. */
function changedBy(row: string, changes: readonly Change[], root?: AST): Set<string> {
	const { env, root: current } = props.document
	const from = root ?? current.value
	const { ast } = apply(row, changes, from)
	return new Set([row, ...(ast === null ? [] : rowsChanged(from, ast, env.value))])
}

/** What moving `rows` can line up, and with what, none of which is moving too. */
function snapsFor(rows: readonly Moving[]): {
	own: SnapPoint[]
	others: SnapPoint[]
} {
	const { env, root } = props.document
	const shapes = sceneOf(root.value, env.value)
	const moving = new Set<string>()
	for (const { row, grip: held } of rows) {
		for (const changed of changedBy(row, held.move?.(TRIAL) ?? [])) moving.add(changed)
	}
	// Only what is moved snaps, and not what changes along with it, as what it refers to may.
	const taken = rows.map(({ row }) => row)
	const isTaken = (row: string) => taken.some(own => row === own || row.startsWith(`${own}/`))
	return {
		own: snapPointsOf(
			root.value,
			env.value,
			shapes.filter(shape => moving.has(shape.row) && isTaken(shape.row))
		).filter(point => point.to === undefined),
		others: snapPointsOf(root.value, env.value, snappableIn(root.value, env.value), moving),
	}
}

/**
 * Where to take the pointer to, for the nearest of `own` to be on one of `others`, and which of
 * them that is, for it to go on being there.
 */
function snappedMove(
	own: readonly SnapPoint[],
	others: readonly SnapPoint[],
	[fromX, fromY]: Vec,
	[x, y]: Vec
): { to: Vec; by: { own: SnapPoint; snap: SnapPoint } | null } {
	const [ax, ay] = fromScreen(fromX, fromY)
	const [bx, by] = fromScreen(x, y)
	const [dx, dy] = [bx - ax, by - ay]
	let best: { own: SnapPoint; snap: SnapPoint; distance: number; delta: Vec } | null = null
	for (const point of own) {
		const { at } = point
		const moved: Vec = [at[0] + dx, at[1] + dy]
		const snap = snapNear(others, moved)
		if (snap === null) continue
		const distance = Math.hypot(snap.at[0] - moved[0], snap.at[1] - moved[1])
		// A place on a place before a place on a line, whichever of its places that is, as for one alone.
		const onLine = snap.line !== undefined
		const better =
			best === null ||
			(onLine === (best.snap.line !== undefined) ? distance < best.distance : !onLine)
		if (better) best = { own: point, snap, distance, delta: [snap.at[0] - at[0], snap.at[1] - at[1]] }
	}
	snapMark.value = best?.snap ?? null
	// Moved as a whole, it goes by its numbers and refers to nothing.
	linking.value = null
	return best === null
		? { to: [x, y], by: null }
		: { to: toScreen([ax + best.delta[0], ay + best.delta[1]], view.value), by: { own: best.own, snap: best.snap } }
}

/** How near, on screen, a place has to be to be snapped to. */
const SNAP_REACH = 8
/** How far, on screen, what snapped can end up from where it snapped to, and still be on it. */
const SNAP_MISS = 0.5

/**
 * What has been gone over since something began to be drawn or moved, with the pointer or with what
 * it moves: an edge goes on past its ends from then on, for where it would go and where it would
 * cross to be snapped to as well, and a place on an edge is lined up with, across and down. Only
 * those, and only the last few, as all of them at once are too many to mean any one of.
 */
const acquired = shallowRef<readonly SnapPoint[]>([])

/** What the pointer is over, at a place on screen, is gone by from then on, of what was last snapped to among. */
function acquireUnder(x: number, y: number): void {
	if (!props.snapping || lastInView === null) return
	const over = acquirableAt(inView(lastInView.points), fromScreen(x, y), SNAP_REACH / view.value[0])
	acquired.value = over.reduce(withOneAcquired, acquired.value)
}

/** Nothing is gone over any more, as what comes next is something else. */
function forgetAcquired(): void {
	if (acquired.value.length > 0) acquired.value = []
	lastInView = null
}

/** What of the program is in view, as two opposite corners of it, in its coordinates. */
const seenCorners = (): readonly [Vec, Vec] => [fromScreen(0, 0), fromScreen(size.value[0], size.value[1])]

/** The last of what was asked to be in view, and what of it was, as the same is asked for each place of what is moved. */
let lastInView: { points: readonly SnapPoint[]; view: mat2d; size: readonly [number, number]; seen: SnapPoint[] } | null = null

/**
 * Of `points`, what is in view now, wherever the view was when they were worked out: only that is
 * snapped to, what is out of view being nothing that anyone means to go to.
 */
function inView(points: readonly SnapPoint[]): SnapPoint[] {
	if (lastInView?.points === points && lastInView.view === view.value && lastInView.size === size.value) return lastInView.seen
	const seen = snapsInView(points, seenCorners())
	lastInView = { points, view: view.value, size: size.value, seen }
	return seen
}

/**
 * The nearest of `points` within reach of `at` in the program's coordinates, unless turned off.
 * A line it is on is acquired, from then on.
 */
function snapNear(points: readonly SnapPoint[], at: Vec): SnapPoint | null {
	if (!props.snapping) return null
	const reach_ = SNAP_REACH / view.value[0]
	const seen = inView(points)
	// Lined up with a place on something else, across or down, as much as on it.
	const gone = acquired.value
	const snap = nearestSnap(withAcquired([...seen, ...alignmentsNear(seen, at, reach_, gone, props.snappingBeyond)], gone), at, reach_, props.snappingBeyond)
	// What it has got to is gone over as much as what the pointer is over.
	acquired.value = withOneAcquired(gone, acquirable(seen, snap))
	return snap
}

/** Everywhere there is to snap to, on what `root` draws. */
function snapPoints(
	root: AST = props.document.root.value,
	except?: ReadonlySet<string>
): SnapPoint[] {
	const { env } = props.document
	return snapPointsOf(root, env.value, snappableIn(root, env.value), except)
}

const snapAt = (points: readonly SnapPoint[], x: number, y: number): SnapPoint | null =>
	snapNear(points, fromScreen(x, y))

/** Where what is being drawn would come back to and close, lit up as what the pointer has gone to: the same for a pen and for any brush. */
const closeMark = (at: Vec): SnapPoint => ({ at, target: null, label: 'close' })

/** A path being drawn with the pen, which goes on until it is finished. */
let pen: {
	base: Program
	name: string
	anchors: readonly Anchor[]
	/** The program as the pen last wrote it: anything else is something other than the pen having changed it. */
	wrote: Program | null
} | null = null
/**
 * From the last place to where it would go next, on screen, what that lines up by, and what it
 * comes into there by, where it goes to an anchor that says: as it does to the first, closing.
 */
const penLine = shallowRef<[Vec, Vec, (readonly (readonly [Vec, Vec])[])?, Vec?] | null>(null)
/** Where the pointer last was, for what is held down to say at once where a pen would go. */
let penPointer: Vec | null = null

/** What a handle being dragged has made of what it changes, beside the pointer. */
const readout = shallowRef<{
	at: Vec
	lines: readonly string[]
	fallback: string
	place: Vec
} | null>(null)
/**
 * The numbers a drag has got hold of, whichever kind of drag it was: to read as it goes,
 * and to type in once it is let go of, which is all it takes to be at them.
 */
const held = shallowRef<{
	row: string
	places: readonly Dimension[]
	/** Where it is beside, in the program's coordinates, to stay there as the view moves. */
	at: Vec
	/** The kind of handle dragged, if what it says goes outside of it. */
	outsideOf: Handle['kind'] | null
	/** It came of drawing a shape. */
	drawn: boolean
	first: number
	editing: boolean
	/** The program as the drag left it, to go back to. */
	base: AST
	/** The numbers are those of the box around this, there being none written to say them. */
	measured?: Measured
	/** Which of those, as what a drag has not changed is nothing it is about. */
	shown?: readonly number[]
	/** A size goes from this much across and down the box, as it does from a side pulled, with where it is following. */
	stays?: Vec
	/** The numbers are of this corner of it, the way across and down, as it is what has been pulled. */
	corner?: Vec
} | null>(null)
/** What was last typed came to this, which is not someone else having changed it. */
let typed: AST | null = null

/** The numbers of the box around what is `measured`, as they are now, each by what it says. */
function numbersMeasured(measured: Measured, corner?: Vec): Dimension[] {
	const { root, env } = props.document
	const box = boxMeasured(root.value, env.value, measured)
	if (box === null) return []
	const [[left, top], [right, bottom]] = box
	const hasSize = corner === undefined && hasSizeMeasured(root.value, env.value, measured)
	const said: (readonly [string, number])[] = corner
		? [['X', left + corner[0] * (right - left)], ['Y', top + corner[1] * (bottom - top)]]
		: [['X', left], ['Y', top]]
	if (hasSize) said.push(['W', right - left], ['H', bottom - top])
	return said.map(([label, value], index): Dimension => ({
		route: [],
		index,
		label,
		value: Number(value.toFixed(4)),
		options: {},
		length: said.length,
	}))
}

const heldDimensions = computed(() => {
	const { root, env } = props.document
	if (held.value === null) return []
	const { row, places, at, outsideOf, measured, shown, corner, stays } = held.value
	if (measured !== undefined) {
		const dimensions = numbersMeasured(measured, corner).filter(({ index }) => shown?.includes(index!) ?? true)
		const box = boxMeasured(root.value, env.value, measured)
		if (box === null || dimensions.length === 0) return []
		const place = placeOfNumbers(box, dimensions.map(({ index }) => index!), corner, stays)
		return [{ dimensions, at: toScreen(place.at, view.value), side: place.side }]
	}
	return placedDimensions(
		root.value,
		env.value,
		row,
		places,
		toScreen(at, view.value),
		(place, mat) => toScreen(place, gripView(mat)),
		outsideOf
	)
})

/** What each keystroke of an expression starts over from, and whose number it is. */
let beforeExpression: { place: string; ast: AST } | null = null

function hold(
	row: string,
	places: readonly Dimension[],
	[x, y]: Vec,
	first = 0,
	outsideOf: Handle['kind'] | null = null,
	drawn = false
): void {
	beforeExpression = null
	held.value =
		places.length === 0
			? null
			: { row, places, at: fromScreen(x, y), outsideOf, drawn, first, editing: false, base: props.document.root.value }
}

/** Saying the numbers of the box around what is `measured`, for lack of any written ones. */
function holdMeasured(measured: Measured, row: string, [x, y]: Vec, before: AST, pulled: 'side' | Vec | null = null): void {
	beforeExpression = null
	const { root, env } = props.document
	const [was, now] = [boxMeasured(before, env.value, measured), boxMeasured(root.value, env.value, measured)]
	const different = was === null || now === null ? [] : numbersDifferent(was, now)
	const corner = pulled !== null && pulled !== 'side' ? pulled : undefined
	const stayed = was !== null && now !== null ? whatStayed(was, now) : ([0, 0] as Vec)
	// Pulling a side is about how big it is, and pulling a corner about where that is: the rest comes of those.
	const cornerOf = ([[left, top], [right, bottom]]: readonly [Vec, Vec], [cx, cy]: Vec): number[] => [left + cx * (right - left), top + cy * (bottom - top)]
	const shown =
		corner && was !== null && now !== null
			? cornerOf(now, corner).flatMap((value, i) => (Math.abs(value - cornerOf(was, corner)[i]!) > 1e-4 ? [i] : []))
			: pulled === 'side'
				? different.filter(index => index >= 2)
				: different
	if (shown.length === 0) {
		held.value = null
		return
	}
	held.value = {
		shown,
		...(pulled === 'side' ? { stays: stayed } : {}),
		// What stays is the corner across from it, unless both have gone, as with OPT.
		...(corner
			? { corner, stays: [stayed[0] === 0.5 ? 0.5 : 1 - corner[0], stayed[1] === 0.5 ? 0.5 : 1 - corner[1]] as Vec }
			: {}),
		row,
		places: [],
		at: fromScreen(x, y),
		outsideOf: null,
		drawn: false,
		first: 0,
		editing: false,
		base: props.document.root.value,
		measured,
	}
}

function typeDimension(dimension: Dimension, value: number): void {
	if (held.value === null) return
	const { measured, corner, stays } = held.value
	if (measured !== undefined && corner !== undefined && stays !== undefined) {
		const box = boxMeasured(held.value.base, props.document.env.value, measured)
		const numbers = numbersMeasured(measured, corner).map(({ value }) => value)
		const [x = 0, y = 0] = numbers.map((it, i) => (i === dimension.index ? value : it))
		const next = box && withBoxMeasured(held.value.base, props.document.env.value, measured, boxWithCornerAt(box, corner, stays, [x, y]))
		if (!next) return
		typed = next
		commit({ ast: next, problem: null })
		return
	}
	if (measured !== undefined) {
		const numbers = numbersMeasured(measured).map(({ value }) => value)
		const [x = 0, y = 0, width, height] = numbers.map((it, i) => (i === dimension.index ? value : it))
		const { root, env } = props.document
		// From where it was let go of, for a number on its way to being typed to have no lasting effect.
		const boxBefore = boxMeasured(held.value.base, env.value, measured)
		const [wide, tall] = boxBefore ? [boxBefore[1][0] - boxBefore[0][0], boxBefore[1][1] - boxBefore[0][1]] : [0, 0]
		const [newWidth, newHeight] = [width ?? wide, height ?? tall]
		const [stayX, stayY] = held.value.stays ?? [null, null]
		const placed: [number, number] = [
			stayX === null || boxBefore === null ? x : boxBefore[0][0] + stayX * (wide - newWidth),
			stayY === null || boxBefore === null ? y : boxBefore[0][1] + stayY * (tall - newHeight),
		]
		const next = withBoxMeasured(held.value.base, env.value, measured, [...placed, newWidth, newHeight])
		if (next === null || next === root.value) return
		typed = next
		commit({ ast: next, problem: null })
		return
	}
	const { root, env } = props.document
	const { row, base } = held.value
	// What it is worked out from changes for it to come to that, as a handle has it, and the
	// expression stays. Only what cannot be worked back is the number in its place.
	const next = apply(row, dimensionChanges(root.value, env.value, row, dimension, value, base))
	if (dimension.expression && next.ast === null) {
		typeExpression(dimension, String(value))
		return
	}
	typed = next.ast
	commit(next)
}

function typeExpression(dimension: Dimension, text: string): string | null {
	if (held.value === null) return null
	if (held.value.measured !== undefined) return 'This goes by a number.'
	const { root, env } = props.document
	const place = `${dimension.route}/${dimension.index}`
	if (beforeExpression?.place !== place) beforeExpression = { place, ast: root.value }
	const result = withExpressionAt(beforeExpression.ast, env.value, held.value.row, dimension, text)
	const ast = 'ast' in result ? result.ast : beforeExpression.ast
	typed = ast
	commit({ ast, problem: null })
	return 'problem' in result ? result.problem : null
}

function doneTyping(keep: boolean): void {
	const base = held.value?.base
	held.value = null
	if (!keep && isProgram(base) && base !== props.document.root.value) {
		props.document.setRoot(base)
	}
}

// Whatever else changes the program, or the option, these are no longer what they were.
watch(
	() => props.document.root.value,
	root => {
		if (held.value?.editing && root !== typed && root !== held.value.base) held.value = null
	}
)
watch(
	() => props.dimensions,
	() => {
		held.value = null
	}
)

/** What the pointer has snapped to, and where that is, to say so. */
const snapMark = shallowRef<SnapPoint | null>(null)
/**
 * The arrow of the system, as near as can be drawn, with its fill white instead: the tool that
 * goes by parts has always been the white arrow, beside the black one that goes by the whole.
 */
const WHITE_ARROW_PATH = 'M4 2.5v16.6l4.2-4 2.8 6.6 2.9-1.2-2.8-6.6h6.2z'
const WHITE_ARROW_CURSOR = (() => {
	const svg =
		`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">` +
		`<path d="${WHITE_ARROW_PATH}" fill="white" stroke="black" stroke-width="1" stroke-linejoin="round"/>` +
		`</svg>`
	return `url("data:image/svg+xml,${encodeURIComponent(svg)}") 4 2, default`
})()
/** The cursor over nothing in particular, which says which of the two arrows is in hand. */
const baseCursor = computed(() => (props.byPoints ? WHITE_ARROW_CURSOR : props.drawing === 'text' ? 'text' : 'default'))
const cursor = ref(baseCursor.value)
watch(baseCursor, (now, before) => {
	if (cursor.value === before) cursor.value = now
})
/** Why what was asked for could not be, until the next press. */
const problem = ref<string | null>(null)

/** As small as Figma's: 7 or 8 pixels across what a path goes through, and 6 across what pulls it. */
const HANDLE_RADIUS = 3.5
const VERTEX_HALF = 3
const CONTROL_RADIUS = 2.5
const PEN_CONTROL_RADIUS = 2.5
/** How near a handle the pointer has to come for it, which is more than what is drawn of it. */
const HANDLE_REACH = 8
/** How far out from a handle the paper goes, each way, to be seen over the color of a shape. */
const HANDLE_EDGE = 1.5
const HANDLE_EDGE_ALPHA = 0.5
/** How far past the ends of a line that goes. */
const HANDLE_EDGE_PAST = 1
/** As much to be seen of a square as of a round handle. */
const CORNER_HALF = 3.5
const HIT_WIDTH = 10
const HOVER_WIDTH = 3
/** How far around a handle the pointer is on it is lit up, and how faintly. */
const HANDLE_HOVER_RADIUS = 10
const HANDLE_HOVER_ALPHA = 0.2
const DASH = [3, 2]
/** How faintly an edge that has been gone over is shown going on, and how far each arm of the cross at a place goes. */
const ACQUIRED_LINE_ALPHA = 0.35
const ACQUIRED_CROSS = 5
/** How heavy a guide is that says something will be referred to, drawn through rather than dashed. */
const LINKED_WIDTH = 1.5
const RANGE_OPACITY = 0.1
const BOX_ALPHA = 0.6

const scene = computed(() => sceneOf(props.document.root.value, props.document.env.value))
const layers = computed(() => paintedIn(props.document.root.value, props.document.env.value))
const hiddenSelected = computed(() =>
	hiddenShapesOf(props.document.root.value, props.document.env.value, taken.value)
)
/** What of the rows selected is not drawn itself, being something a path is made from. */
const innerSelected = computed(() =>
	taken.value.flatMap(row => {
		if (scene.value.some(shape => shape.row === row)) return []
		const found = pathOfRow(props.document.root.value, props.document.env.value, row)
		return found === null ? [] : [{ row, ...found }]
	})
)
/**
 * What is selected that the scene does not draw as itself, for the box around it: what is hidden,
 * and a path selected inside another, as one of those a compound path is made of.
 */
const selectedAside = computed((): Shape[] => [
	...hiddenSelected.value,
	...innerSelected.value.map(({ row, path, transform: by }) => ({
		row,
		draw: 'path',
		value: by.join() === '1,0,0,1,0,0' ? path : transform(path, by as unknown as mat2d),
	})),
])
const solid = computed(() => solidOf(props.document.root.value, props.document.env.value))

const gripOfRow = (row: string) =>
	gripAt(props.document.root.value, props.document.env.value, row)

/** What the path that is isolated is made from, if it is a path rather than a group. */
const insideIsolated = computed(() => {
	const { root, env } = props.document
	if (isolated.value === null) return []
	return innerPathsOf(root.value, env.value, isolated.value).flatMap(row => {
		const found = pathOfRow(root.value, env.value, row)
		return found === null ? [] : [{ row, ...found }]
	})
})

/** The handles of all that is selected, and whose each of them is. */
/** The points and segments of what is selected that have been chosen, by row, for what is done to them next. */
const chosenPoints = shallowRef<readonly string[]>([])
// Others chosen are another box, which starts upright, as one around other rows does.
watch(chosenPoints, (now, before) => {
	if ([...now].sort().join() !== [...before].sort().join()) boxTurn.value = 0
})
const partsChosen = computed((): PartsOfRow[] => {
	const rows = [...new Set(chosenPoints.value.map(rowOfChosen))]
	return rows.map(row => ({
		row,
		parts: chosenPoints.value.filter(key => rowOfChosen(key) === row).map(partOfChosen),
	}))
})

/** What a tool that draws needs of a path's points is what it finds to go on from, so it has them all. */
/** Whether the stops of a gradient are open in the paint panel, which is when its ends are shown here. */
const gradientOpen = useAppConfigStore().ref('glisp.canvas.paint.gradientOpen', false)

/**
 * `held`, without the ends of gradients unless they are asked for: at first they are where
 * the sides of a shape are taken hold of, and would be in the way of that.
 */
function withoutGradientEnds<G extends { readonly grip: Grip; readonly rowOf: readonly string[] }>(held: G | null): G | null {
	if (held === null || gradientOpen.value) return held
	const kept = held.grip.handles.map(handle => !isGradientEnd(handle))
	if (kept.every(Boolean)) return held
	return {
		...held,
		grip: {
			...held.grip,
			handles: held.grip.handles.filter((_, i) => kept[i]),
			guides: held.grip.guides.filter(guide => !GRADIENT_GUIDES.has(guide)),
		},
		rowOf: held.rowOf.filter((_, i) => kept[i]),
	}
}

const grippedAtAll = computed(() => {
	const { root, env } = props.document
	// What is picked out of what is taken, as a shape's origin that is a point offset from another, is taken by its own handles.
	const parts = props.selected.filter(row => !taken.value.includes(row))
	const all = withoutGradientEnds(withGripsOfParts(gripOfRows(root.value, env.value, taken.value), root.value, env.value, parts))
	return props.drawing ? gripWithoutSegments(all) : gripOfPointsOrNot(all, props.byPoints === true)
})
const gripped = computed((): (NonNullable<typeof grippedAtAll.value> & { readonly around?: readonly [Vec, Vec] | null; readonly angle?: number }) | null => {
	// A guide's handles are there to take hold of whatever is selected, among points as well.
	const guided = (held: Parameters<typeof withGuideHandles>[0]) =>
		withGuideHandles(held, props.document.root.value, props.document.env.value, scene.value, taken.value, row => isDirectlyIn(row, isolated.value))
	if (props.byPoints) {
		const parts = withBoxOfParts(grippedAtAll.value, partsChosen.value, boxTurn.value)
		const withGuides = guided(parts)
		return withGuides === null || parts?.around === undefined ? withGuides : { ...withGuides, around: parts.around, angle: parts.angle }
	}
	return guided(withBoxHandles(grippedAtAll.value, [...scene.value, ...selectedAside.value], taken.value, boxTurn.value))
})
const grip = computed(() => gripped.value?.grip ?? null)
/**
 * The handles that are what is selected of the rows they are of, such as a parameter picked in
 * the inspector, as pressing one has that be what is selected: one way as much as the other.
 */
const pickedHandles = computed((): ReadonlySet<number> => {
	const held = gripped.value
	const parts = props.selected.filter(row => !taken.value.includes(row))
	if (held === null || parts.length === 0) return new Set()
	const { root, env } = props.document
	return new Set(
		held.grip.handles.flatMap((handle, i) => {
			const owner = held.rowOf[i]
			if (owner === undefined) return []
			const said = rowsOfHandle(root.value, env.value, owner, handle)
			// All that it changes, and not only some of it, as one that changes more says more than that.
			const isPicked = said.length > 0 && said.every(row => parts.some(part => row === part || row.startsWith(`${part}/`)))
			return isPicked ? [i] : []
		})
	)
})
/** The corners of the box around what is selected, which goes with one that has a way it is turned. */
const selectedBox = computed(() => {
	// With a tool that goes by points, the only box is the one around those.
	if (props.byPoints) return gripped.value?.around ? cornersOfBox(gripped.value.around, gripped.value.angle ?? 0) : null
	const angle = grip.value?.box?.angle ?? 0
	const box = boundsOfRows([...scene.value, ...selectedAside.value], taken.value, angle)
	return box === null ? null : cornersOfBox(box, angle)
})

/** From where a grip's coordinates are to the screen's. */
const gripView = (mat: Mat): mat2d => mat2d.mul(view.value, mat as unknown as mat2d)
const onScreen = computed(() => (grip.value ? gripView(grip.value.transform) : view.value))

const toScreen = (at: Vec, mat: mat2d = onScreen.value): [number, number] => {
	const [x, y] = vec2.transformMat2d(at, mat)
	return [x, y]
}
const fromScreen = (x: number, y: number, mat: mat2d = view.value): Vec => {
	const [wx, wy] = vec2.transformMat2d([x, y], mat2d.inv(mat) ?? mat2d.I)
	return [wx, wy]
}
const pathOnScreen = (path: Path, mat: mat2d = onScreen.value): Path2D =>
	toPath2D(transform(path, mat))

/**
 * The other ways the one thing selected can be written, each coming to the same. Finding them is
 * working each of them out, so it is done as the program or what is selected changes, and not
 * as the view moves.
 */
const rewritesOfSelected = computed(() => {
	const [row] = props.selected
	if (row === undefined || props.selected.length > 1) return null
	const { root, env } = props.document
	const chain = reach(root.value, env.value, paintedRow(root.value, env.value, row))?.chain
	const slot = chain?.at(-1)
	if (!chain || !slot) return null
	const rewrites = rewritesOf(slot.ast, slot.env)
	return rewrites.length === 0 ? null : { row, chain, slot, rewrites }
})

/** They are offered beside it on the canvas, for it to be seen that there are: not while it is being pulled about. */
const rewriteOffer = computed(() => {
	if (props.drawing || draggedHandle.value !== null) return null
	const found = rewritesOfSelected.value
	const around = found && boundsOfRows(scene.value, [found.row])
	if (!found || !around) return null
	const { chain, slot, rewrites } = found
	const [[, top], [right]] = around
	const [x, y] = toScreen([right, top], view.value)
	// On the page, over what floats over the canvas, as an inspector does, for it to be seen there.
	const box = $canvas.value?.getBoundingClientRect()
	return {
		left: `${(box?.left ?? 0) + x + REWRITE_OFFER_GAP}px`,
		top: `${(box?.top ?? 0) + y}px`,
		rewrites: rewrites.map(rewrite => ({
			label: rewrite.label,
			icon: iconOfFunction(rewrite.head) ?? REWRITE_ICONS[rewrite.way],
			perform: () => {
				rewriteOpen.value = false
				const next = withParent(chain, slot.replace(rewrite.ast))
				if (isProgram(next)) props.document.setRoot(next)
			},
		})),
	}
})
const rewriteOpen = ref(false)

const $cards = useTemplateRef<{ whipFrom(row: string, event: PointerEvent): void }>('$cards')

/** What a program goes by and has put on the canvas, each where it is on screen. */
const cards = computed(() =>
	cardsOf(props.document.root.value, props.document.env.value).map(card => {
		const [left, top] = toScreen(card.at, view.value)
		return { card, left, top }
	})
)

/** How far in from a card's corner a line to what goes by it starts. */
const CARD_LINK_INSET = 10

/** From each card that is selected to what goes by it: the middle of a shape, or another card. */
const cardLinks = computed(() => {
	const { root, env } = props.document
	return cards.value
		.filter(({ card }) => props.selected.includes(card.row))
		.flatMap(({ card, left, top }) =>
			rowsReferringTo(root.value, env.value, card.row).flatMap(row => {
				const other = cards.value.find(each => each.card.row === row)
				const box = other ? null : boundsOfRows(scene.value, [row])
				if (!other && !box) return []
				const [x2, y2] = other
					? [other.left + CARD_LINK_INSET, other.top + CARD_LINK_INSET]
					: toScreen([(box![0][0] + box![1][0]) / 2, (box![0][1] + box![1][1]) / 2], view.value)
				return [{ x1: left + CARD_LINK_INSET, y1: top + CARD_LINK_INSET, x2, y2 }]
			})
		)
})

/**
 * The cards that a range dragged out on the canvas, from one corner to the other, touches: as
 * large as each is on screen, which is not what it is in the program.
 */
function cardsInRange(from: readonly [number, number], to: readonly [number, number]): string[] {
	const canvas = $canvas.value?.getBoundingClientRect()
	if (!canvas) return []
	const [left, right] = [Math.min(from[0], to[0]) + canvas.left, Math.max(from[0], to[0]) + canvas.left]
	const [top, bottom] = [Math.min(from[1], to[1]) + canvas.top, Math.max(from[1], to[1]) + canvas.top]
	return [...window.document.querySelectorAll<HTMLElement>('.Cards .card[data-row]')].flatMap(card => {
		const box = card.getBoundingClientRect()
		const touches = box.left <= right && box.right >= left && box.top <= bottom && box.bottom >= top
		return touches ? [card.dataset.row!] : []
	})
}

function selectCard(row: string, adding: boolean): void {
	if (!adding) emit('select', [row])
	else if (!props.selected.includes(row)) emit('select', [...props.selected, row])
}

/** A card is taken to where its corner is on screen, to the nearest of what a drag goes by. */
/**
 * The card being dragged: the program as it was when it was taken, the copy of it that goes instead
 * while Option is held, made once, or null if there can be none, and which of the two is selected.
 */
let cardDrag: { base: Program; copy?: { ast: Program; row: string } | null; shown: string } | null = null

/** `root` with another of the card at `row` beside it, under a name of its own. */
function cardCopied(root: Program, row: string): { ast: Program; row: string } | null {
	const env = props.document.env.value
	const text = copiedRows(root, env, [row])
	const pasted = text === '' ? null : pastedRows(root, env, row, text)
	const [copy, ...more] = pasted?.paths ?? []
	return pasted && copy !== undefined && more.length === 0 && isProgram(pasted.ast) ? { ast: pasted.ast, row: copy } : null
}

function moveCard(row: string, left: number, top: number, copy = false): void {
	const { document } = props
	cardDrag ??= { base: document.root.value, shown: row }
	// From what it was when it was taken, each time, so that a copy is there only while it is asked for.
	const copied = copy ? (cardDrag.copy ??= cardCopied(cardDrag.base, row)) : null
	const [from, moved] = copied ? [copied.ast, copied.row] : [cardDrag.base, row]
	const next = withCardAt(from, document.env.value, moved, fromScreen(left, top), pointerStep())
	if (isProgram(next)) document.setRoot(next)
	if (cardDrag.shown !== moved) {
		cardDrag.shown = moved
		emit('select', [moved])
	}
}

/** The card at `row` is as wide as `width`, on screen: which is how much of what it is it shows. */
function resizeCard(row: string, width: number): void {
	const { document } = props
	const next = withCardWidth(document.root.value, document.env.value, row, width)
	if (isProgram(next)) document.setRoot(next)
}

function releaseCards(): void {
	cardDrag = null
	props.document.release()
}

/** A card is called `name`, and what refers to it goes on referring to it: it stays selected, as what it is now. */
function renameCard(row: string, name: string): void {
	const next = renameBindingAt(props.document.root.value, props.document.env.value, row, name)
	if (!isProgram(next)) {
		problem.value = `it cannot be called ${name}`
		return
	}
	props.document.setRoot(next)
	emit('select', [row.replace(/[^/]*$/, `binding:${name}`)])
}

function setCard(row: string, value: number | string | boolean | readonly number[]): void {
	const next = withCardValue(props.document.root.value, props.document.env.value, row, value)
	if (isProgram(next)) props.document.setRoot(next)
}
watch(() => props.selected, () => (rewriteOpen.value = false))
/** How far to the right of what it is about the offer is. */
const REWRITE_OFFER_GAP = 10

/** Going to a view, a frame at a time, until something else moves it. */
let gliding: number | null = null

function stopGliding(): void {
	if (gliding !== null) cancelAnimationFrame(gliding)
	gliding = null
}

function glideTo(next: mat2d): void {
	stopGliding()
	if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
		view.value = next
		return
	}
	const from = view.value
	const start = performance.now()
	const step = (now: number) => {
		const t = Math.min(1, (now - start) / GLIDE_TIME)
		const eased = t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2
		view.value = t < 1 ? (viewBetween(from, next, eased) as mat2d) : next
		gliding = t < 1 ? requestAnimationFrame(step) : null
	}
	gliding = requestAnimationFrame(step)
}
onBeforeUnmount(stopGliding)

useZUI($canvas, delta => {
	stopGliding()
	view.value = mat2d.mul(delta, view.value)
})

defineExpose({
	/** Where the middle of what is seen of the canvas is, in its own coordinates. */
	middleSeen: (): Vec => fromScreen(size.value[0] / 2, size.value[1] / 2),

	/** How many times as large as it is the canvas is seen. */
	scaleSeen: (): number => Math.hypot(view.value[0], view.value[1]),
	/** The card at `row` is pulled, by the press that `event` is, onto what is to go by it. */
	whipCard: (row: string, event: PointerEvent): void => $cards.value?.whipFrom(row, event),
	diveInto,
	leaveIsolated,
	/** Have a row drawn as if the pointer were over it, as when something is pulled onto it from elsewhere. */
	hover(row: string | null): void {
		hovered.value = row
	},
	/** The row of what is drawn at a place on the screen, if anything is. */
	rowAtPoint(clientX: number, clientY: number): string | null {
		// Not through what floats over it.
		const canvas = $canvas.value
		const under = window.document.elementFromPoint(clientX, clientY)
		// A card is over the canvas, and is the row it is of.
		const card = under?.closest('.Cards .card')?.getAttribute('data-row')
		if (card != null) return card
		if (!canvas || under !== canvas) return null
		const box = canvas.getBoundingClientRect()
		return rowOfShapeAt(clientX - box.left, clientY - box.top)
	},
	/**
	 * What there is to snap to at a place on the screen that what is at `source` can refer to, marked
	 * there as it is while drawing: not on what it is of, which would come back to itself, unless
	 * `itsOwn`, as a number of one point can be another's. Nothing, and no mark, with `null` for where.
	 */
	snapForPick(source: string, at: readonly [number, number] | null, lines = false, itsOwn = false): SnapPoint | null {
		const canvas = $canvas.value
		if (at === null || !canvas || window.document.elementFromPoint(at[0], at[1]) !== canvas) {
			snapMark.value = null
			return null
		}
		const box = canvas.getBoundingClientRect()
		const own = new Set(
			itsOwn ? [] : scene.value.flatMap(({ row }) => (source === row || source.startsWith(`${row}/`) ? [row] : []))
		)
		// A line asked for is one of the lines to snap to, as a whole, rather than a place on it.
		const near = lines
			? lineNear(inView(snapPoints(props.document.root.value, own)), fromScreen(at[0] - box.left, at[1] - box.top), SNAP_REACH / view.value[0])
			: snapAt(snapPoints(props.document.root.value, own).filter(canRefer), at[0] - box.left, at[1] - box.top)
		snapMark.value = near
		// What is picked is referred to, which is the point of picking it.
		linking.value = near
		return near
	},
	/** Whether a place on the screen is the canvas itself, and not what floats over it. */
	isAt(clientX: number, clientY: number): boolean {
		return window.document.elementFromPoint(clientX, clientY) === $canvas.value
	},
	/** Where a place on the screen is in what is drawn. */
	placeAt(clientX: number, clientY: number): Vec {
		const box = $canvas.value?.getBoundingClientRect()
		return roundedPlace(clientX - (box?.left ?? 0), clientY - (box?.top ?? 0))
	},
	/** Go over to this as the view. */
	glideTo,
	/** Zoom by this much, around the middle of what can be seen. */
	zoomBy(factor: number): void {
		stopGliding()
		const middle: vec2 = [size.value[0] / 2, size.value[1] / 2]
		view.value = mat2d.mul(mat2d.fromScaling([factor, factor], middle), view.value)
	},
	/** Zoom by this much, around a place on the screen, or around the middle of what can be seen if that is not over the canvas. */
	zoomAt(factor: number, clientX: number, clientY: number): void {
		stopGliding()
		const box = $canvas.value?.getBoundingClientRect()
		const [x, y] = [clientX - (box?.left ?? 0), clientY - (box?.top ?? 0)]
		const over = box !== undefined && x >= 0 && y >= 0 && x <= box.width && y <= box.height
		const around: vec2 = over ? [x, y] : [size.value[0] / 2, size.value[1] / 2]
		view.value = mat2d.mul(mat2d.fromScaling([factor, factor], around), view.value)
	},
	/** Whether a pinch over this is the canvas's own to hear of, as one over what is drawn is. */
	hearsPinchAt: (target: EventTarget | null): boolean => target === $canvas.value,
	/** The same as it was, with this as how far in it is: at once, or going over to it with `glide`. */
	zoomTo(zoom: number, glide = false): void {
		stopGliding()
		const factor = zoom / view.value[0]
		const middle: vec2 = [size.value[0] / 2, size.value[1] / 2]
		const next = mat2d.mul(mat2d.fromScaling([factor, factor], middle), view.value)
		if (glide) glideTo(next)
		else view.value = next
	},
	size: () => size.value,
	/** The view as it is, to come back to. */
	view: () => view.value,
	/** Be at this view, at once. */
	jumpTo(next: mat2d): void {
		stopGliding()
		view.value = next
	},
	/** How far in the view is, where 1 is actual size. */
	zoom: () => view.value[0],
})

let savingView: ReturnType<typeof setTimeout> | undefined
watch(view, next => {
	clearTimeout(savingView)
	savingView = setTimeout(() => {
		try {
			localStorage.setItem(VIEW_KEY, JSON.stringify(next))
		} catch {
			// With nowhere to keep it, it lasts as long as the page.
		}
	}, VIEW_SAVE_MS)
})

function color(name: string): string {
	return getComputedStyle(window.document.body).getPropertyValue(name).trim()
}

/** What a handle looks like, around where it is, facing the way it pulls. */
const ARROW = new Path2D('M 15 0 H -15 M -9 -5 L -15 0 L -9 5 M 9 -5 L 15 0 L 9 5')
const CROSS = new Path2D('M 12 0 H -12 M 0 12 V -12')
const DIAMOND = new Path2D('M 5 0 L 0 5 L -5 0 L 0 -5 Z')
/** What only says which way: the head of an arrow, at the end of its line. */
const POINTER = new Path2D('M -8 -6 L 0 0 L -8 6')
/** The head at the end of a line, which is taken hold of: its point is where it is, and the line comes into it. */
const CHEVRON = new Path2D('M -7 -7 L 0 0 L -7 7')
/** The head of a `slide` that points the way its angle goes, clear of the dot it is beside. */
const SLIDE_HEAD = new Path2D('M 7 -4 L 11 0 L 7 4')
/** How far out from a corner of a box the line is that turns it, and how far to either side of that it can be taken hold of. */
const TURNER_RADIUS = 13
/** How far around the corner the arc goes, either way from straight out of it. */
const TURNER_SWEEP = Math.PI / 6
const TURNER_REACH = 7
/** What pulls one side of a box: two lines along the side, one either side of it, with the side between. */
const GRIP = new Path2D('M -3 -5 V 5 M 3 -5 V 5')
/** Which way something goes, for a button that has a way to go. */
const BUTTON_ARROW = new Path2D('M -4 0 H 4 M 1 -3 L 4 0 L 1 3')
/** How far either side of an outline the marks of what moves it are, and how far they bend. */
const OFFSET_GAP = 4
const OFFSET_REACH = 6.25
const OFFSET_BEND = 3.5
/** How far along the outline they reach once bent, which is less, for them to come to a point. */
const OFFSET_BENT_REACH = 3.5
const OFFSET_BEND_TIME = 100
/** How long going over to another view takes, in ms. */
const GLIDE_TIME = 320
/** What is being dragged is larger, for there being no pointer to find it by. */
const HELD_SCALE = 1.3

/** Which way `angle` faces on screen, in radians. */
function facing(angle: number): number {
	const radians = (angle * Math.PI) / 180
	const [a, b, c, d] = onScreen.value
	const [x, y] = [Math.cos(radians), Math.sin(radians)]
	return Math.atan2(b * x + d * y, a * x + c * y)
}

/**
 * The handle that swings something round: the radius its arc is drawn with, which is bent enough
 * to say it goes round, however far out it is, how far either way along it goes, and how long its heads are.
 */
const SWING_RADIUS = 40
const SWING_REACH = 14
const SWING_HEAD = 3.5

function drawHandle(
	context: CanvasRenderingContext2D,
	handle: Handle,
	active: boolean,
	accent: string,
	paper: string,
	dragged = false,
	/** Selected, which it stays as, rather than only being reached for. */
	picked = false,
	/** Where its place is on screen from, if it is not of what is selected. */
	mat: mat2d = onScreen.value
): void {
	context.strokeStyle = accent
	context.lineWidth = active ? HOVER_WIDTH : 1
	// Under what is only a stroke, for it to be told from what is the same color as it. The
	// outline of a shape is the one that goes faintly, as it lies right on the shape's own edge.
	const edged = (path?: Path2D, faintly = false): void => {
		const width = context.lineWidth
		const alpha = context.globalAlpha
		// Of what it is seen over: what the program says is behind everything, or else the window.
		context.strokeStyle = solid.value ?? paper
		context.lineWidth = width + HANDLE_EDGE * 2
		context.globalAlpha = faintly ? alpha * HANDLE_EDGE_ALPHA : alpha
		if (path) context.stroke(path)
		else context.stroke()
		context.globalAlpha = alpha
		context.strokeStyle = accent
		context.lineWidth = width
	}
	if (handle.path !== undefined) {
		const path = pathOnScreen(handle.path)
		edged(path, true)
		context.setLineDash(handle.dashed && !active ? DASH : [])
		context.stroke(path)
		context.setLineDash([])
		return
	}
	const [x, y] = toScreen(handle.at!, mat)
	context.save()
	context.translate(x, y)
	if (dragged) context.scale(HELD_SCALE, HELD_SCALE)
	context.fillStyle = active ? accent : paper
	if (handle.outsideCorner) {
		// As a rounded corner would go, around the corner, between the two sides it is between.
		context.rotate(facing(handle.angle ?? 0))
		context.lineCap = 'round'
		context.beginPath()
		context.arc(0, 0, TURNER_RADIUS, -TURNER_SWEEP, TURNER_SWEEP)
		edged()
		context.stroke()
	} else if (handle.grip) {
		context.rotate(facing(handle.angle ?? 0))
		context.lineCap = 'round'
		edged(GRIP)
		context.stroke(GRIP)
	} else if (handle.swings && handle.pivot !== undefined) {
		// An arc around what it turns, with a head each way it can go: across the line it is on, as
		// that is the way it is pulled, and not along it. It is bent more than the circle it is on,
		// which is as good as straight this far out, for it to say that it goes round at all.
		const r = SWING_RADIUS
		const sweep = SWING_REACH / r
		const swing = new Path2D()
		swing.arc(-r, 0, r, -sweep, sweep)
		for (const way of [1, -1]) {
			const [ex, ey] = [-r + r * Math.cos(sweep), way * r * Math.sin(sweep)]
			// Back from the end, along the tangent, and in toward the arc either side of it.
			const [tx, ty] = [Math.sin(sweep), -way * Math.cos(sweep)]
			const [nx, ny] = [-ty, tx]
			for (const side of [1, -1]) {
				swing.moveTo(ex + (tx + side * nx) * SWING_HEAD, ey + (ty + side * ny) * SWING_HEAD)
				swing.lineTo(ex, ey)
			}
		}
		context.rotate(facing(handle.angle ?? 0))
		context.lineJoin = 'round'
		context.lineCap = 'round'
		edged(swing)
		context.stroke(swing)
	} else if (handle.kind === 'dia' || handle.rotates) {
		context.lineWidth = 1
		context.fill(DIAMOND)
		context.stroke(DIAMOND)
	} else if (handle.kind === 'offset') {
		// Along the outline, either side of it: reached for, they point the two ways it can go.
		const bent = handle.along || (active && (dragged || picked)) ? 1 : active ? hoverBend.value : 0
		const out = OFFSET_GAP + bent * OFFSET_BEND
		const reach = OFFSET_REACH + bent * (OFFSET_BENT_REACH - OFFSET_REACH)
		context.rotate(facing(handle.angle ?? 0))
		context.lineWidth = active ? 1.5 : 1
		context.lineJoin = 'miter'
		context.lineCap = 'butt'
		// A cap would go half of the width of the edge past each end, which is more than is wanted.
		const lines = (past: number): Path2D => {
			const length = Math.hypot(OFFSET_GAP - out, reach)
			const [endX, endY] = [
				OFFSET_GAP + ((OFFSET_GAP - out) / length) * past,
				reach + (reach / length) * past,
			]
			const path = new Path2D()
			for (const side of [1, -1]) {
				path.moveTo(side * endX, -endY)
				path.lineTo(side * out, 0)
				path.lineTo(side * endX, endY)
			}
			return path
		}
		edged(lines(HANDLE_EDGE_PAST))
		context.stroke(lines(0))
	} else if (handle.kind === 'button') {
		context.lineWidth = 1
		context.beginPath()
		context.arc(0, 0, HANDLE_RADIUS + 3, 0, Math.PI * 2)
		context.fill()
		context.stroke()
		context.strokeStyle = active ? paper : accent
		context.rotate(facing(handle.angle ?? 0))
		context.lineCap = 'round'
		context.lineJoin = 'round'
		context.stroke(BUTTON_ARROW)
	} else if (handle.kind === 'slide') {
		// A dot where it is, and a head each way it can go from there, along the line it goes along.
		context.rotate(facing(handle.angle ?? 0))
		context.lineWidth = active ? 1.5 : 1
		context.lineJoin = 'miter'
		context.lineCap = 'round'
		const heads = new Path2D()
		if (handle.heads !== 'back') heads.addPath(SLIDE_HEAD)
		if (handle.heads !== 'forward') heads.addPath(SLIDE_HEAD, new DOMMatrix().scale(-1, 1))
		edged(heads)
		context.stroke(heads)
		context.lineWidth = 1
		context.beginPath()
		context.arc(0, 0, HANDLE_RADIUS, 0, Math.PI * 2)
		context.fill()
		context.stroke()
	} else if (handle.kind === 'chevron') {
		context.rotate(facing(handle.angle ?? 0))
		context.lineWidth = active ? 2 : 1.5
		context.lineJoin = 'miter'
		context.lineCap = 'round'
		edged(CHEVRON)
		context.stroke(CHEVRON)
	} else if (handle.kind === 'direction') {
		context.rotate(facing(handle.angle ?? 0))
		context.lineJoin = 'round'
		context.lineCap = 'round'
		edged(POINTER)
		context.stroke(POINTER)
	} else {
		// Which way an arrow pulls is for when it is reached for, along with the cursor. What is at a
		// point that something comes to looks like that point, whatever taking it does.
		const crossed = handle.kind === 'translate' || handle.crosshair === true
		if (crossed || (handle.kind === 'arrow' && active)) {
			context.save()
			context.lineWidth = 1
			if (crossed) {
				// Square with the axes it is the origin of, if they are turned.
				context.save()
				context.rotate(facing(handle.turn ?? 0))
				context.stroke(CROSS)
				context.restore()
			}
			if (handle.kind === 'arrow' && active) {
				context.rotate(facing(handle.angle ?? 0))
				edged(ARROW)
				context.stroke(ARROW)
			}
			context.restore()
		}
		context.lineWidth = 1
		context.beginPath()
		if (handle.vertex !== undefined) {
			// What a path goes through is square, as what only pulls it from a distance is not.
			context.rect(-VERTEX_HALF, -VERTEX_HALF, VERTEX_HALF * 2, VERTEX_HALF * 2)
		} else if (handle.corner && !crossed) {
			// A point at a corner says which way out the corner is, which is square with the box it is of.
			context.rotate(facing(handle.kind === 'point' ? (handle.angle ?? 45) - 45 : 0))
			context.rect(-CORNER_HALF, -CORNER_HALF, CORNER_HALF * 2, CORNER_HALF * 2)
		} else {
			context.arc(0, 0, handle.control ? CONTROL_RADIUS : HANDLE_RADIUS, 0, Math.PI * 2)
		}
		// What is filled is seen well enough by its fill and its edge, without paper around it.
		context.fill()
		context.stroke()
	}
	context.restore()
}

const SNAP_LABEL_FONT = `11px ${getComputedStyle(window.document.documentElement).getPropertyValue('--tq-font-numeric') || 'sans-serif'}`

/** The line through two places, on and on past them, broken to say it is not there. */
function drawExtended(context: CanvasRenderingContext2D, [ax, ay]: Vec, [bx, by]: Vec, linked = false): void {
	const length = Math.hypot(bx - ax, by - ay)
	if (length === 0) return
	const reach = (size.value[0] + size.value[1]) / length
	context.save()
	// What is only gone to is dashed, and what will be referred to is drawn through, and a little heavier.
	context.lineWidth = linked ? LINKED_WIDTH : 1
	context.setLineDash(linked ? [] : DASH)
	context.beginPath()
	context.moveTo(ax - (bx - ax) * reach, ay - (by - ay) * reach)
	context.lineTo(bx + (bx - ax) * reach, by + (by - ay) * reach)
	context.stroke()
	context.restore()
}

/**
 * What has been snapped to, as Illustrator says it: a mark there, the line if it was
 * one, and its name.
 */
/**
 * A field, as a line from each place of a grid to where the field has it go, fading away on the
 * way there, over all that is seen. The grid is of the canvas, so that it stays where it is as the
 * view moves.
 */
function drawField(context: CanvasRenderingContext2D, field: (place: Vec) => Vec, width: number, height: number, accent: string): void {
	const [left, top] = fromScreen(0, 0)
	const [right, bottom] = fromScreen(width, height)
	const across = Math.abs(right - left) / Math.max(width, 1)
	if (!(across > 0) || !Number.isFinite(across)) return
	// On the graph paper in front of the rest, if there is one, at every dot of it or every few where
	// they are too near each other: or else a grid that is twice as fine each time the view is twice as near.
	const paper = [...layers.value].reverse().find(({ draw }) => draw === 'graphPaper')?.value as GraphPaperValue | undefined
	const pitch = paper === undefined ? 0 : graphPaperStep(view.value[0], paper.step, paper.adaptive)
	const step = pitch > 0 ? pitch * Math.max(1, Math.ceil((FIELD_LEAST * across) / pitch)) : 2 ** Math.round(Math.log2(FIELD_STEP * across))
	const [fromX, fromY] = pitch > 0 ? paper!.origin : [0, 0]
	context.save()
	context.globalAlpha = FIELD_ALPHA
	context.fillStyle = accent
	context.strokeStyle = accent
	context.lineWidth = 1.5
	context.lineCap = 'butt'
	context.setLineDash([])
	const lines: [number, number, number, number][] = []
	// Where each is, whether or not it goes anywhere.
	context.beginPath()
	for (let x = fromX + Math.ceil((Math.min(left, right) - fromX) / step) * step; x <= Math.max(left, right); x += step) {
		for (let y = fromY + Math.ceil((Math.min(top, bottom) - fromY) / step) * step; y <= Math.max(top, bottom); y += step) {
			const [ax, ay] = toScreen([x, y], view.value)
			const [bx, by] = toScreen(field([x, y]), view.value)
			context.moveTo(ax + 1, ay)
			context.arc(ax, ay, 1, 0, Math.PI * 2)
			const length = Math.hypot(bx - ax, by - ay)
			if (length > 0.5 && Number.isFinite(length)) lines.push([ax, ay, bx, by])
		}
	}
	context.fill()
	// Each line in parts, each fainter than the one before: in the one color all the way, which
	// fading to a color that is not there would dull on the way.
	for (let part = 0; part < FIELD_PARTS; part++) {
		const [from, to] = [part / FIELD_PARTS, (part + 1) / FIELD_PARTS]
		context.globalAlpha = FIELD_ALPHA * (1 - (part + 0.5) / FIELD_PARTS)
		context.beginPath()
		for (const [ax, ay, bx, by] of lines) {
			context.moveTo(ax + (bx - ax) * from, ay + (by - ay) * from)
			context.lineTo(ax + (bx - ax) * to, ay + (by - ay) * to)
		}
		context.stroke()
	}
	context.restore()
}

function drawSnap(
	context: CanvasRenderingContext2D,
	{ at, label, line, beyond, endless, target, code, crossed }: SnapPoint,
	accent: string,
	/** It will be referred to, and is not only where something goes: said by lines drawn through. */
	linked = false
): void {
	const [x, y] = toScreen(at, view.value)
	context.save()
	context.strokeStyle = accent
	// Where lines would cross if they went on: they are shown going on, to there.
	for (const [from, to] of crossed ?? []) drawExtended(context, toScreen(from, view.value), toScreen(to, view.value), linked)
	if (line && endless) {
		// All of it goes on, so none of it is drawn as the part that is there.
		drawExtended(context, toScreen(line[0], view.value), toScreen(line[1], view.value), linked)
	} else if (line) {
		const [[ax, ay], [bx, by]] = [toScreen(line[0], view.value), toScreen(line[1], view.value)]
		context.lineWidth = 2
		context.beginPath()
		context.moveTo(ax, ay)
		context.lineTo(bx, by)
		context.stroke()
		if (beyond) drawExtended(context, [ax, ay], [bx, by], linked)
	} else {
		context.lineWidth = 2
		context.beginPath()
		context.arc(x, y, HANDLE_RADIUS + 2, 0, Math.PI * 2)
		context.stroke()
	}
	// Bare, and bold if it will be referred to, rather than only being the same.
	if (label === '') {
		context.restore()
		return
	}
	context.font = target === null && code === undefined ? SNAP_LABEL_FONT : `bold ${SNAP_LABEL_FONT}`
	context.textBaseline = 'middle'
	const [left, top] = [x + 11, y - 13]
	context.fillStyle = accent
	context.fillText(label, left, top)
	context.restore()
}

/** Where the pointer is on the canvas, on screen, for what is said beside it. */
const pointerOnCanvas = shallowRef<Vec | null>(null)
/** How far from the pointer, right and down, what a handle is called is said. */
const NAME_FROM_POINTER: Vec = [14, 18]
/** How far from a point chosen, right and up, what it is called is said. */
const NAME_FROM_POINT: Vec = [9, -9]

/**
 * What the handle at `i` is: what it is called, as a corner is, or else the parameter it is the
 * place of, as the inspector says it. Null if it is neither.
 */
function nameOfHandle(i: number): string | null {
	const handle = grip.value?.handles[i]
	const row = gripped.value?.rowOf[i]
	if (handle === undefined || row === undefined) return null
	// What is a parameter is said as that, and what is worked out by what it is called.
	const isParameter = isArgumentPlace(handle.place) || handle.vertex !== undefined
	if (!isParameter && handle.name !== undefined && handle.name !== 'box') return capitalCase(handle.name)
	const { root, env } = props.document
	const [path] = rowsOfHandle(root.value, env.value, row, handle)
	const slot = path === undefined ? undefined : reach(root.value, env.value, path)?.chain.at(-1)
	return slot === undefined ? null : titleOf(slot)
}

/**
 * What the place under the pointer is called, where it is one that is marked by itself, as a point
 * of a program is: there is nothing else there to tell it by.
 */
const nameOfPlaceHovered = computed((): string | null => {
	const row = hovered.value
	if (row === null || !scene.value.some(shape => shape.row === row && isPlaced(shape.draw))) return null
	const { root, env } = props.document
	const slot = reach(root.value, env.value, row)?.chain.at(-1)
	return slot === undefined ? null : titleOf(slot)
})

/** `text` at `at` on screen, on the paper, to be read over anything. */
function drawName(context: CanvasRenderingContext2D, text: string, [x, y]: Vec, accent: string, paper: string): void {
	context.save()
	context.font = SNAP_LABEL_FONT
	context.textBaseline = 'middle'
	context.lineJoin = 'round'
	context.lineWidth = 3
	context.strokeStyle = paper
	context.strokeText(text, x, y)
	context.fillStyle = accent
	context.fillText(text, x, y)
	context.restore()
}

/**
 * What the handle under the pointer is, beside the pointer. With the tool that goes by points, it
 * is said of the one held as well, and of each that is chosen, beside it: with any other, what is
 * held says what it comes to there instead.
 */
function drawHandleNames(context: CanvasRenderingContext2D, accent: string, paper: string): void {
	const handles = grip.value?.handles ?? []
	const near = props.byPoints ? (draggedHandle.value ?? hoveredHandle.value) : draggedHandle.value === null ? hoveredHandle.value : null
	// Only of one chosen alone: of several, what each is would be in the way of seeing them.
	const chosen = handles.flatMap((handle, i) => (handle.at !== undefined && isChosenAt(i) ? [i] : []))
	for (const i of chosen.length === 1 ? chosen : []) {
		const handle = handles[i]!
		if (i === near) continue
		const name = nameOfHandle(i)
		if (name === null) continue
		const [x, y] = toScreen(handle.at!)
		drawName(context, name, [x + NAME_FROM_POINT[0], y + NAME_FROM_POINT[1]], accent, paper)
	}
	const pointer = pointerOnCanvas.value
	const name = near === null ? (draggedHandle.value === null ? nameOfPlaceHovered.value : null) : nameOfHandle(near)
	if (pointer === null || name === null) return
	drawName(context, name, [pointer[0] + NAME_FROM_POINTER[0], pointer[1] + NAME_FROM_POINTER[1]], accent, paper)
}

/** What is being changed, beside the pointer, to read as it goes. */
function drawReadout(
	context: CanvasRenderingContext2D,
	ink: string,
	mute: string,
	border: string,
	paper: string
): void {
	if (readout.value === null) return
	const { at, lines, fallback, place } = readout.value
	// A path's data says nothing to read, so it is where it has got to.
	const said =
		lines.length > 0
			? lines
			: [`${fallback} ${place.map(n => Math.round(n * 1000) / 1000).join(', ')}`.trim()]
	context.save()
	context.font = SNAP_LABEL_FONT
	context.textBaseline = 'middle'
	// What it is called goes quietly, for what it is to stand out.
	const parts = said.map(line => {
		const [, name = '', value = line] = /^(.*?) ?(-?[\d.]+(?:, -?[\d.]+)*)$/.exec(line) ?? []
		const nameWidth = name === '' ? 0 : context.measureText(`${name} `).width
		return { name, value, nameWidth }
	})
	const width =
		Math.max(...parts.map(({ value, nameWidth }) => nameWidth + context.measureText(value).width)) + 12
	const [left, top] = [at[0] + 14, at[1] + 14]
	context.beginPath()
	context.roundRect(left, top, width, said.length * 15 + 5, 4)
	context.fillStyle = paper
	context.strokeStyle = border
	context.lineWidth = 1
	context.fill()
	context.stroke()
	parts.forEach(({ name, value, nameWidth }, i) => {
		const y = top + 10.5 + i * 15
		context.fillStyle = mute
		context.fillText(name, left + 6, y)
		context.fillStyle = ink
		context.fillText(value, left + 6 + nameWidth, y)
	})
	context.restore()
}

/** What a canvas calls a way of going onto what is under: the same as CSS, but for the plain one. */
const compositeOf = (blend: Paint['blend']): GlobalCompositeOperation => (blend === 'normal' ? 'source-over' : blend)

/** Where a shape is drawn by itself, before it goes onto the canvas as one thing. */
let layer: CanvasRenderingContext2D | null = null
function layerOf(width: number, height: number): CanvasRenderingContext2D {
	layer ??= document.createElement('canvas').getContext('2d')!
	if (layer.canvas.width !== width || layer.canvas.height !== height) {
		layer.canvas.width = width
		layer.canvas.height = height
	}
	return layer
}

function draw(): void {
	const canvas = $canvas.value
	const context = canvas?.getContext('2d')
	if (!canvas || !context) return
	const ratio = window.devicePixelRatio
	const [width, height] = size.value
	// Only when it has to, as this makes the whole of it anew.
	const [pixelsWide, pixelsHigh] = [Math.round(width * ratio), Math.round(height * ratio)]
	if (canvas.width !== pixelsWide || canvas.height !== pixelsHigh) {
		canvas.width = pixelsWide
		canvas.height = pixelsHigh
	}
	context.setTransform(ratio, 0, 0, ratio, 0, 0)
	context.clearRect(0, 0, width, height)

	// The theme's text is for the theme's background, not for the color the program fills it with.
	const ink = solid.value === null ? color('--tq-color-text') : inkOn(solid.value)
	const accent = color('--tq-color-accent')
	const expression = color('--tq-color-info')
	const paper = color('--tq-color-background')

	// A color that cannot be read is not drawn, rather than leaving the one that came before.
	const paintWith = (with_: string): void => {
		context.fillStyle = 'transparent'
		context.strokeStyle = 'transparent'
		context.fillStyle = with_
		context.strokeStyle = with_
	}

	const drawAxes = ({ origin, color: axesColor, width: axesWidth }: AxesValue): void => {
		if (axesWidth <= 0) return
		const [zoom, , , , viewX, viewY] = view.value
		const x = viewX + origin[0] * zoom
		const y = viewY + origin[1] * zoom
		paintWith(axesColor)
		context.lineWidth = axesWidth
		context.beginPath()
		context.moveTo(x, 0)
		context.lineTo(x, height)
		context.moveTo(0, y)
		context.lineTo(width, y)
		context.stroke()
	}

	/** Dots as one tile repeated, so that it costs the same however many there are, with one at `x` and `y`. */
	const dotPattern = (
		dotColor: string,
		dot: number,
		gap: number,
		{ pixels, scale }: { readonly pixels: number; readonly scale: number },
		x: number,
		y: number
	): CanvasPattern | null => {
		const tile = window.document.createElement('canvas')
		tile.width = tile.height = pixels
		const drawing = tile.getContext('2d')
		if (drawing === null) return null
		// A color that cannot be read is not drawn, as with `paintWith`.
		drawing.fillStyle = 'transparent'
		drawing.fillStyle = dotColor
		const across = dot / scale
		drawing.fillRect((pixels - across) / 2, (pixels - across) / 2, across, across)
		const pattern = context.createPattern(tile, 'repeat')
		pattern?.setTransform(new DOMMatrix([scale, 0, 0, scale, x - gap / 2, y - gap / 2]))
		return pattern
	}

	const drawGraphPaper = ({ kind, color: paperColor, width: paperWidth, origin, step, adaptive }: GraphPaperValue): void => {
		if (paperWidth <= 0) return
		const [zoom, , , , viewX, viewY] = view.value
		const xs = graphPaperPositions(zoom, viewX + origin[0] * zoom, width, step, adaptive)
		const ys = graphPaperPositions(zoom, viewY + origin[1] * zoom, height, step, adaptive)
		paintWith(paperColor)
		context.lineWidth = paperWidth
		context.beginPath()
		if (kind === 'dots') {
			const [firstX, firstY] = [xs[0], ys[0]]
			if (firstX === undefined || firstY === undefined) return
			const dot = paperWidth * 2
			const gap = graphPaperStep(zoom, step, adaptive) * zoom
			// Touching, they are all one color.
			if (dot >= gap) {
				context.fillRect(0, 0, width, height)
				return
			}
			const tile = dotTile(gap, ratio)
			const pattern = tile && dotPattern(paperColor, dot, gap, tile, firstX, firstY)
			if (pattern) {
				context.fillStyle = pattern
				context.fillRect(0, 0, width, height)
				paintWith(paperColor)
				return
			}
			for (const x of xs) {
				for (const y of ys) context.rect(x - dot / 2, y - dot / 2, dot, dot)
			}
			context.fill()
		} else {
			for (const x of xs) {
				context.moveTo(x, 0)
				context.lineTo(x, height)
			}
			for (const y of ys) {
				context.moveTo(0, y)
				context.lineTo(width, y)
			}
			context.stroke()
		}
	}

	// The edge of the artboard that is being drawn onto, which what is being drawn is cut off by.
	const drawnOnto = drawingOnto.value
	const drawnOntoEdge =
		drawnOnto === null ? undefined : (scene.value.find(({ row, draw }) => row === drawnOnto && draw === 'artboard')?.value as Path | undefined)
	const isBeingDrawn = (row: string): boolean => {
		if (drawnOntoEdge === undefined || !row.startsWith('binding:')) return false
		const [layer] = row.slice('binding:'.length).split('/')
		return !drawnBefore.has(layer!)
	}
	const isHovered = (row: string): boolean => hovered.value !== null && isWithin(row, hovered.value)
	const isMarked = ({ row }: Shape): boolean =>
		taken.value.some(of => isWithin(row, of)) || isHovered(row)
	const drawPoint = (shape: Shape): void => {
		const [px, py] = toScreen(shape.value as Vec, view.value)
		context.beginPath()
		context.arc(px, py, 2.5, 0, Math.PI * 2)
		context.fill()
	}

	// A gradient is across the box of what it fills, wherever that is on screen now.
	const fillOnScreen = (fill: Paint['fill'], path: Path, frame?: Frame): string | CanvasGradient => {
		if (!isGradient(fill)) return fill
		const [from, to] = endsIn(fill, bounds(path), frame).map(at => vec2.transformMat2d(at, view.value)) as [vec2, vec2]
		const gradient =
			fill.kind === 'linear'
				? context.createLinearGradient(from[0], from[1], to[0], to[1])
				: context.createRadialGradient(from[0], from[1], 0, from[0], from[1], vec2.dist(from, to))
		for (const { offset, color } of sampledStops(fill)) {
			try {
				gradient.addColorStop(offset, color)
			} catch {
				// A color that cannot be read is left out, as one that fills is not drawn.
			}
		}
		return gradient
	}

	const paintOnto = (onto: CanvasRenderingContext2D, paint: Paint, path: Path, onScreenPath: Path2D, frame?: Frame): void => {
		if (paint.fill !== 'none') {
			onto.fillStyle = fillOnScreen(paint.fill, path, frame)
			onto.fill(onScreenPath)
		}
		if (paint.stroke !== 'none' && paint.width > 0) {
			onto.strokeStyle = fillOnScreen(paint.stroke, path, frame)
			const zoom = view.value[0]
			onto.lineWidth = paint.width * zoom
			onto.lineCap = paint.cap
			onto.lineJoin = paint.join
			onto.miterLimit = paint.miterLimit
			onto.setLineDash(paint.dash.map(length => length * zoom))
			onto.lineDashOffset = paint.dashOffset * zoom
			onto.stroke(onScreenPath)
			onto.lineCap = 'butt'
			onto.lineJoin = 'miter'
			onto.miterLimit = NO_PAINT.miterLimit
			onto.setLineDash([])
			onto.lineDashOffset = 0
		}
	}

	/** The pixels of the canvas that a path is drawn in, with its line: left, top, and how many each way. */
	const pixelsOf = (path: Path, paint: Paint): [number, number, number, number] => {
		const [a, b] = bounds(path).map(at => toScreen(at as [number, number], view.value))
		// A mitered corner reaches further than half the width, by as much as it is let.
		const reach = (paint.width * view.value[0] * Math.max(1, paint.miterLimit)) / 2 + 2
		const left = Math.max(0, Math.floor((Math.min(a![0], b![0]) - reach) * ratio))
		const top = Math.max(0, Math.floor((Math.min(a![1], b![1]) - reach) * ratio))
		const right = Math.min(pixelsWide, Math.ceil((Math.max(a![0], b![0]) + reach) * ratio))
		const bottom = Math.min(pixelsHigh, Math.ceil((Math.max(a![1], b![1]) + reach) * ratio))
		return [left, top, right - left, bottom - top]
	}

	// From the back, whatever it is: what fills all of the canvas is covered like anything else.
	for (const shape of layers.value) {
		context.globalAlpha = isOutside(shape.row, isolation.value) ? OUTSIDE_ALPHA : 1
		if (shape.draw === 'solid') {
			paintWith(shape.value as string)
			context.fillRect(0, 0, width, height)
		} else if (shape.draw === 'graphPaper') {
			drawGraphPaper(shape.value as GraphPaperValue)
		} else if (shape.draw === 'axes') {
			drawAxes(shape.value as AxesValue)
		} else if (shape.draw === 'path' || shape.draw === 'artboard') {
			const onScreenPath = pathOnScreen(shape.value as Path, view.value)
			const { paint } = shape
			// What is on an artboard goes no further than its edge, and neither does what is being
			// drawn onto one, which is not on it until it is done.
			context.save()
			const clip = shape.clip ?? (isBeingDrawn(shape.row) ? drawnOntoEdge : undefined)
			if (clip !== undefined) context.clip(pathOnScreen(clip, view.value))
			if (paint !== undefined) {
				const filled = paint.fill !== 'none'
				const lined = paint.stroke !== 'none' && paint.width > 0
				const whole = paint.opacity < 1 || paint.blend !== 'normal'
				if (!whole || !(filled && lined)) {
					// One of them alone is all there is of it, and goes onto the canvas as the whole would.
					context.save()
					context.globalAlpha *= paint.opacity
					context.globalCompositeOperation = compositeOf(paint.blend)
					paintOnto(context, paint, shape.value as Path, onScreenPath, shape.frame)
					context.restore()
				} else {
					// Its line is over its fill before any of it is over anything else: neither shows
					// through the other, however little of them there is.
					const [left, top, wide, high] = pixelsOf(shape.value as Path, paint)
					if (wide > 0 && high > 0) {
						const onLayer = layerOf(pixelsWide, pixelsHigh)
						onLayer.setTransform(ratio, 0, 0, ratio, 0, 0)
						onLayer.clearRect(left / ratio, top / ratio, wide / ratio, high / ratio)
						paintOnto(onLayer, paint, shape.value as Path, onScreenPath, shape.frame)
						context.save()
						context.setTransform(1, 0, 0, 1, 0, 0)
						context.globalAlpha *= paint.opacity
						context.globalCompositeOperation = compositeOf(paint.blend)
						context.drawImage(onLayer.canvas, left, top, wide, high, left, top, wide, high)
						context.restore()
					}
				}
			}
			if (paint === undefined && !isMarked(shape)) {
				// With no style it has no look of its own, and is only there to be found and worked on.
				context.save()
				context.globalAlpha *= UNPAINTED_ALPHA
				context.strokeStyle = ink
				context.lineWidth = 1
				context.stroke(onScreenPath)
				context.restore()
			}
			context.restore()
			// An artboard has a faint edge, a pixel wide at any zoom, so that it is seen against
			// the canvas however it is filled. It is outside the clip, so that nothing on it covers it.
			if (shape.draw === 'artboard' && !isMarked(shape)) {
				// The one that is being worked on has it not faint at all: a gray of the theme's own, which
				// stands out from the canvas without being as dark as what is written on it.
				context.save()
				const worked = shape.row === activeBoard.value
				if (!worked) context.globalAlpha *= ARTBOARD_EDGE_ALPHA
				else if (solid.value !== null) context.globalAlpha *= ARTBOARD_WORKED_EDGE_ALPHA
				context.strokeStyle = worked && solid.value === null ? color('--tq-color-text-mute') : ink
				context.lineWidth = 1
				context.stroke(onScreenPath)
				context.restore()
			}
		}
	}
	context.globalAlpha = 1

	// The name of each artboard, above its corner, by which it is taken hold of.
	artboardLabels = []
	context.font = ARTBOARD_LABEL_FONT
	context.textBaseline = 'bottom'
	for (const shape of scene.value) {
		if (shape.draw !== 'artboard') continue
		const [[left, top]] = bounds(shape.value as Path)
		const [x, y] = toScreen([left, top], view.value)
		const name = nameOfRow(shape.row)
		const width = context.measureText(name).width
		context.globalAlpha = isOutside(shape.row, isolation.value) ? OUTSIDE_ALPHA : 1
		// Lit while something is being drawn onto it, so that where it will go is seen before it has,
		// and not faint while it is the one being worked on.
		const lit = isMarked(shape) || shape.row === drawingOnto.value
		context.fillStyle = lit ? accent : ink
		if (!lit && shape.row !== activeBoard.value) context.globalAlpha *= ARTBOARD_LABEL_ALPHA
		context.fillText(name, x, y - ARTBOARD_LABEL_GAP)
		artboardLabels.push({ row: shape.row, x, y: y - ARTBOARD_LABEL_GAP - ARTBOARD_LABEL_HEIGHT, width, height: ARTBOARD_LABEL_HEIGHT })
	}
	context.globalAlpha = 1

	// A field that is pointed at in a list is shown over what is drawn, and under what is selected.
	if (props.field) drawField(context, props.field, width, height, accent)

	// What is selected or about to be shows over everything drawn, whatever order that is in.
	context.strokeStyle = accent
	context.fillStyle = accent
	// A guide always does, as it is not part of what is drawn, and its handles are what there is of it.
	const handled = new Set(gripped.value?.rowOf ?? [])
	// How many places each row is drawn as: one for a point, and as many as there are for a point cloud.
	const placesOf = new Map<string, number>()
	for (const { row, draw } of scene.value) if (draw === 'point') placesOf.set(row, (placesOf.get(row) ?? 0) + 1)
	for (const shape of scene.value) {
		const marked = isMarked(shape)
		// A guide is always there only where it is directly in the sketch that is shown, and where it
		// is further in, only as what it is in is selected.
		const isShownGuide =
			isGuide(shape.draw) && (isDirectlyIn(shape.row, isolated.value) || taken.value.some(of => isWithin(shape.row, of)))
		if (!marked && !isShownGuide) continue
		const alpha = isOutside(shape.row, isolation.value) ? OUTSIDE_ALPHA : 1
		context.globalAlpha = alpha
		const outline = markOfShape(shape)
		if (isGuide(shape.draw) && taken.value.some(of => isWithin(shape.row, of))) {
			context.globalAlpha = alpha * GUIDE_HIGHLIGHT_ALPHA
			if (outline !== null) {
				context.lineWidth = GUIDE_HIGHLIGHT_WIDTH
				context.stroke(pathOnScreen(outline, view.value))
			} else {
				const [px, py] = toScreen(shape.value as Vec, view.value)
				context.beginPath()
				context.arc(px, py, (placesOf.get(shape.row) ?? 1) > 1 ? CLOUD_HIGHLIGHT_RADIUS : POINT_HIGHLIGHT_RADIUS, 0, Math.PI * 2)
				context.fill()
			}
			context.globalAlpha = alpha
		}
		if (outline !== null) {
			context.lineWidth = isHovered(shape.row) ? 2 : marked ? 1.5 : 1
			context.stroke(pathOnScreen(outline, view.value))
		} else if (isPlaced(shape.draw) && !handled.has(shape.row)) {
			drawPoint(shape)
		}
	}
	context.globalAlpha = 1

	// What it is made from is what there is to take hold of, having gone into it.
	for (const { row, path, transform } of insideIsolated.value) {
		context.lineWidth = row === hovered.value ? 2 : 1
		context.stroke(pathOnScreen(path, gripView(transform)))
	}

	context.strokeStyle = accent
	context.lineWidth = 1
	// What it is made from is faint, and not dashed, to be told from what shows how it is held.
	context.globalAlpha = SOURCE_ALPHA
	for (const path of grip.value?.sources ?? []) context.stroke(pathOnScreen(path))
	context.globalAlpha = 1
	context.setLineDash(DASH)
	for (const path of grip.value?.guides ?? []) context.stroke(pathOnScreen(path))
	for (const { path, transform } of innerSelected.value) {
		context.stroke(pathOnScreen(path, gripView(transform)))
	}
	// What is selected but hidden has only this to it, as it is not drawn.
	for (const shape of hiddenSelected.value) {
		const outline = markOfShape(shape)
		if (outline !== null) context.stroke(pathOnScreen(outline, view.value))
		else if (isPlaced(shape.draw)) drawPoint(shape)
	}
	context.setLineDash([])

	// Around all of what is selected, as much as any one of it, which is nothing to take hold of yet.
	if (selectedBox.value !== null) {
		context.save()
		context.globalAlpha = BOX_ALPHA
		context.lineWidth = 1
		context.beginPath()
		for (const at of selectedBox.value) {
			const [x, y] = toScreen(at, view.value)
			context.lineTo(x, y)
		}
		context.closePath()
		context.stroke()
		context.restore()
	}

	if (evenLine.value !== null) {
		context.strokeStyle = accent
		drawExtended(context, evenLine.value[0], evenLine.value[1])
	}

	// What has been gone over, and is more to go by for it: an edge is shown going on, faintly, and a place by a cross.
	if (acquired.value.length > 0) {
		context.save()
		context.strokeStyle = accent
		context.lineWidth = 1
		for (const { at, to } of acquired.value) {
			const [x, y] = toScreen(at, view.value)
			if (to !== undefined) {
				context.globalAlpha = ACQUIRED_LINE_ALPHA
				drawExtended(context, [x, y], toScreen(to, view.value))
				continue
			}
			context.globalAlpha = 1
			context.beginPath()
			context.moveTo(Math.round(x) - ACQUIRED_CROSS, Math.round(y) + 0.5)
			context.lineTo(Math.round(x) + ACQUIRED_CROSS + 1, Math.round(y) + 0.5)
			context.moveTo(Math.round(x) + 0.5, Math.round(y) - ACQUIRED_CROSS)
			context.lineTo(Math.round(x) + 0.5, Math.round(y) + ACQUIRED_CROSS + 1)
			context.stroke()
		}
		context.restore()
	}

	if (snapMark.value !== null) {
		const linked = snapMark.value === linking.value
		drawSnap(context, snapMark.value, linked ? expression : accent, linked)
	}

	if (props.addingAt != null) {
		// All the way across, on the pixel, as it goes by the place and not by what is there.
		const [x, y] = toScreen(props.addingAt, view.value).map(at => Math.round(at) + 0.5) as [number, number]
		context.save()
		context.strokeStyle = accent
		context.lineWidth = 1
		context.setLineDash(DASH)
		context.beginPath()
		context.moveTo(x, 0)
		context.lineTo(x, height)
		context.moveTo(0, y)
		context.lineTo(width, y)
		context.stroke()
		context.restore()
	}

	if (penLine.value !== null) {
		const [[ax, ay], [bx, by], guides = [], into] = penLine.value
		context.strokeStyle = accent
		for (const [from, to] of guides) drawExtended(context, toScreen(from, view.value), toScreen(to, view.value))
		context.lineWidth = 1
		context.beginPath()
		context.moveTo(ax, ay)
		if (penPulled.value === null && into === undefined) {
			context.lineTo(bx, by)
		} else {
			// As it would come out, going on from how it has been pulled, and into where it goes
			// as that is pulled, if it is.
			const [cx, cy] = penPulled.value === null ? [ax, ay] : toScreen(penPulled.value.out, view.value)
			const [dx, dy] = into ?? [bx, by]
			context.bezierCurveTo(cx, cy, dx, dy, bx, by)
		}
		context.stroke()
	}

	// How the last anchor a pen has put down is pulled, from it to each end: under the anchor, as
	// any line to a handle is under what it is a handle of.
	if (penPulled.value !== null) {
		const { at, out, into = [at[0] * 2 - out[0], at[1] * 2 - out[1]] } = penPulled.value
		const [ox, oy] = toScreen(out, view.value)
		const [ix, iy] = toScreen(into, view.value)
		const [ax, ay] = toScreen(at, view.value)
		context.lineWidth = 1
		context.strokeStyle = accent
		context.beginPath()
		context.moveTo(ix, iy)
		context.lineTo(ax, ay)
		context.lineTo(ox, oy)
		context.stroke()
	}

	// Over the lines that go through them, which would otherwise cross what is filled in them.
	for (const [i, handle] of grip.value?.handles.entries() ?? []) {
		const dragged = draggedHandle.value
		// Among points, what the pointer is on is lit up around it, as what is chosen is filled, to
		// be told apart from that.
		if (props.byPoints && dragged === null && i === hoveredHandle.value && handle.at !== undefined) {
			const [hx, hy] = toScreen(handle.at)
			context.save()
			context.globalAlpha = HANDLE_HOVER_ALPHA
			context.fillStyle = accent
			context.beginPath()
			context.arc(hx, hy, HANDLE_HOVER_RADIUS, 0, Math.PI * 2)
			context.fill()
			context.restore()
		}
		drawHandle(
			context,
			handle,
			(dragged === null ? i === hoveredHandle.value : i === dragged) || isChosenAt(i) || pickedHandles.value.has(i),
			i === dragged && linking.value !== null ? expression : accent,
			paper,
			i === dragged,
			pickedHandles.value.has(i)
		)
	}

	// The points of what is not selected yet, of which the one the pointer is on is what a click chooses.
	const peek = props.byPoints && !props.drawing && draggedHandle.value === null ? peeked.value : null
	for (const [i, { handle }] of peek?.handles.entries() ?? []) {
		const [hx, hy] = toScreen(handle.at!, peek!.mat)
		if (i === peek!.index) {
			context.save()
			context.globalAlpha = HANDLE_HOVER_ALPHA
			context.fillStyle = accent
			context.beginPath()
			context.arc(hx, hy, HANDLE_HOVER_RADIUS, 0, Math.PI * 2)
			context.fill()
			context.restore()
		}
		drawHandle(context, handle, i === peek!.index, accent, paper, false, false, peek!.mat)
	}

	drawReadout(context, ink, color('--tq-color-text-mute'), color('--tq-color-border'), paper)
	if (!props.drawing) drawHandleNames(context, accent, paper)

	const reachOfBrush = brushFor(props.drawing)?.reach?.(brushContext())
	if (brushPointer.value !== null && reachOfBrush !== undefined) {
		const [x, y] = toScreen(brushPointer.value, view.value)
		context.lineWidth = 1
		context.strokeStyle = accent
		context.beginPath()
		context.arc(x, y, reachOfBrush * view.value[0], 0, Math.PI * 2)
		context.stroke()
	}

	if (brushGuides.value !== null) {
		const { points = [], lines = [], arrows = [], circles = [] } = brushGuides.value
		context.lineWidth = 1
		context.strokeStyle = accent
		context.fillStyle = accent
		context.setLineDash(DASH)
		for (const { center, radius } of circles) {
			const [cx, cy] = toScreen(center, view.value)
			context.beginPath()
			context.arc(cx, cy, radius * view.value[0], 0, Math.PI * 2)
			context.stroke()
		}
		for (const [from, to] of lines) {
			const [ax, ay] = toScreen(from, view.value)
			const [bx, by] = toScreen(to, view.value)
			context.beginPath()
			context.moveTo(ax, ay)
			context.lineTo(bx, by)
			context.stroke()
		}
		context.setLineDash([])
		// As what is selected has them, being what they will be once it is done.
		for (const at of points) {
			drawHandle(context, { kind: 'point', at, to: () => [] }, false, accent, paper)
		}
		for (const { at, angle } of arrows) {
			drawHandle(context, { kind: 'direction', at, angle, to: () => [] }, false, accent, paper)
		}
	}

	// The ends of how the last anchor is pulled, over the lines to them.
	if (penPulled.value !== null) {
		const { at, out, into = [at[0] * 2 - out[0], at[1] * 2 - out[1]] } = penPulled.value
		context.lineWidth = 1
		context.strokeStyle = accent
		context.fillStyle = paper
		for (const [x, y] of [toScreen(into, view.value), toScreen(out, view.value)]) {
			context.beginPath()
			context.arc(x, y, PEN_CONTROL_RADIUS, 0, Math.PI * 2)
			context.fill()
			context.stroke()
		}
	}

	if (range.value !== null) {
		const { from, to } = range.value
		context.lineWidth = 1
		context.strokeStyle = accent
		context.fillStyle = accent
		context.beginPath()
		context.rect(from[0], from[1], to[0] - from[0], to[1] - from[1])
		context.globalAlpha = RANGE_OPACITY
		context.fill()
		context.globalAlpha = 1
		context.stroke()
	}
}

let drawing: number | null = null

/** How far what is being reached for has come to show what it does, from 0 to 1. */
const hoverBend = ref(0)
let bending: number | null = null
watch(hoveredHandle, index => {
	if (bending !== null) cancelAnimationFrame(bending)
	bending = null
	hoverBend.value = 0
	if (index === null) return
	const start = performance.now()
	const step = (now: number) => {
		hoverBend.value = Math.min(1, (now - start) / OFFSET_BEND_TIME)
		bending = hoverBend.value < 1 ? requestAnimationFrame(step) : null
	}
	bending = requestAnimationFrame(step)
})

/** Where the pointer is, only while what a handle is is said beside it, for that to go with it. */
const pointerByName = computed(() =>
	hoveredHandle.value !== null || draggedHandle.value !== null || nameOfPlaceHovered.value !== null ? pointerOnCanvas.value : null
)

watchEffect(() => {
	void [
		hoverBend.value,
		pointerByName.value,
		linking.value,
		draggedHandle.value,
		evenLine.value,
		penPulled.value,
		pencilStroke.value,
		brushGuides.value,
		brushPointer.value,
		props.attributes,
		scene.value,
		solid.value,
		layers.value,
		grip.value,
		view.value,
		size.value,
		taken.value,
		hovered.value,
		isolation.value,
		insideIsolated.value,
		hoveredHandle.value,
		peeked.value,
		pickedHandles.value,
		range.value,
		penLine.value,
		snapMark.value,
		readout.value,
		props.addingAt,
		props.field,
		drawingOnto.value,
		activeBoard.value,
	]
	// Once a frame, however many things changed in it.
	if (drawing === null) {
		drawing = requestAnimationFrame(() => {
			drawing = null
			draw()
		})
	}
})

useResizeObserver($canvas, ([entry]) => {
	if (entry) size.value = [entry.contentRect.width, entry.contentRect.height]
})


const isOnPath = (path: Path, transform: Mat, x: number, y: number, within = false): boolean => {
	const context = $canvas.value?.getContext('2d')
	if (!context) return false
	context.save()
	context.setTransform(1, 0, 0, 1, 0, 0)
	context.lineWidth = HIT_WIDTH
	const onCanvas = pathOnScreen(path, gripView(transform))
	const hit =
		context.isPointInStroke(onCanvas, x, y) || (within && context.isPointInPath(onCanvas, x, y))
	context.restore()
	return hit
}

/** The row to take hold of at a place on screen: what is selected inside of a path, or the path. */
function rowHeldAt(x: number, y: number): string | null {
	const onLine = [...innerSelected.value, ...insideIsolated.value].find(({ path, transform }) =>
		isOnPath(path, transform, x, y)
	)
	// Having gone into a path, what it is made from is all there is, right across.
	const inside = insideIsolated.value.find(({ path, transform }) => isOnPath(path, transform, x, y, true))
	return onLine?.row ?? inside?.row ?? rowOfShapeAt(x, y)
}

/** The row that what is drawn at a place on screen goes with, which may be a group it is in. */
function rowOfShapeAt(x: number, y: number): string | null {
	// Text is found anywhere on its lines, where nothing drawn is: between its letters, and inside them.
	const row = shapeAt(x, y)?.row ?? (isolated.value === null ? textRowAt(x, y) : null)
	const { root, env } = props.document
	return row == null ? null : rowTakenAt(root.value, env.value, row, taken.value, isolated.value)
}

/** What was selected before the clicks that a double click is, the first of which selects. */
let beforeClicks: readonly string[] = []
let lastPress = -Infinity
const CLICKS_WITHIN_MS = 500

/**
 * Text being typed into where it is: the row it is, or none yet for text that is begun at `at`
 * and is in the program once it says something. `caret` and `anchor` are places in its string,
 * with what is between them selected. Begun on a path, it is `into` that row that it goes, which
 * is then a box of text with the path as its outline.
 */
const textTyping = shallowRef<{ row: string | null; at: Vec; caret: number; anchor: number; into?: string } | null>(null)
/** What takes the keys, and what an input method writes into: it is not seen, as the text is on the canvas. */
const $typing = useTemplateRef<HTMLTextAreaElement>('$typing')

/** The text being typed into as the program has it, and how to get from it to the screen. */
const textTyped = computed(() => {
	const row = textTyping.value?.row
	if (row == null) return null
	const found = gripAt(props.document.root.value, props.document.env.value, row)
	return found?.text ? { ...found.text, mat: gripView(found.transform) } : null
})

/** Where the caret is on screen, and what is selected, going by the line as it is set. */
const typingMarks = computed(() => {
	const now = textTyping.value
	if (now === null) return null
	const text = textTyped.value
	const mat = text?.mat ?? view.value
	const [ox, oy] = text?.origin ?? now.at
	const size = text?.size ?? TEXT_SIZE
	const line = text?.glyphs ?? null
	const [ascent, descent] = line ? [line.ascent, line.descent] : [size * 0.88, size * 0.12]
	const place = (index: number): Vec => (line ? caretAt(line, index) : [0, 0])
	/** From `from` to `to` along the line whose baseline is `down` from the first, as a box on screen. */
	const boxOf = (from: number, to: number, down: number) => {
		const [left, top] = toScreen([ox + from, oy + down - ascent], mat)
		const [right, bottom] = toScreen([ox + to, oy + down + descent], mat)
		return { left: `${left}px`, top: `${top}px`, width: `${right - left}px`, height: `${bottom - top}px` }
	}
	const [x, down] = place(now.caret)
	const caret = boxOf(x, x, down)
	// What is selected is a box on each line it is on: to the end of each but the last.
	const [first, last] = [Math.min(now.caret, now.anchor), Math.max(now.caret, now.anchor)]
	const selection =
		line === null || first === last
			? []
			: line.lines
					.filter(({ from, to }) => first <= to && last >= from)
					// A line starts where it is set from the side it is, which is not always where the text is.
					.map(({ from, to, x: start, y, width }) =>
						boxOf(first > from ? place(first)[0] : start, last <= to ? place(last)[0] : start + width + size * 0.25, y)
					)
	// What is added before the character the caret is before, to be pulled from under the caret: or
	// before each of those selected but the first, all of which are pulled as one.
	const gaps = gapsTyped()
	const amounts = new Set(gaps.map(gap => text?.kerning.get(gap) ?? 0))
	const [kx, ky] = toScreen([ox + x, oy + down + descent], mat)
	return {
		caret: { left: caret.left, top: caret.top, height: caret.height },
		selection,
		fontSize: `${Math.max(1, Number.parseFloat(caret.height))}px`,
		kern:
			gaps.length === 0
				? null
				: {
						gaps,
						// What they all are, or null where they are not all the same.
						amount: amounts.size === 1 ? [...amounts][0]! : null,
						kerned: [...amounts].some(amount => amount !== 0),
						style: { left: `${kx}px`, top: `${ky}px` },
					},
	}
})

/** Whether something can be added before the character at `index`: there is one there, and one before it on its line. */
function kernableAt(index: number): boolean {
	const lines = textTyped.value?.glyphs?.lines ?? []
	return lines.some(line => index > line.from && index < line.to)
}

/** How much a press of a key kerns by, in thousandths of an em, as Illustrator does until it is told otherwise. */
const KERN_STEP = 20
const KERN_LARGE = 5

/**
 * Where kerning goes for what the keys and the handle do: before the character the caret is
 * before, or, with characters selected, after each of them but the last, which is tracking them.
 */
function gapsTyped(): number[] {
	const now = textTyping.value
	if (!now) return []
	const [first, last] = [Math.min(now.caret, now.anchor), Math.max(now.caret, now.anchor)]
	const gaps = first === last ? [first] : Array.from({ length: last - first }, (_, i) => first + 1 + i)
	return gaps.filter(kernableAt)
}

/** The kerning is as `amounts` says, before each character it says it of, and as it was elsewhere. */
function kernTo(amounts: ReadonlyMap<number, number>): void {
	const now = textTyping.value
	const text = textTyped.value
	if (!now || now.row === null || !text) return
	const kerning = new Map([...text.kerning, ...amounts])
	commit(withTextTyped(props.document.root.value, props.document.env.value, now.row, text.value, kerning))
}

/** Kerns where the caret is, or all through what is selected: by `by` more, or back to nothing for null. */
function kernBy(by: number | null): void {
	const kerning = textTyped.value?.kerning
	if (!kerning) return
	kernTo(new Map(gapsTyped().map(gap => [gap, by === null ? 0 : (kerning.get(gap) ?? 0) + by])))
}

/**
 * The kerning a pull or a key has just changed, to read as it goes and to type in once it is let
 * go of, where dimensions are shown: which characters it is before, and the program as it was
 * left, to go back to.
 */
const kernHeld = shallowRef<{ gaps: readonly number[]; editing: boolean; base: AST } | null>(null)

/** The one number that is, by the handle it is of. Of several that differ, it is that of the first. */
const kernDimensions = computed((): PlacedDimension[] => {
	const now = kernHeld.value
	const text = textTyped.value
	const marks = typingMarks.value
	if (now === null || !text || !marks?.kern || !props.dimensions) return []
	const value = text.kerning.get(now.gaps[0]!) ?? 0
	const at: Vec = [Number.parseFloat(marks.kern.style.left), Number.parseFloat(marks.kern.style.top) + 8]
	return [{ dimensions: [{ route: [], index: 0, label: 'Kerning', value, options: {}, length: 1 }], at, side: 'below' }]
})

/** Has the kerning just changed shown to type in, or only to read while it is still being pulled. */
function holdKerning(editing: boolean): void {
	if (!props.dimensions) return
	const gaps = kernHeld.value?.gaps ?? gapsTyped()
	if (gaps.length === 0) return
	kernHeld.value = { gaps, editing, base: props.document.root.value }
}

/** What is typed is what each of them is. */
function typeKerning(_: Dimension, value: number): void {
	const now = kernHeld.value
	if (now === null) return
	kernTo(new Map(now.gaps.map(gap => [gap, value])))
}

/** That is the kerning: as typed, or as it was before that. The keys are the text's again. */
function doneKerning(keep: boolean): void {
	const base = kernHeld.value?.base
	kernHeld.value = null
	if (!keep && isProgram(base) && base !== props.document.root.value) props.document.setRoot(base)
	if (textTyping.value !== null) $typing.value?.focus({ preventScroll: true })
}

/** The handle under the caret being pulled: where it was taken, and what the kerning was then, of each it pulls. */
let kernPull: { amounts: ReadonlyMap<number, number>; from: number; perPixel: number } | null = null
const kerningPulled = ref<number | null>(null)

function onKernDown(event: PointerEvent): void {
	const text = textTyped.value
	const gaps = gapsTyped()
	if (!text || gaps.length === 0) return
	event.preventDefault()
	;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
	// A thousandth of an em, in pixels across the screen as the text is seen.
	const em = text.size * Math.hypot(text.mat[0], text.mat[1])
	kernPull = {
		amounts: new Map(gaps.map(gap => [gap, text.kerning.get(gap) ?? 0])),
		from: event.clientX,
		perPixel: em > 0 ? 1000 / em : 0,
	}
	kerningPulled.value = 0
	kernHeld.value = null
	holdKerning(false)
}

function onKernMove(event: PointerEvent): void {
	if (kernPull === null) return
	// By the thousandth, or by ten of them with SHIFT, for it to be pulled to round numbers. Each
	// of them goes by as much, from what it was, so that what differs between them stays.
	const step = event.shiftKey ? 10 : 1
	const by = Math.round(((event.clientX - kernPull.from) * kernPull.perPixel) / step) * step
	kerningPulled.value = by
	kernTo(new Map([...kernPull.amounts].map(([gap, amount]) => [gap, amount + by])))
}

function onKernUp(): void {
	const pulled = kernPull !== null
	kernPull = null
	kerningPulled.value = null
	$typing.value?.focus({ preventScroll: true })
	// Let go of, its number is there to type in, where dimensions are shown.
	if (pulled) {
		kernHeld.value = null
		holdKerning(true)
	}
}

/** Has the keys go to the text, saying `value`, with its caret where the canvas has it. */
function takeKeys(value: string): void {
	void nextTick(() => {
		const field = $typing.value
		const now = textTyping.value
		if (!field || !now) return
		field.value = value
		field.focus({ preventScroll: true })
		field.setSelectionRange(Math.min(now.caret, now.anchor), Math.max(now.caret, now.anchor))
	})
}

/**
 * The text there is to be found by its lines, what is on top first. Each row is asked how it is
 * taken hold of, which is too much to ask of all of them every time the pointer moves: so once
 * for a program, when it is first pointed at.
 */
const textsInScene = computed(() => {
	const { root, env } = props.document
	return [...new Set([...scene.value].reverse().map(shape => shape.row))].flatMap(row => {
		const found = gripAt(root.value, env.value, row)
		const glyphs = found?.text?.glyphs
		return found && glyphs ? [{ row, origin: found.text!.origin, glyphs, transform: found.transform }] : []
	})
})

/**
 * The row of the text that has a line under a place on screen. A line is all of how far it goes
 * and how tall the font is, not only where its letters are drawn, as text is pressed between
 * its letters as often as on them.
 */
function textRowAt(x: number, y: number): string | null {
	for (const { row, origin, glyphs, transform } of textsInScene.value) {
		const [across, down] = fromScreen(x, y, gripView(transform))
		const [dx, dy] = [across - origin[0], down - origin[1]]
		const { ascent, descent } = glyphs
		const onLine = glyphs.lines.some(
			line => dx >= line.x && dx <= line.x + line.width && dy >= line.y - ascent && dy <= line.y + descent
		)
		if (onLine) return row
	}
	return null
}

/** Begins typing into the text at `row`, with the caret where it was pressed. False if it is not text. */
function beginTyping(row: string, x: number, y: number, all = false): boolean {
	const found = gripAt(props.document.root.value, props.document.env.value, row)
	if (!found?.text) return false
	const { value, origin, glyphs } = found.text
	const [across, down] = fromScreen(x, y, gripView(found.transform))
	const caret = glyphs ? indexAt(glyphs, across - origin[0], down - origin[1]) : value.length
	doneTypingText()
	// All of it is one thing to undo, however much is typed.
	props.document.hold()
	textTyping.value = { row, at: origin, caret, anchor: all ? 0 : caret }
	if (all) textTyping.value = { ...textTyping.value, caret: value.length }
	if (!props.selected.includes(row)) emit('select', [row])
	takeKeys(value)
	return true
}

/** Begins text where there is none yet, at a place on screen. */
function beginText(x: number, y: number): void {
	doneTypingText()
	props.document.hold()
	textTyping.value = { row: null, at: snapAt(snapPoints(), x, y)?.at ?? fromScreen(x, y), caret: 0, anchor: 0 }
	emit('select', [])
	takeKeys('')
}

/**
 * The row of a path that text would be set inside of, from a place on screen: one that closes,
 * pointed at on its line, as its inside is where text of its own can still be begun.
 */
function textBoxRowAt(x: number, y: number): string | null {
	// What is found there as anything is, and only where that was by its line.
	const hit = hitAt(x, y)
	if (hit === null || hit.on !== 'line') return null
	const { root, env } = props.document
	const row = rowTakenAt(root.value, env.value, hit.shape.row, taken.value, isolated.value)
	return holdsText(root.value, env.value, row) ? row : null
}

/** Begins text inside the path at `row`, which is its outline once it says something. */
function beginTextIn(row: string): void {
	const { root, env } = props.document
	const found = pathOfRow(root.value, env.value, row)
	if (found === null) return
	doneTypingText()
	props.document.hold()
	// The caret is where the first line would begin, until there is one: at the top of what is around the path.
	const [[left, top]] = bounds(found.path)
	const [sx, sy] = toScreen([left, top + TEXT_SIZE * 0.88], gripView(found.transform))
	textTyping.value = { row: null, at: fromScreen(sx, sy), caret: 0, anchor: 0, into: row }
	emit('select', [row])
	takeKeys('')
}

/**
 * Copied characters take how they are set along, as rich text: the clipboard has them as they
 * are, for anything to paste, and as HTML that says their font, their size and what is between
 * them, for whatever takes rich text, and for text here to be kerned as they were.
 */
function onTypingCopy(event: ClipboardEvent): void {
	const field = $typing.value
	const text = textTyped.value
	if (!field || !event.clipboardData) return
	const [first, last] = [field.selectionStart, field.selectionEnd]
	if (first === last) return
	const copied = field.value.slice(first, last)
	event.preventDefault()
	event.clipboardData.setData('text/plain', copied)
	if (text) event.clipboardData.setData('text/html', htmlOfText(copied, kerningCopied(text.kerning, first, last), text))
	if (event.type === 'cut') {
		field.setRangeText('', first, last, 'start')
		onTyped()
	}
}

/** The kerning of what is being pasted, and where it goes, until what was typed comes to the program. */
let kerningComing: { at: number; length: number; kerning: KerningCopied } | null = null

function onTypingPaste(event: ClipboardEvent): void {
	kerningComing = null
	const field = $typing.value
	const html = event.clipboardData?.getData('text/html')
	if (!field || !html) return
	const rich = textOfHtml(html)
	// Only where it says the characters that are pasted, which are those of the plain text beside it.
	const plain = event.clipboardData!.getData('text/plain').replace(/\r\n?/g, '\n')
	if (rich === null || rich.text !== plain || rich.kerning.length === 0) return
	kerningComing = { at: field.selectionStart, length: plain.length, kerning: rich.kerning }
}

/** What was typed goes into the program, which is where the text on the canvas comes from. */
function onTyped(): void {
	const field = $typing.value
	const now = textTyping.value
	const coming = kerningComing
	kerningComing = null
	if (!field || !now) return
	const value = field.value
	const { root } = props.document
	/** Text that was begun by what was pasted is kerned as that was. */
	const kernBegun = (row: string): void => {
		if (coming === null || coming.kerning.length === 0) return
		commit(withTextTyped(root.value, props.document.env.value, row, value, kerningPasted(new Map(), coming.at, coming.kerning)))
	}
	if (now.row === null) {
		if (value !== '' && isProgram(root.value)) {
			// Text is the color a line would be drawn in, which is what it is read against, or else what a shape is filled with.
			const paint = props.attributes?.paint
			const fill = paint && paint.stroke !== 'none' ? flatFill(paint.stroke) : paint && paint.fill !== 'none' ? flatFill(paint.fill) : '#000000'
			const style = props.attributes?.textStyle
			if (now.into !== undefined) {
				// The path it was begun on is its outline from here on, and is called what it was.
				const inside = typedInto(root.value, props.document.env.value, now.into, value, fill, style)
				if (inside !== null && isProgram(inside)) {
					props.document.setRoot(inside)
					textTyping.value = { ...now, row: now.into }
					kernBegun(now.into)
				}
				onCaretMoved()
				return
			}
			const added = typedAs(root.value, now.at, value, fill, style)
			props.document.setRoot(added.ast)
			textTyping.value = { ...now, row: `binding:${added.name}` }
			textBegun = `binding:${added.name}`
			emit('select', [`binding:${added.name}`])
			kernBegun(`binding:${added.name}`)
		}
	} else if (textTyped.value) {
		const { value: before, kerning } = textTyped.value
		const { at, removed, inserted } = typedBetween(before, value)
		// What was pasted goes where the caret was, with what was copied along with it.
		const pasted = coming !== null && coming.kerning.length > 0 && inserted >= coming.length ? coming : null
		const moved = kerning.size === 0 && pasted === null ? undefined : kerningAfterTyping(kerning, pasted?.at ?? at, removed, inserted)
		const kept = moved !== undefined && pasted !== null ? kerningPasted(moved, pasted.at, pasted.kerning) : moved
		commit(withTextTyped(root.value, props.document.env.value, now.row, value, kept))
	}
	onCaretMoved()
}

/** The caret and what is selected are the field's, which the keys and an input method move. */
function onCaretMoved(): void {
	const field = $typing.value
	const now = textTyping.value
	if (!field || !now) return
	const backward = field.selectionDirection === 'backward'
	const [caret, anchor] = backward ? [field.selectionStart, field.selectionEnd] : [field.selectionEnd, field.selectionStart]
	if (caret !== now.caret || anchor !== now.anchor) {
		textTyping.value = { ...now, caret, anchor }
		// Its number was that of where the caret was.
		kernHeld.value = null
	}
}

function onTypingKey(event: KeyboardEvent): void {
	// The keys are the text's, and not the tools' or the canvas's.
	event.stopPropagation()
	if (kernedByKey(event)) return
	// Enter begins a new line, as it does in the field, and with CMD or CTRL it is the end of typing.
	const done = event.key === 'Escape' || (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && !event.isComposing)
	if (done) {
		event.preventDefault()
		doneTypingText()
	}
}

/**
 * As in Illustrator: OPT with left or right kerns where the caret is, or tracks what is selected,
 * five times as much with CMD too, and CMD with OPT and Q is back to none. True if it was one of those.
 */
function kernedByKey(event: KeyboardEvent): boolean {
	const kerns = event.altKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')
	const unkerns = event.altKey && (event.metaKey || event.ctrlKey) && event.code === 'KeyQ'
	if (!kerns && !unkerns) return false
	event.preventDefault()
	event.stopPropagation()
	const step = KERN_STEP * (event.metaKey || event.ctrlKey ? KERN_LARGE : 1)
	// The same characters as before, while their number is there to be typed, wherever the keys are.
	const gaps = kernHeld.value?.gaps ?? gapsTyped()
	const kerning = textTyped.value?.kerning
	if (kerning) kernTo(new Map(gaps.map(gap => [gap, unkerns ? 0 : (kerning.get(gap) ?? 0) + (event.key === 'ArrowLeft' ? -step : step)])))
	holdKerning(true)
	// A field that has the keys goes on saying what was in it, so it is told what the number is now.
	void nextTick(() => {
		const field = window.document.querySelector<HTMLInputElement>('.kerning-dimensions input')
		const shown = kernDimensions.value[0]?.dimensions[0]?.value
		if (field && shown !== undefined && window.document.activeElement === field) {
			field.value = String(shown)
			field.select()
		}
	})
	return true
}

// The keys that kern go on kerning from the field its number is typed in, which has the keys once it is shown.
useEventListener(
	window,
	'keydown',
	(event: KeyboardEvent) => {
		if (textTyping.value !== null && kernHeld.value !== null && event.target !== $typing.value) kernedByKey(event)
	},
	{ capture: true }
)

/** The row of text that was begun in this typing, which is still called what any text is until it is done. */
let textBegun: string | null = null

/** What was just typed is called by what it says, in place of `text1`: only once, as it is begun. */
function nameTextBegun(): void {
	const row = textBegun
	textBegun = null
	const { root, env } = props.document
	if (row === null || textTyping.value?.row !== row || !isProgram(root.value)) return
	const said = gripAt(root.value, env.value, row)?.text?.value
	const name = said === undefined ? null : nameFromText(root.value as Program, said)
	if (name === null) return
	const next = renameBindingAt(root.value, env.value, row, name)
	if (next === null || !isProgram(next)) return
	props.document.setRoot(next)
	emit('select', [`binding:${name}`])
}

/** That is the text. What has gone back to saying nothing stays, as an empty line to come back to. */
function doneTypingText(): void {
	if (textTyping.value === null) return
	nameTextBegun()
	textTyping.value = null
	kernHeld.value = null
	props.document.release()
	$typing.value?.blur()
}

// The keys going anywhere else, as into a field of the inspector, is the end of typing here.
useEventListener(window, 'focusin', (event: FocusEvent) => {
	// The field kerning is typed in is part of typing the text, and not somewhere else.
	const inKerning = event.target instanceof Element && event.target.closest('.kerning-dimensions') !== null
	if (textTyping.value !== null && event.target !== $typing.value && !inKerning) doneTypingText()
})
watch(() => props.drawing, doneTypingText)
watch(
	() => props.selected,
	selected => {
		const row = textTyping.value?.row
		if (row != null && !selected.includes(row)) doneTypingText()
	}
)

/** A press on the canvas would take the keys from the text being typed into, which it is not to. */
function keepKeysWhileTyping(event: MouseEvent): void {
	if (textTyping.value !== null) event.preventDefault()
}

/** A press while typing: into the same text it moves the caret, and anywhere else is the end of it. */
function pressWhileTyping(x: number, y: number, extend: boolean): boolean {
	const now = textTyping.value
	if (now === null) return false
	const text = textTyped.value
	if (now.row !== null && text && (textRowAt(x, y) ?? rowHeldAt(x, y)) === now.row) {
		const [across, down] = fromScreen(x, y, text.mat)
		const caret = text.glyphs ? indexAt(text.glyphs, across - text.origin[0], down - text.origin[1]) : 0
		textTyping.value = { ...now, caret, anchor: extend ? now.anchor : caret }
		takeKeys(text.value)
		return true
	}
	doneTypingText()
	return false
}

/** Goes one path further into what is there, to all that it is made from. Into text, it is typed into. */
function onDoubleClick(event: MouseEvent): void {
	const { offsetX: x, offsetY: y } = event
	if (props.drawing && props.drawing !== 'text') return
	const held = rowHeldAt(x, y)
	const onText = textRowAt(x, y) ?? held
	if (onText !== null && beginTyping(onText, x, y, textTyping.value?.row === onText)) return
	if (props.drawing) return
	if (held === null) {
		// What it has gone into is still there underneath, and this is only outside of it elsewhere.
		const under = shapeAt(x, y, true)
		if (under === null || isOutside(under.row, isolation.value)) leaveIsolated()
		return
	}
	const { root, env } = props.document
	const dive = diveAt(root.value, env.value, held, shapeAt(x, y)?.row, beforeClicks)
	if (dive === null) return
	if (dive.isolated !== null) {
		isolation.value = [...new Set([...isolation.value, held, dive.isolated])]
	}
	// What was about to be taken was the whole of it, which it no longer is.
	hovered.value = null
	emit('select', dive.rows)
}

/** Into a row, as a double click on what it draws goes, from a list of them: true if it went anywhere. */
function diveInto(row: string): boolean {
	const { root, env } = props.document
	const dive = diveIntoRow(root.value, env.value, row, isolation.value, props.selected)
	if (dive === null) return false
	isolation.value = dive.isolation
	hovered.value = null
	emit('select', dive.rows)
	return true
}

/** All the way out, with what it had gone into, as a whole, being what is selected. */
function leaveIsolated(): void {
	const [first] = isolation.value
	if (first === undefined) return
	emit('select', [first.split('/')[0]!])
	isolation.value = []
}

useEventListener(
	window,
	'keydown',
	(event: KeyboardEvent) => {
		// With a tool in hand, it is that which is let go of first, and a menu is closed before anything.
		const isElsewhere = typing(event) || window.document.querySelector(':popover-open') !== null
		if (event.key !== 'Escape' || isolated.value === null || props.drawing || pressed !== null || isElsewhere) return
		event.stopPropagation()
		event.preventDefault()
		leaveIsolated()
	},
	{ capture: true }
)

const ARTBOARD_LABEL_FONT = '11px system-ui, sans-serif'
const ARTBOARD_LABEL_GAP = 4
const ARTBOARD_LABEL_HEIGHT = 14
const ARTBOARD_LABEL_ALPHA = 0.6
/** How faint the hairline around an artboard is, which tells it from a canvas of the same color. */
const ARTBOARD_EDGE_ALPHA = 0.15
/** Over a solid, which has no gray of the theme's to go with it, as much of the ink as stands out from it. */
const ARTBOARD_WORKED_EDGE_ALPHA = 0.55

/** Where the name of each artboard was last drawn, on screen. */
let artboardLabels: { row: string; x: number; y: number; width: number; height: number }[] = []

/** What a row is called, as the last of its path says. */
const nameOfRow = (row: string): string => (row.split('/').at(-1) ?? row).replace(/^binding:/, '')

const isEmptyArtboard = (row: string): boolean => !scene.value.some(shape => shape.row.startsWith(`${row}/`))

/** The shape at a place on screen, the last drawn first. */
const shapeAt = (x: number, y: number, outsideToo = false): Shape | null => hitAt(x, y, outsideToo)?.shape ?? null

/**
 * Whether what is drawn as `draw` is there to be taken hold of: with a tool that selects in
 * hand, only the kinds it is set to take. A tool that draws finds anything, as it selects nothing.
 */
const canSelect = (draw: string): boolean => Boolean(props.drawing) || selects(props.attributes?.shape, draw)
/** Whether the cards of values are taken by selecting. */
const selectsCards = computed(() => props.attributes?.shape.selectCards ?? true)

/**
 * What is drawn at a place on screen, what is on top first, and what of it is there: its line, as
 * wide as it is drawn, or what is inside of it.
 */
function hitAt(x: number, y: number, outsideToo = false): { shape: Shape; on: 'line' | 'inside' } | null {
	const context = $canvas.value?.getContext('2d')
	if (!context) return null
	context.save()
	context.setTransform(1, 0, 0, 1, 0, 0)
	context.lineWidth = HIT_WIDTH
	let found: { shape: Shape; on: 'line' | 'inside' } | null = null
	// An artboard is taken hold of by its name, before anything, as that is above all else.
	const label = artboardLabels.find(at => x >= at.x && x <= at.x + at.width && y >= at.y && y <= at.y + at.height)
	const labelled = label === undefined ? undefined : scene.value.find(({ row }) => row === label.row)
	if (labelled !== undefined && canSelect(labelled.draw) && (outsideToo || isolated.value === null || isWithin(labelled.row, isolated.value))) {
		context.restore()
		return { shape: labelled, on: 'inside' }
	}
	for (const shape of [...scene.value].reverse()) {
		// What selecting is set to leave is not there to be taken hold of.
		if (!canSelect(shape.draw)) continue
		// What is outside of what is isolated is only there to be seen.
		if (!outsideToo && isolated.value !== null) {
			const isWithinIsolated = isWithin(shape.row, isolated.value) && insideIsolated.value.length === 0
			if (!isWithinIsolated) continue
		}
		// What is cut off by the edge of an artboard is not there to be found.
		if (shape.clip !== undefined && !context.isPointInPath(pathOnScreen(shape.clip, view.value), x, y)) continue
		const outline = lineOfShape(shape)
		if (outline !== null) {
			const path = pathOnScreen(outline, view.value)
			// As wide as its line is drawn, and never too narrow to be found.
			context.lineWidth = Math.max(HIT_WIDTH, widthOfLine(shape) * view.value[0])
			if (context.isPointInStroke(path, x, y)) {
				found = { shape, on: 'line' }
				break
			}
			if (
				(shape.draw === 'path' && hasInside(shape) && context.isPointInPath(path, x, y)) ||
				// An artboard with nothing on it is all there is there, to be taken hold of anywhere.
				(shape.draw === 'artboard' && isEmptyArtboard(shape.row) && context.isPointInPath(path, x, y)) ||
				// An area that is selected is taken hold of anywhere in it, as its edge is crowded with
				// its handles: not one that is not, which would be in the way of what is under it.
				(shape.draw === 'frame' && taken.value.includes(shape.row) && context.isPointInPath(path, x, y))
			) {
				found = { shape, on: 'inside' }
				break
			}
		} else if (isPlaced(shape.draw)) {
			const [px, py] = toScreen(shape.value as Vec, view.value)
			if (Math.hypot(px - x, py - y) < HIT_WIDTH) {
				found = { shape, on: 'line' }
				break
			}
		}
	}
	context.restore()
	return found
}

/** The rows whose points are those of what is drawn at `row`, however far in: worked out once for each program. */
const pointRows = computed(() => {
	const { root, env } = props.document
	const [program, programEnv] = [root.value, env.value]
	const known = new Map<string, readonly string[]>()
	return (row: string): readonly string[] => {
		let rows = known.get(row)
		if (rows === undefined) known.set(row, (rows = rowsOfPointsIn(program, programEnv, row)))
		return rows
	}
})
const pointRowsOf = (row: string): readonly string[] => pointRows.value(row)

/**
 * Among points, the points of what is drawn at a place on screen, if it is not selected, and the
 * nearest of them within reach: or of what they were of, while the pointer is still near one.
 */
function peekAt(x: number, y: number): typeof peeked.value {
	if (!props.byPoints || props.drawing || props.picking) return null
	// What is made from others is taken once all that its points are of is.
	const isTaken = (row: string) => {
		const of = pointRowsOf(row)
		return of.length > 0 && of.every(each => taken.value.some(held => each === held || each.startsWith(`${held}/`)))
	}
	const under = shapeAt(x, y)?.row
	const row = under !== undefined && !isTaken(under) ? under : peeked.value?.row
	if (row === undefined || isTaken(row)) return null
	const { root, env } = props.document
	const found = gripOfPointsOrNot(gripOfRows(root.value, env.value, pointRowsOf(row)), true)
	if (found === null) return null
	const mat = gripView(found.grip.transform)
	const handles = found.grip.handles.flatMap((handle, i) =>
		handle.at !== undefined && partOf(handle) !== undefined ? [{ handle, row: found.rowOf[i]! }] : []
	)
	let index: number | null = null
	let away = HANDLE_REACH
	for (const [i, { handle }] of handles.entries()) {
		const [hx, hy] = toScreen(handle.at!, mat)
		const distance = Math.hypot(hx - x, hy - y)
		if (distance <= away) [index, away] = [i, distance]
	}
	return under === row || index !== null ? { row, handles, mat, index } : null
}

/** Which handle is at a place on screen: what has a place of its own before a line. */
function handleAt(x: number, y: number): number | null {
	const handles = grip.value?.handles ?? []
	const context = $canvas.value?.getContext('2d')
	// The nearest, and of those in the same place, what comes last.
	let nearest: number | null = null
	let away = HANDLE_REACH
	for (let i = handles.length - 1; i >= 0; i--) {
		const { at, outsideCorner } = handles[i]!
		if (at === undefined || outsideCorner) continue
		const [hx, hy] = toScreen(at)
		const distance = Math.hypot(hx - x, hy - y)
		if (distance < away || (nearest === null && distance === away)) [nearest, away] = [i, distance]
	}
	if (nearest !== null) return nearest
	for (let i = handles.length - 1; i >= 0; i--) {
		const { at, outsideCorner, angle } = handles[i]!
		if (at === undefined || !outsideCorner) continue
		const [hx, hy] = toScreen(at)
		const across = Math.abs(Math.hypot(hx - x, hy - y) - TURNER_RADIUS)
		const off = Math.atan2(y - hy, x - hx) - facing(angle ?? 0)
		const round = Math.abs(Math.atan2(Math.sin(off), Math.cos(off)))
		if (across <= TURNER_REACH && round <= TURNER_SWEEP + 0.2) return i
	}
	if (!context) return null
	context.save()
	context.setTransform(1, 0, 0, 1, 0, 0)
	context.lineWidth = HIT_WIDTH
	let found: number | null = null
	for (let i = handles.length - 1; i >= 0 && found === null; i--) {
		const { path } = handles[i]!
		if (path !== undefined && context.isPointInStroke(pathOnScreen(path), x, y)) found = i
	}
	context.restore()
	return found
}

/**
 * An arc with a head at each end, around the corner a handle turns from, as Figma has it: bulging
 * out the way the corner faces, with what it points at in the middle of the arc.
 */
const TURN_CURSOR_ARC =
	'M9.07 4.93 A10 10 0 0 1 9.07 19.07 M12.57 4.93 H9.07 V8.43 M12.57 19.07 H9.07 V15.57'
const turnCursors = new Map<number, string>()
/** Which way a corner is from what it turns around, on screen: the way it faces, with nothing to turn around. */
function cornerWay(handle: Handle): number {
	if (handle.pivot === undefined || handle.at === undefined) return facing(handle.angle ?? 0)
	const [px, py] = toScreen(handle.pivot)
	const [x, y] = toScreen(handle.at)
	return px === x && py === y ? facing(handle.angle ?? 0) : Math.atan2(y - py, x - px)
}
/** Which way the pointer is from what a corner turns around, on screen. */
function pointerWay(handle: Handle, x: number, y: number): number {
	const [px, py] = handle.pivot === undefined ? [x, y] : toScreen(handle.pivot)
	return px === x && py === y ? facing(handle.angle ?? 0) : Math.atan2(y - py, x - px)
}
function turnCursor(way: number): string {
	// To a degree, so that turning does not make a new one at every move.
	const degrees = ((Math.round((way * 180) / Math.PI) % 360) + 360) % 360
	let cursor = turnCursors.get(degrees)
	if (cursor === undefined) {
		const svg =
			`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24">` +
			`<g transform="rotate(${degrees} 12 12)" fill="none" stroke-linecap="round" stroke-linejoin="round">` +
			`<path d="${TURN_CURSOR_ARC}" stroke="white" stroke-width="4"/>` +
			`<path d="${TURN_CURSOR_ARC}" stroke="black" stroke-width="1.5"/>` +
			`</g></svg>`
		cursor = `url("data:image/svg+xml,${encodeURIComponent(svg)}") 12 12, auto`
		turnCursors.set(degrees, cursor)
	}
	return cursor
}

/** What a handle shows it does, as a cursor. */
function shapingHandleAt(x: number, y: number): number | null {
	if (!props.drawing) return null
	// Where a pen began is where it closes, before it is an anchor to take hold of: an anchor of a
	// curve is only there to shape it, and would otherwise be taken for that, and the pen not close.
	if (props.drawing === 'pen' && closesPen(x, y)) return null
	const index = handleAt(x, y)
	return index !== null && onlyShapes(grip.value!.handles[index]!) ? index : null
}

/** What takes what is dragged onto it: a place that asks for something, in a form or among the rows of an inspector. */
const TAKES_DROP = '.TqActionForm [data-hole], [data-takes-drop]'

/** The cursor over a handle, and while it is dragged. */
function cursorOf(handle: Handle, x: number, y: number): string {
	if (handle.outsideCorner) return turnCursor(pointerWay(handle, x, y))
	if (handle.kind === 'button') return 'pointer'
	if (handle.kind === 'direction') return 'grab'
	// A place that goes any way is the pointer as it is, which says enough by being over it.
	if (handle.angle === undefined) return 'default'
	const quarter = Math.round((facing(handle.angle) / Math.PI) * 4 + 4) % 4
	return ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'][quarter]!
}

function apply(row: string, changes: readonly Change[], root: AST = props.document.root.value) {
	return changed(root, props.document.env.value, row, changes)
}

type MovePress = Extract<NonNullable<typeof pressed>, { kind: 'move' }>

/**
 * A move that has not begun, of copies of what it had taken, made beside each: they are selected
 * and go where it goes, and what they are copies of stays. The same move if there is nothing of
 * it to copy, as a row with no name of its own is.
 */
function copiesToMove(move: MovePress): MovePress {
	const { document } = props
	// As it was when it was taken, wherever it has been dragged to since.
	const before = move.base
	const text = copiedRows(before, document.env.value, move.chosen)
	if (text === '' || text.split('\n').length !== move.chosen.length) return { ...move, copying: true }
	const pasted = pastedRows(before, document.env.value, move.chosen.at(-1) ?? null, text)
	if (pasted === null || !isProgram(pasted.ast)) return { ...move, copying: true }
	const selected = props.selected
	document.rewind(before)
	document.hold()
	document.setRoot(pasted.ast)
	emit('select', pasted.paths)
	const base = document.root.value
	const drawnRows = new Set(pasted.paths.flatMap(row => rowsPaintedBy(base, document.env.value, row)))
	const rows = [...drawnRows].flatMap(row => {
		const found = gripOfRow(row)
		return found === null ? [] : [{ row, grip: found }]
	})
	return {
		...move,
		...snapsFor(rows),
		row: pasted.paths[move.chosen.indexOf(move.row)] ?? pasted.paths[0] ?? move.row,
		rows,
		base,
		chosen: pasted.paths,
		collapse: false,
		before,
		copying: true,
		uncopied: { move, selected },
	}
}

/** The move that copies were made for, of what they are copies of again, which are gone. */
function withoutCopies(move: MovePress): MovePress {
	const { uncopied } = move
	if (uncopied === undefined) return { ...move, copying: false }
	props.document.rewind(uncopied.move.base)
	emit('select', uncopied.selected)
	// It goes on as one thing to undo, which letting go is the end of.
	return { ...uncopied.move, moving: move.moving, copying: false, before: uncopied.move.base }
}

function commit(next: ReturnType<typeof apply>): void {
	problem.value = next.problem
	const { root } = props.document
	if (isProgram(next.ast) && next.ast !== root.value) props.document.setRoot(next.ast)
}

/**
 * What is selected, if a press is inside of the box that goes around it, to move it all: several,
 * a group, or one with nothing in it to take hold of, as an outline is, which is then taken by
 * none of its places, for any of them to be put on something. What is drawn there is taken first.
 */
function rowOfBoxAt(x: number, y: number, adding: boolean): string | null {
	if (adding || grip.value === null || taken.value.length === 0) return null
	const box = boundsOfRows([...scene.value, ...selectedAside.value], taken.value)
	if (box === null) return null
	const [px, py] = fromScreen(x, y)
	const [[left, top], [right, bottom]] = box
	return px >= left && px <= right && py >= top && py <= bottom ? taken.value[0]! : null
}

const chosenKey = (row: string, part: string): string => `${row}\n${part}`
const rowOfChosen = (key: string): string => key.slice(0, key.lastIndexOf('\n'))
const partOfChosen = (key: string): string => key.slice(key.lastIndexOf('\n') + 1)
const partOf = partKeyOf
/** What choosing the handle at `i` chooses: the part it is, or the parts it is between, as an edge's points. */
const chosenKeysAt = (i: number): string[] => {
	const handle = grip.value!.handles[i]!
	const row = gripped.value!.rowOf[i]!
	const part = partOf(handle)
	return handle.between?.map(between => chosenKey(row, between)) ?? (part === undefined ? [] : [chosenKey(row, part)])
}
const isChosenAt = (i: number): boolean => {
	const keys = chosenKeysAt(i)
	return keys.length > 0 && keys.every(key => chosenPoints.value.includes(key))
}
// Only as far as what they are of goes, as a press on something inside comes to a new list of the same.
watch([taken, () => props.byPoints], () => {
	const kept = chosenPoints.value.filter(key => taken.value.includes(rowOfChosen(key)))
	const also = chosenOnSelect !== null && taken.value.includes(rowOfChosen(chosenOnSelect)) ? [chosenOnSelect] : []
	chosenOnSelect = null
	chosenPoints.value = props.byPoints ? [...kept, ...also] : []
})

/**
 * A handle to go by for each row with something chosen, as it is what can say so of them all, and
 * what: one for all of a path's points, as any of them moves the rest, and one for each place.
 */
function chosenByRow(): { row: string; handle: Handle; parts: readonly string[] }[] {
	return partsChosen.value.flatMap(({ row, parts }) => {
		const all = grippedAtAll.value
		if (!all) return []
		const own = all.grip.handles.filter((_, i) => all.rowOf[i] === row)
		const ofPath = own.find(handle => {
			const part = handle.vertex ?? handle.segment
			return part !== undefined && parts.includes(part)
		})
		const pathParts = parts.filter(part => own.some(handle => (handle.vertex ?? handle.segment) === part))
		const places = own.filter(handle => {
			const place = placePartOf(handle)
			return place !== undefined && parts.includes(place)
		})
		return [
			...(ofPath === undefined ? [] : [{ row, handle: ofPath, parts: pathParts }]),
			...places.map(handle => ({ row, handle, parts: [placePartOf(handle)!] })),
		]
	})
}

/** The rows of the arguments that the places chosen are, for them to be picked out in the inspector as one. */
const chosenRows = computed((): readonly string[] => {
	const all = grippedAtAll.value
	if (!all || chosenPoints.value.length === 0) return []
	const { root, env } = props.document
	return [
		...new Set(
			all.grip.handles.flatMap((handle, i) => {
				const place = placePartOf(handle)
				const row = all.rowOf[i]!
				if (place === undefined || !chosenPoints.value.includes(chosenKey(row, place))) return []
				// A place worked out has no row of its own: it is said by its name, for what is added to go by it.
				if (place.startsWith(WORKED_OUT)) return [`${row}/${place}`]
				return rowsOfHandle(root.value, env.value, row, handle)
			})
		),
	]
})
watch(chosenRows, (rows, before) => {
	if (rows.join() !== before.join()) emit('chosen', rows)
})

/** The first of what is chosen, if a press inside of the box around it is to take hold of it all. */
function chosenInsideBox(x: number, y: number, adding: boolean): number | null {
	const around = gripped.value?.around
	if (!props.byPoints || adding || !around) return null
	// Along the sides of the box, as it is turned.
	const [px, py] = turnedOnCanvas(fromScreen(x, y), -(gripped.value?.angle ?? 0))
	const [[left, top], [right, bottom]] = around
	if (px < left || px > right || py < top || py > bottom) return null
	const at = grip.value!.handles.findIndex((_, i) => isChosenAt(i))
	return at < 0 ? null : at
}

// Those go, if there are any, and not what they are of.
useHostDelete(() => {
	if (!props.byPoints) return false
	const going = chosenByRow()
	const [first] = going
	if (first === undefined) return false
	// Only a path's points are there to be removed: a place is an argument, which stays.
	const changes = going.flatMap(({ row, handle, parts }) =>
		handle.vertex === undefined && handle.segment === undefined
			? []
			: handle.to(handle.at ?? [0, 0], handle.at ?? [0, 0], { removing: parts }).map(change => ({ ...change, row }))
	)
	if (changes.length === 0) return false
	commit(apply(first.row, changes))
	chosenPoints.value = []
	return true
})

/** How far a press has to go to be a move, so that a click does not nudge anything. */
const MOVE_THRESHOLD = 3

interface Moving {
	readonly row: string
	readonly grip: Grip & { readonly transform: Mat }
}

let pressed:
	| {
			kind: 'handle'
			row: string
			handle: Handle
			mat: mat2d
			from: Vec
			offset: Vec
			/** Where the pointer has got to, on screen. */
			at: Vec | null
			/** The program as it was, for it not to go on from a reference it let go of. */
			base: AST
			/** How far round the box was, when it was taken hold of. */
			boxTurn: number
			/** How far round from its corner the pointer was, when a corner that turns was taken. */
			turnFrom: number
			/** What goes with it, of several points or segments chosen. */
			together: ReturnType<typeof chosenByRow> | null
			/** What it can snap to, none of which is in itself. */
			points: readonly SnapPoint[]
			/** The other places of what it is a place of, which it lines up with, across or down. */
			siblings: readonly Vec[]
			/**
			 * With Shift, a click adds to what is selected: its part, or all of what it is of, where
			 * that was not selected, as a guide's handles are there whatever is.
			 */
			adding: 'part' | 'whole' | null
	  }
	| { kind: 'pan'; from: [number, number] }
	| { kind: 'pen'; from: Vec; at?: Vec }
	/** An anchor put at an end of `row`, as it was in `base`, being pulled out to curve. */
	| { kind: 'extend'; from: Vec; base: AST; row: string; end: 'start' | 'end'; at: Vec }
	| { kind: 'closing'; from: Vec; first: Anchor; at?: Vec }
	| { kind: 'pencil'; points: readonly SnapPoint[] }
	| { kind: 'brush' }
	| { kind: 'artboard'; base: Program; name: string; at: Vec; moved: boolean }
	/** A guide being put down, which is a point until it is dragged, and a line from then on. */
	| {
			kind: 'guide'
			base: Program
			at: Vec
			from: GuideEnd
			points: readonly SnapPoint[]
			valueOnly: boolean
			row: string | null
			/** What it is so far, once it is there: a point, or which way a line goes. */
			guide?: GuideKind
			/** It is dragged out of a ruler, and goes where the pointer does, level or upright. */
			axis?: RulerAxis
			/** What was selected, to be again if it is put back. */
			before?: readonly string[]
	  }
	| {
			kind: 'draw'
			tool: ShapeTool
			base: Program
			name: string
			at: Vec
			to: Vec
			/** What it can snap to, as it was before it was drawn. */
			points: readonly SnapPoint[]
			/** What it starts from, if it snapped to something. */
			snap: SnapPoint | null
			drawing: boolean
	  }
	| { kind: 'range'; base: readonly string[]; last: readonly string[]; chosen: readonly string[] }
	| {
			kind: 'move'
			row: string
			rows: readonly Moving[]
			from: Vec
			/** Where on what is moved can line up, and what it can line up with. */
			own: readonly SnapPoint[]
			others: readonly SnapPoint[]
			moving: boolean
			collapse: boolean
			/** The program as it was, to go back to if the move is called off. */
			base: Program
			/** The rows that were taken, as rows of their own, which are what a copy is made of. */
			chosen: readonly string[]
			/** The program before copies were made to be moved instead, if they were. */
			before?: Program
			/** Whether copies were last asked for, which is asked again only as that changes. */
			copying?: boolean
			/** The move as it was before copies were made, and what was selected, to be again without them. */
			uncopied?: { move: MovePress; selected: readonly string[] }
	  }
	| null = null

let spaceDown = false
const typing = (event: Event): boolean =>
	(event.target as HTMLElement | null)?.closest?.('input, textarea, [contenteditable], .monaco-editor') != null

/**
 * Whether only the numbers of what is snapped to are written, rather than referring to it: CMD (or
 * CTRL) held says the other of what References says, for the one gesture.
 */
const valueOnlyBy = (held: boolean): boolean => (props.referring === false ? !held : held)

// What is held down says at once, without having to move, how a shape goes.
useEventListener(window, ['keydown', 'keyup'], (event: KeyboardEvent) => {
	const held = event.metaKey || event.ctrlKey
	const valueOnly = valueOnlyBy(held)
	const isModifier = ['Shift', 'Alt', 'Meta', 'Control'].includes(event.key)
	if (isModifier && pressed?.kind === 'draw' && pressed.drawing) {
		drawPressed(event.shiftKey, valueOnly, event.altKey)
	}
	if (isModifier && pressed?.kind === 'handle') dragHandle(event.altKey, held, event.shiftKey)
	if (isModifier && pressed?.kind === 'move' && pressed.moving && pointerOnCanvas.value !== null) {
		const [x, y] = pointerOnCanvas.value
		dragMove(x, y, event.altKey, held, event.shiftKey)
	}
	if (isModifier && pressed?.kind === 'pen' && pressed.at !== undefined) {
		pullPen(pressed.at[0], pressed.at[1], event.altKey, held, event.shiftKey)
	}
	if (isModifier && pressed?.kind === 'closing' && pressed.at !== undefined) {
		pullClosing(pressed.at[0], pressed.at[1], event.altKey, held, event.shiftKey)
	}
	if (isModifier && pressed === null && props.drawing === 'pen' && pen !== null && penPointer !== null) {
		hoverPen(penPointer[0], penPointer[1], event.shiftKey, valueOnly)
	}
	// Before anything is drawn, the mark says at once whether it would be referred to.
	if (isModifier && pressed === null && props.drawing && props.drawing !== 'pen' && snapMark.value !== null) {
		linking.value = !valueOnly && canRefer(snapMark.value) ? snapMark.value : null
	}
})

// While a polygon or a star is being drawn, Up and Down give it a side more or fewer, as in
// Illustrator, and it keeps that many for the next one.
useEventListener(
	window,
	'keydown',
	async (event: KeyboardEvent) => {
		if (pressed?.kind !== 'draw' || !pressed.drawing || typing(event)) return
		const sides = sidesAfterKey(pressed.tool, props.attributes?.shape ?? SHAPE_ATTRIBUTES, event.key)
		if (sides === null) return
		event.preventDefault()
		event.stopPropagation()
		emit('attribute', 'sides', sides)
		// What is drawn goes by the attributes as they come back down, after the change has gone up.
		await nextTick()
		drawPressed(event.shiftKey, valueOnlyBy(event.metaKey || event.ctrlKey), event.altKey)
	},
	{ capture: true }
)

/** How far an arrow key moves what is selected: 1, 10 with SHIFT, and 0.1 with OPT, as in Figma or Illustrator. */
const nudgeStep = (event: KeyboardEvent): number => (event.shiftKey ? 10 : event.altKey ? 0.1 : 1)

const NUDGES: Readonly<Record<string, Vec>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }

/**
 * `delta` on screen, as far on the canvas, going the way it goes on screen, by `step` there: up is
 * up as it is shown, however the view goes.
 */
function onCanvasBy([dx, dy]: Vec, step: number, mat: mat2d = view.value): Vec {
	const [ox, oy] = fromScreen(0, 0, mat)
	const [ax, ay] = fromScreen(1, 0, mat)
	const [bx, by] = fromScreen(0, 1, mat)
	const across = Math.hypot(ax - ox, ay - oy) || 1
	const down = Math.hypot(bx - ox, by - oy) || 1
	return [((ax - ox) / across) * dx * step + ((bx - ox) / down) * dy * step, ((ay - oy) / across) * dx * step + ((by - oy) / down) * dy * step]
}

/**
 * What is selected moved by `delta` on screen: the places chosen with the tool that goes by parts,
 * together, or else each of what is selected, as a drag moves it, with what it is put on.
 */
function nudged(delta: Vec, step: number, held: { readonly even: boolean; readonly valueOnly: boolean } = { even: false, valueOnly: false }): boolean {
	const { root, env } = props.document
	const fine = step / 1000
	if (props.byPoints && chosenPoints.value.length > 0) {
		const by = onCanvasBy(delta, step)
		const changes = chosenByRow().flatMap(({ row, handle, parts }) => {
			const was = handle.at
			return was === undefined ? [] : handle.to(add(was, by), was, { moving: parts }).map(change => ({ ...change, row }))
		})
		const first = changes[0]?.row
		if (first === undefined) return false
		commit(apply(first, roundedChanges(changes, fine)))
		return true
	}
	if (taken.value.length === 0) return false
	const drawnRows = new Set(taken.value.flatMap(row => rowsPaintedBy(root.value, env.value, row)))
	const moving = [...drawnRows]
	/** `from`, with each of `rows` moved, as far as each can be. */
	const movedIn = (from: AST, rows: readonly string[]): ReturnType<typeof apply> => {
		let next: ReturnType<typeof apply> = { ast: from, problem: null }
		for (const row of rows) {
			const found = gripOfRow(row)
			if (next.ast === null || found?.move === undefined) continue
			next = apply(row, roundedChanges(found.move(onCanvasBy(delta, step, gripView(found.transform))), fine), next.ast)
		}
		return next
	}
	// A pen in the middle of drawing writes what it draws again from where it began, with each
	// anchor: so what is moved goes there too, and the path being drawn moves by its anchors.
	followPen()
	if (pen !== null && pen.name !== '') {
		const own = `binding:${pen.name}`
		const others = movedIn(pen.base, moving.filter(row => row !== own && !row.startsWith(`${own}/`)))
		const itself = moving.some(row => row === own || row.startsWith(`${own}/`))
		if (others.ast === pen.base && !itself) return false
		if (isProgram(others.ast)) pen.base = others.ast
		if (itself) {
			const by = onCanvasBy(delta, step)
			const shifted = (at: Vec): Vec => [roundedTo(at[0] + by[0], fine), roundedTo(at[1] + by[1], fine)]
			// What it was put down on stays where it is, and so it refers to it no more.
			pen.anchors = pen.anchors.map(({ snap: _, ...anchor }) => ({
				...anchor,
				at: shifted(anchor.at),
				...(anchor.out === undefined ? {} : { out: shifted(anchor.out) }),
				...(anchor.into === undefined ? {} : { into: shifted(anchor.into) }),
			}))
		}
		writePen(false)
		// What would be drawn next goes from where the last anchor is now, to where the pointer still is.
		if (penPointer !== null) hoverPen(penPointer[0], penPointer[1], held.even, held.valueOnly)
		return true
	}
	const next = movedIn(root.value, moving)
	if (next.ast === root.value) return false
	commit(next)
	return true
}

// The arrow keys move what is selected, unless something else has them: what is typed in, or a list in a panel.
useEventListener(window, 'keydown', (event: KeyboardEvent) => {
	const delta = NUDGES[event.key]
	if (delta === undefined || event.defaultPrevented || event.metaKey || event.ctrlKey || pressed !== null) return
	if (typing(event) || (event.target as Element | null)?.closest?.('.AstEditor, .AstProgramCode')) return
	if (nudged(delta, nudgeStep(event), { even: event.shiftKey, valueOnly: event.metaKey || event.ctrlKey })) event.preventDefault()
})

useEventListener(window, 'keydown', (event: KeyboardEvent) => {
	if (event.code !== 'Space' || typing(event)) return
	spaceDown = true
	if (pressed === null) cursor.value = 'grab'
	event.preventDefault()
})
useEventListener(window, 'keyup', (event: KeyboardEvent) => {
	if (event.code !== 'Space') return
	spaceDown = false
	if (pressed === null) cursor.value = baseCursor.value
})

/**
 * A right click, which brings up a menu: but CTRL with a click is one too, on a Mac, and among
 * points that is choosing one more, which is all it does.
 */
function onContextMenu(event: MouseEvent): void {
	if (props.byPoints && event.ctrlKey && event.button === 0) return
	const index = props.drawing ? null : handleAt(event.offsetX, event.offsetY)
	const row = index === null ? undefined : gripped.value?.rowOf[index]
	if (index !== null && row !== undefined) {
		const { root, env } = props.document
		const parameters = parametersOfHandle(root.value, env.value, row, grip.value!.handles[index]!)
		if (parameters.length > 0) return emit('handleMenu', event.clientX, event.clientY, parameters, row)
	}
	emit('menu', event.clientX, event.clientY, rowOfShapeAt(event.offsetX, event.offsetY))
}

function onPointerDown(event: PointerEvent): void {
	problem.value = null
	held.value = null
	// The middle button is the ZUI's.
	if (event.button !== 0) return
	if (event.timeStamp - lastPress > CLICKS_WITHIN_MS) beforeClicks = props.selected
	lastPress = event.timeStamp
	const { offsetX: x, offsetY: y } = event
	if (pressWhileTyping(x, y, event.shiftKey)) return
	if (props.picking) {
		const shape = shapeAt(x, y, true)
		if (shape !== null) emit('pick', shape.row, event.altKey)
		return
	}
	$canvas.value?.setPointerCapture(event.pointerId)

	if (spaceDown) {
		pressed = { kind: 'pan', from: [event.clientX, event.clientY] }
		cursor.value = 'grabbing'
		return
	}
	// A capsule that is following the pointer is as wide as where it is clicked.
	if (widening !== null) {
		widenTo(x, y)
		finishWidening(true)
		return
	}

	// Out of a ruler comes a level or an upright guide, whatever tool is in hand.
	const ruler = props.rulers ? rulerAt(x, y, props.rulers) : null
	const rulerBase = props.document.root.value
	if (ruler !== null && isProgram(rulerBase)) {
		props.document.hold()
		const from = { at: fromScreen(x, y), snap: null }
		pressed = { kind: 'guide', base: rulerBase, at: [x, y], from, points: snapPoints(), valueOnly: valueOnlyBy(event.metaKey || event.ctrlKey), row: null, axis: ruler, before: props.selected }
		return
	}

	// With a tool in hand, what is only there to shape something is still that.
	const shaping = shapingHandleAt(x, y)
	// What is drawn goes in the program as a whole, so that is where it is to be seen.
	if (shaping === null && props.drawing) isolation.value = []
	if (shaping !== null) {
		penLine.value = null
	} else if (props.drawing === 'pen') {
		penDown(x, y, valueOnlyBy(event.metaKey || event.ctrlKey), event.shiftKey)
		return
	} else if (props.drawing === 'text') {
		// On text that is there it is typed into, and anywhere else is where more begins.
		// On the line of a path that closes, it is inside of that.
		const row = textRowAt(x, y) ?? rowHeldAt(x, y)
		if (row !== null && beginTyping(row, x, y)) return
		const outline = textBoxRowAt(x, y)
		if (outline !== null) beginTextIn(outline)
		else beginText(x, y)
		return
	} else if (brushFor(props.drawing) !== null) {
		pressBrush(brushFor(props.drawing)!, x, y)
		return
	} else if (props.drawing === 'pencil') {
		const points = snapPoints()
		pencilStroke.value = [snapAt(points, x, y)?.at ?? fromScreen(x, y)]
		beginOnto(pencilStroke.value[0]!)
		pencilBase = props.document.root.value
		pencilFit = NOTHING_SETTLED
		pencilSteady = steadied(null, [x, y], event.timeStamp, pencilSmoothness())
		pencilTip = null
		// All of it, however many times it is written on the way, undoes as one.
		props.document.hold()
		pressed = { kind: 'pencil', points }
		return
	} else if (drawsThrough()) {
		circleDown(x, y, valueOnlyBy(event.metaKey || event.ctrlKey))
		return
	} else if (props.drawing === 'artboard') {
		const base = props.document.root.value
		if (!isProgram(base)) return
		// All of it, from where it is begun to what it takes in, undoes as one.
		props.document.hold()
		pressed = { kind: 'artboard', base, name: nameForArtboard(base), at: [x, y], moved: false }
		return
	} else if (props.drawing === 'guide') {
		const base = props.document.root.value
		if (!isProgram(base)) return
		const points = snapPoints()
		const snap = snapAt(points, x, y)
		const from = { at: snap?.at ?? fromScreen(x, y), snap }
		beginOnto(from.at)
		// From where it is put down to where it is let go, it undoes as one.
		props.document.hold()
		pressed = { kind: 'guide', base, at: [x, y], from, points, valueOnly: valueOnlyBy(event.metaKey || event.ctrlKey), row: null }
		return
	} else if (props.drawing) {
		const base = props.document.root.value
		const snap = snapAt(snapPoints(), x, y)
		beginOnto(snap?.at ?? fromScreen(x, y))
		pressed = {
			kind: 'draw',
			// A brush, or a tool of the program's, went before: what is left draws a shape.
			tool: props.drawing as ShapeTool,
			base,
			name: '',
			at: [x, y],
			to: [x, y],
			points: snapPoints(),
			snap,
			drawing: false,
		}
		return
	}

	// Among points, CTRL (or CMD) chooses one more or one less as well as SHIFT does.
	const adding = event.shiftKey || (props.byPoints === true && (event.ctrlKey || event.metaKey))
	const hit = shaping ?? handleAt(x, y) ?? chosenInsideBox(x, y, adding)
	// SHIFT on what is a guide is selecting one more or one less, as it is on anything drawn,
	// and only goes on being about the handle where that means something of its own.
	const isChoosing =
		event.shiftKey &&
		hit !== null &&
		shaping === null &&
		(!taken.value.includes(gripped.value!.rowOf[hit]!) || grip.value!.handles[hit]!.place === 'self')
	// A place among several selected is one of what is taken hold of, and goes with the rest.
	const isOneOfSeveral =
		hit !== null &&
		shaping === null &&
		taken.value.length > 1 &&
		grip.value!.handles[hit]!.place === 'self' &&
		taken.value.includes(gripped.value!.rowOf[hit]!)
	const index = isChoosing || isOneOfSeveral ? null : hit
	if (props.byPoints) {
		// A press on a part is choosing it, and one that was already stays so, to be dragged. An edge
		// is choosing the points it is between.
		const keys = hit === null ? [] : chosenKeysAt(hit)
		const chosen = chosenPoints.value
		const isChosen = keys.length > 0 && keys.every(key => chosen.includes(key))
		if (keys.length === 0) {
			if (hit === null && !adding) chosenPoints.value = []
		} else if (adding) {
			chosenPoints.value = isChosen ? chosen.filter(it => !keys.includes(it)) : [...chosen, ...keys.filter(key => !chosen.includes(key))]
		} else if (!isChosen) {
			chosenPoints.value = keys
		}
	}
	if (index !== null && grip.value !== null && (!props.byPoints || !adding)) {
		const handle = grip.value.handles[index]!
		const owner = gripped.value!.rowOf[index]!
		if (handle.kind === 'button') {
			commit(apply(owner, handle.to(handle.at!, handle.at!)))
			return
		}
		// A guide's are there whatever is selected, and taking one is selecting what it is of.
		const whole = !taken.value.includes(owner)
		if (whole) emit('select', event.shiftKey ? [...props.selected, owner] : [owner])
		const mat = onScreen.value
		const from = fromScreen(x, y, mat)
		const at = handle.at ?? from
		draggedHandle.value = index
		pressed = {
			kind: 'handle',
			row: owner,
			handle,
			adding: event.shiftKey ? (whole ? 'whole' : 'part') : null,
			mat,
			from,
			// It stays where it was taken, wherever on it that was.
			offset: [at[0] - from[0], at[1] - from[1]],
			at: null,
			base: props.document.root.value,
			boxTurn: boxTurn.value,
			turnFrom: handle.outsideCorner ? pointerWay(handle, x, y) - cornerWay(handle) : 0,
			together: props.byPoints && chosenPoints.value.length > 1 && partOf(handle) !== undefined ? chosenByRow() : null,
			// A point of something lines up with its others, as one being drawn with a pen does.
			siblings:
				handle.kind === 'point' && isArgumentPlace(handle.place)
					? grip.value.handles.flatMap((other, i) =>
							// Not what is the same place, which lining up with would be referring to itself.
							other !== handle && other.place !== handle.place && other.kind === 'point' && isArgumentPlace(other.place) && other.at !== undefined && gripped.value!.rowOf[i] === owner
								? [other.at]
								: []
						)
					: [],
			points:
				grip.value.transform.join() === '1,0,0,1,0,0' && handle.at !== undefined
					? snapPoints(
							props.document.root.value,
							changedBy(owner, handle.to(add(at, TRIAL), from))
						)
					: [],
		}
		return
	}

	// What is reached for is what is drawn, however far in, and it stays where it is.
	if (props.byPoints) {
		if (hit !== null) return
		// A point of what is not selected yet is chosen as that is selected, with one click.
		const peek = peekAt(x, y)
		const point = peek?.index == null ? undefined : peek.handles[peek.index]
		const part = point && partOf(point.handle)
		if (peek && point && part !== undefined) {
			chosenOnSelect = chosenKey(point.row, part)
			// The point may be of what the shape is made from, which is then what is selected.
			emit('select', adding ? [...new Set([...props.selected, point.row])] : [point.row])
			peeked.value = null
			return
		}
		const row = shapeAt(x, y)?.row
		if (row !== undefined) {
			// All that its points are of, as far in as they are, or itself if it has none.
			const of = pointRowsOf(row)
			const rows = of.length > 0 ? of : [row]
			if (rows.join() !== taken.value.join()) emit('select', adding ? [...new Set([...props.selected, ...rows])] : [...rows])
			return
		}
	}
	// What was pressed is what the handle is of, whatever else goes through the same place.
	const heldRow = isChoosing || isOneOfSeveral ? gripped.value!.rowOf[hit]! : (rowHeldAt(x, y) ?? rowOfBoxAt(x, y, event.shiftKey))
	const shape = heldRow === null ? null : { row: heldRow }
	if (shape !== null) {
		const already = taken.value.includes(shape.row)
		// With Shift, it is one more of what is selected, after the parts of others that are.
		const chosen = event.shiftKey
			? already
				? props.selected.filter(row => row !== shape.row && !row.startsWith(`${shape.row}/`))
				: [...props.selected, shape.row]
			: already
				? taken.value
				: [shape.row]
		if (chosen !== props.selected) emit('select', chosen)
		// What is locked is selected by a press, and stays where it is: a drag from it is a range.
		if (isRowLocked(props.document.root.value, props.document.env.value, shape.row)) {
			pressed = { kind: 'range', base: event.shiftKey ? chosen : [], last: chosen, chosen: adding ? chosenPoints.value : [] }
			range.value = { from: [x, y], to: [x, y] }
			return
		}
		const rows = rowsAbout(chosen, keptRow.value)
		// A press both selects and takes hold of what it selected.
		// A group has no place of its own, so that moving it is moving all that is drawn in it.
		const { root, env } = props.document
		const drawnRows = new Set(rows.flatMap(row => rowsPaintedBy(root.value, env.value, row)))
		// What it refers to is worked back to, as where it is, rather than changing shape: see solve.
		const moving = [...drawnRows].flatMap(row => {
			const found = gripOfRow(row)
			return found === null ? [] : [{ row, grip: found }]
		})
		pressed = {
			kind: 'move',
			row: shape.row,
			rows: moving,
			from: [x, y],
			...(() => {
				const snaps = snapsFor(moving)
				const near = fromScreen(x, y)
				// It lines up by the place it was taken by, or by any of its places, taken by none.
				const taken = placesTakenBy(snaps.own, near, SNAP_REACH / view.value[0])
				return { ...snaps, own: taken.length > 0 ? taken : snaps.own }
			})(),
			moving: false,
			collapse: already && !event.shiftKey && rows.length > 1,
			base: props.document.root.value,
			chosen: rows,
		}
		return
	}

	const base = event.shiftKey ? taken.value : []
	if (!event.shiftKey && taken.value.length > 0) emit('select', [])
	pressed = { kind: 'range', base, last: base, chosen: adding ? chosenPoints.value : [] }
	range.value = { from: [x, y], to: [x, y] }
}

/** With a copy of how what is drawn is painted, in the row just drawn as `name`. */
const painted = (root: Program, name: string): Program =>
	props.attributes
		? withPaintDrawn(root, props.document.env.value, name, props.attributes.paint)
		: root

const paintedLine = (root: Program, name: string, filled: boolean): Program =>
	props.attributes
		? withPaintDrawn(root, props.document.env.value, name, paintOfLine(props.attributes.paint, filled))
		: root

/** What it comes to, as far as it has got, and it is what is selected, whatever that is. */
function writePen(closed: boolean): void {
	if (pen === null) return
	showPenPulled(closed)
	const { ast, name } = penned(pen.base, props.document.env.value, pen.anchors, closed)
	props.document.setRoot(paintedLine(ast, name, closed))
	pen.wrote = props.document.root.value
	if (name !== pen.name) emit('select', [`binding:${name}`])
	pen.name = name
}

/** How the last anchor a pen has put down is pulled, to be seen, unless it has come back around. */
function showPenPulled(closed: boolean): void {
	const last = pen?.anchors.at(-1)
	penPulled.value =
		!closed && last?.out !== undefined
			? { at: last.at, out: last.out, ...(last.into === undefined ? {} : { into: last.into }) }
			: null
}

/** How a handle is being dragged, for what is being drawn to follow it as it would be let go of. */
let handleHow: HandleDrag | undefined

/**
 * What a pen is drawing is what the program has, whatever else has changed it in the meantime:
 * an anchor or a control taken hold of, a step gone back, something typed in the inspector. The
 * pen writes all it has drawn again with each anchor, from what there was before it began, so
 * it takes what is there now to go on from: or what was changed would be as it was again.
 */
function followPen(): void {
	if (pen === null || pen.wrote === null) return
	const { root, env } = props.document
	if (root.value === pen.wrote) return
	const name = isProgram(root.value) ? penRowIn(pen.base, root.value, pen.name) : null
	const found = name === null ? null : pathOfRow(root.value, env.value, `binding:${name}`)
	if (name === null || found === null) {
		// What it drew is gone, and so there is nothing to go on drawing.
		penPulled.value = null
		penLine.value = null
		drawingOnto.value = null
		pen = null
		return
	}
	pen.base = withoutBinding(root.value, name)
	pen.anchors = anchorsAlong(pen.anchors, found.path, handleHow)
	pen.wrote = root.value
	if (name !== pen.name) emit('select', [`binding:${name}`])
	pen.name = name
	showPenPulled(found.path.curves[0]?.closed === true)
}

/**
 * What a brush goes on from is the program as it is, but for what the brush drew: so what else
 * has been changed in the middle of it, as a handle of something that is selected is, stays so
 * when the brush writes what it draws again.
 */
function followBrush(): void {
	if (brush === null) return
	const root = props.document.root.value
	if (root === brush.wrote) return
	const base = isProgram(root) ? baseFollowing(brush.base, brush.wrote, root) : null
	if (base === null) {
		// What it drew is gone, and so there is nothing to go on drawing.
		drawingOnto.value = null
		brush = null
		brushGuides.value = null
		snapMark.value = null
		props.document.release()
		return
	}
	brush.base = base
	brush.wrote = root
}

// Before anything is drawn again, and whatever it was that changed the program.
watch(
	() => props.document.root.value,
	() => {
		followPen()
		followBrush()
	}
)

const closesPen = (x: number, y: number): boolean => {
	const first = pen?.anchors[0]
	if (first === undefined || pen!.anchors.length < 2) return false
	const [hx, hy] = toScreen(first.at, view.value)
	return Math.hypot(hx - x, hy - y) <= HANDLE_REACH
}

/** What a pen would do here to what is selected, rather than drawing something new. */
function modulationHere(x: number, y: number): (Modulation & { readonly row: string }) | null {
	if (pen !== null || extending !== null) return null
	const { root, env } = props.document
	const at = fromScreen(x, y)
	const reach_ = SNAP_REACH / view.value[0]
	const [row, other] = taken.value
	const here = row === undefined || other !== undefined ? null : modulationAt(root.value, env.value, row, at, reach_)
	if (here !== null) return { ...here, row: row! }
	// An end of anything open, selected or not, is where a pen goes on from, as a curve's is.
	const open = openEndAt(x, y, row)
	return open === null ? null : { kind: 'continue', end: open.end, at: open.at, row: open.row }
}

/**
 * The open end of a row near a place on screen, the row `first` before any other, and never
 * one in `except`. Only what has an open end near, by what is drawn of it, is asked, there
 * being much to ask of each.
 */
function openEndAt(
	x: number,
	y: number,
	first?: string,
	except: readonly string[] = []
): { row: string; end: 'start' | 'end'; at: Vec } | null {
	const { root, env } = props.document
	const at = fromScreen(x, y)
	const reach_ = SNAP_REACH / view.value[0]
	const nearEnd = ({ row, draw, value }: { row: string; draw: string; value: unknown }): boolean => {
		if (except.includes(row)) return false
		const curve = draw === 'path' ? (value as { curves?: readonly { closed: boolean; vertices: readonly { point: Vec }[] }[] } | null)?.curves?.[0] : undefined
		if (curve === undefined || curve.closed || curve.vertices.length < 2) return false
		const ends = [curve.vertices[0]!.point, curve.vertices.at(-1)!.point]
		return ends.some(([ex, ey]) => Math.hypot(ex - at[0], ey - at[1]) <= reach_)
	}
	const near = scene.value.filter(nearEnd).map(({ row }) => row).reverse()
	for (const shape of [...(first !== undefined && near.includes(first) ? [first] : []), ...near]) {
		const end = penEndAt(root.value, env.value, shape, at, reach_)
		if (end !== null) return { row: shape, ...end }
	}
	return null
}

/**
 * What the pen has drawn, gone on into the open end of `row` it was taken up to: before its start,
 * in the order it was drawn, or after its end, the other way round, as one path. That is it done.
 */
function joinPen({ row, end }: { row: string; end: 'start' | 'end' }): void {
	if (pen === null) return
	const anchors = pen.anchors
	const inOf = ({ at, out, into }: Anchor): Vec | undefined => into ?? (out && [at[0] * 2 - out[0], at[1] * 2 - out[1]])
	// Its own handles, as it was drawn, but where it is open, which goes nowhere.
	const added: PathAnchor[] = anchors.map((anchor, i) => {
		const [into, out] = [inOf(anchor), anchor.out]
		const forward = { at: anchor.at, ...(i === 0 || into === undefined ? {} : { in: into }), ...(out === undefined ? {} : { out }) }
		if (end === 'start') return forward
		// Going the other way, what came in goes out, and what went out comes in.
		return { at: anchor.at, ...(i === 0 || into === undefined ? {} : { out: into }), ...(out === undefined ? {} : { in: out }) }
	})
	const next = withAnchorsJoined(pen.base, props.document.env.value, row, end, end === 'start' ? added : [...added].reverse(), pointerStep())
	if (next === null || !isProgram(next.ast)) return
	props.document.setRoot(next.ast)
	emit('select', [next.row])
	penPulled.value = null
	drawingOnto.value = null
	pen = null
	penLine.value = null
}

const MODULATION_LABEL: Readonly<Record<Modulation['kind'], string>> = {
	insert: 'add point',
	remove: 'remove point',
	continue: 'continue',
}

/** The row a pen is going on from one end of. */
let extending: { row: string; end: 'start' | 'end' } | null = null

function setModulated(next: { ast: AST; row: string } | null): void {
	if (next === null || !isProgram(next.ast)) return
	props.document.setRoot(next.ast)
	if (taken.value[0] !== next.row) emit('select', [next.row])
}

/** Where a pen would go, at this place on screen: on something, or lined up with itself. */
function penNext(
	x: number,
	y: number,
	even: boolean
): { at: Vec; snap: SnapPoint | null; lines: readonly (readonly [Vec, Vec])[]; lined: readonly AnchorLined[] } {
	const near = even ? null : snapAt(snapPoints(pen?.base), x, y)
	const to = roundedPlace(x, y)
	// A place is more of a place than being in line with one. A line is less of one.
	if (near !== null && near.line === undefined) return { at: near.at, snap: near, lines: [], lined: [] }
	const tolerance = props.snapping ? SNAP_REACH / view.value[0] : 0
	const guided = pen === null ? null : penGuided(pen.anchors, to, tolerance, even, pointerStep())
	if (guided !== null) return { ...guided, snap: null }
	return { at: near?.at ?? to, snap: near, lines: [], lined: [] }
}

/** What a pen shows of where it would go next, at this place on screen. */
function hoverPen(x: number, y: number, even: boolean, valueOnly: boolean): void {
	followPen()
	penPointer = [x, y]
	const closes = closesPen(x, y)
	// Taken up to an open end of something else, it would go on into that.
	const joins =
		pen !== null && pen.anchors.length > 0 && !closes
			? openEndAt(x, y, undefined, pen.name === '' ? [] : [`binding:${pen.name}`])
			: null
	const modulation =
		modulationHere(x, y) ?? (joins === null ? null : { kind: 'continue' as const, end: joins.end, at: joins.at, row: joins.row })
	cursor.value = closes || modulation !== null ? 'pointer' : 'crosshair'
	const next = closes || modulation !== null ? null : penNext(x, y, even)
	const near = next?.snap ?? null
	// What a pen goes on to write can be a path as a whole, with no place in it to refer from.
	const toPath =
		near !== null &&
		penKind([...(pen?.anchors ?? []), { at: near.at }], false) === 'path' &&
		(pen?.anchors.length ?? 0) > 0
	linking.value = near !== null && canRefer(near) && !toPath && !valueOnly ? near : null
	// Where it began is lit up as what it would close on, as much as anything it would go on to.
	snapMark.value = closes
		? closeMark(pen!.anchors[0]!.at)
		: modulation === null
			? near
			: { at: modulation.at, target: null, label: joins !== null && modulationHere(x, y) === null ? 'join' : MODULATION_LABEL[modulation.kind] }
	// Going on from an end of something, it is drawn from there, and closes on the other end of it.
	const { root, env } = props.document
	const going = extending === null ? null : endOf(root.value, env.value, extending.row, extending.end)
	const closing =
		extending === null ? null : penEndAt(root.value, env.value, extending.row, fromScreen(x, y), SNAP_REACH / view.value[0])
	const closesOther = extending !== null && closing !== null && closing.end !== extending.end ? closing.at : null
	if (extending !== null) {
		const snapped = snapAt(snapPoints(root.value, new Set([extending.row])), x, y)
		snapMark.value = closesOther !== null ? closeMark(closesOther) : snapped
		cursor.value = closesOther !== null ? 'pointer' : 'crosshair'
	}
	const last = pen?.anchors.at(-1)?.at ?? going
	// What it would close on, go on from or join is where the line goes to, as much as any snap.
	const target =
		closesOther ??
		(closes ? pen!.anchors[0]!.at : (modulation?.at ?? next?.at ?? (extending === null ? null : (snapMark.value?.at ?? null))))
	// Closing, it comes into the first as that is pulled, as the path will once it is closed.
	const into = closes ? inOf(pen!.anchors[0]!) : undefined
	penLine.value = last
		? [
				toScreen(last, view.value),
				target === null ? [x, y] : toScreen(target, view.value),
				next?.lines ?? [],
				into === undefined ? undefined : toScreen(into, view.value),
			]
		: null
}

function penDown(x: number, y: number, valueOnly: boolean, even: boolean): void {
	followPen()
	const { root, env } = props.document
	if (extending !== null) {
		const here = modulationAt(
			root.value,
			env.value,
			extending.row,
			fromScreen(x, y),
			SNAP_REACH / view.value[0]
		)
		const otherEnd = extending.end === 'end' ? 'start' : 'end'
		const reached = penEndAt(root.value, env.value, extending.row, fromScreen(x, y), SNAP_REACH / view.value[0])
		if ((here?.kind === 'continue' && here.end === otherEnd) || reached?.end === otherEnd) {
			setModulated(withAnchorsClosed(root.value, env.value, extending.row))
			extending = null
			return
		}
		const base = root.value
		const at = snapAt(snapPoints(base, new Set([extending.row])), x, y)?.at ?? fromScreen(x, y)
		const next = withAnchorAdded(base, env.value, extending.row, extending.end, at, null, pointerStep())
		if (next !== null) {
			// Pulled out from where it was put, it curves, as one does that a pen draws.
			pressed = { kind: 'extend', from: [x, y], base, row: extending.row, end: extending.end, at }
			extending = { ...extending, row: next.row }
			setModulated(next)
		}
		return
	}
	const modulation = modulationHere(x, y)
	if (modulation !== null) {
		const { row } = modulation
		if (modulation.kind === 'continue') {
			extending = { row, end: modulation.end }
			if (!taken.value.includes(row)) emit('select', [row])
		}
		else if (modulation.kind === 'remove') {
			setModulated(withPointRemoved(root.value, env.value, row, modulation.index))
		} else {
			setModulated(
				withPointInserted(root.value, env.value, row, modulation.index, modulation.at, pointerStep())
			)
		}
		snapMark.value = null
		return
	}
	// Taken up to an open end of something else, it goes on into that, as one.
	if (pen !== null && pen.anchors.length > 0) {
		const open = openEndAt(x, y, undefined, pen.name === '' ? [] : [`binding:${pen.name}`])
		if (open !== null) {
			joinPen(open)
			return
		}
	}
	if (closesPen(x, y)) {
		// Closed as it is, until it is let go of, for how it comes back to be pulled.
		writePen(true)
		penLine.value = null
		pressed = { kind: 'closing', from: [x, y], first: pen!.anchors[0]! }
		return
	}
	if (pen === null) {
		const base = props.document.root.value
		pen = { base, name: '', anchors: [], wrote: null }
	}
	const { at, snap, lined } = penNext(x, y, even)
	if (pen.anchors.length === 0) beginOnto(at)
	pen.anchors = [
		...pen.anchors,
		{
			at,
			...(snap !== null && !valueOnly ? { snap } : {}),
			...(snap === null && !valueOnly && lined.length > 0 ? { lined } : {}),
		},
	]
	writePen(false)
	// From here on it is the curve, until the pointer is let go of.
	penLine.value = null
	pressed = { kind: 'pen', from: [x, y] }
}

/** How a path comes back to where it started, pulled to a place, and it is closed as that. */
function pullClosing(x: number, y: number, broken: boolean, uneven: boolean, even: boolean): void {
	if (pen === null || pressed?.kind !== 'closing') return
	const first = closingPulled(pressed.first, roundedPlace(x, y), { broken, uneven, even })
	pen.anchors = [first, ...pen.anchors.slice(1)]
	writePen(true)
	const { at, out = at, into = at } = first
	penPulled.value = { at, out, into }
}

/** The anchor a pen has got to, pulled to a place: broken with Option, uneven with Command, by even angles with Shift. */
function pullPen(x: number, y: number, broken: boolean, uneven: boolean, even: boolean): void {
	if (pen === null) return
	const anchor = pen.anchors.at(-1)!
	const { into: _into, ...rest } = anchor
	const pulled = roundedPlace(x, y)
	const step = pointerStep()
	const out: Vec = even
		? (evenlyFrom(anchor.at, pulled).map(n => roundedTo(n, step)) as unknown as Vec)
		: pulled
	evenLine.value = even ? [toScreen(anchor.at, view.value), toScreen(out, view.value)] : null
	const was = anchor.out
	const before = was === undefined ? anchor.at : (anchor.into ?? ([anchor.at[0] * 2 - was[0], anchor.at[1] * 2 - was[1]] as Vec))
	const into = broken
		? before
		: uneven && was !== undefined
			? otherControl(anchor.at, out, before, was, { smooth: true })
			: null
	pen.anchors = [...pen.anchors.slice(0, -1), { ...rest, out, ...(into === null ? {} : { into }) }]
	writePen(false)
}

const pencilSmoothness = (): number => (props.attributes?.shape ?? SHAPE_ATTRIBUTES).smoothness
const pencilTolerance = (): number => pencilSmoothness() / view.value[0]

const writePencilled = (next: { ast: Program; name: string } | null): void =>
	props.document.setRoot(
		next === null
			? pencilBase!
			: paintedLine(next.ast, next.name, props.attributes?.shape.pencilFill ?? false)
	)

/** What the stroke comes to, as far as it has got, as it will be drawn: it is there from the first. */
function writePencil(stroke: readonly Vec[], tip?: Vec): void {
	if (pencilBase === null || stroke.length < 2) return
	pencilFit = fitFurther(
		pencilFit,
		stroke,
		pencilTolerance(),
		Math.max(PENCIL_LONGEST, pencilSmoothness() * PENCIL_LONGEST_PER_SMOOTHNESS) / view.value[0]
	)
	writePencilled(pencilledAs(pencilBase, pathOfFit(pencilFit, stroke, tip)))
}

/** That is the stroke, as a curve, which is left unselected for there to be another. */
function finishPencil(end: SnapPoint | null): void {
	const was = pencilStroke.value
	if (was !== null && pencilBase !== null) {
		// It goes all the way to where it was let go of, which what steadied it had not caught up with.
		const last = end?.at ?? pencilTip
		const stroke = last === null ? was : [...was, last]
		// Only coming back to where it began is more than going on from what has settled.
		if (pencilCloses(stroke, SNAP_REACH / view.value[0])) {
			writePencilled(pencilled(pencilBase, stroke, pencilTolerance(), SNAP_REACH / view.value[0]))
		} else {
			writePencil(stroke)
		}
	}
	const drew = was !== null && props.document.root.value !== pencilBase
	if (drew && was[0] !== undefined && isProgram(pencilBase)) {
		const added = layersOf(props.document.root.value as Program).find(name => !layersOf(pencilBase as Program).includes(name))
		if (added !== undefined) ontoBoardAt(`binding:${added}`, was[0])
	}
	drawingOnto.value = null
	pencilStroke.value = null
	pencilBase = null
	props.document.release()
	if (drew) emit('select', [])
}

const brushContext = (): BrushContext => ({
	paint: props.attributes?.paint ?? NO_PAINT,
	shape: props.attributes?.shape ?? SHAPE_ATTRIBUTES,
	zoom: view.value[0],
})

/** What the brush comes to, as far as it has got, with what there is to go by. */
function writeBrush(final: boolean): void {
	followBrush()
	if (brush === null) return
	const { def, state, base } = brush
	props.document.setRoot(brushed(base, props.document.env.value, def, state, brushContext(), final))
	brush.wrote = props.document.root.value
	brushGuides.value = final ? null : def.guides(state, brushContext())
}

/** The tools the program has of its own, which are used as brushes are. */
const programTools = computed(() => {
	const root = props.document.root.value
	return isProgram(root) ? toolsOfProgram(root, props.document.env.value) : []
})
/** What a tool draws with, if it is one that is pressed, perhaps more than once, and let go of: a brush, or a tool of the program's. */
function brushFor(tool: unknown): Brush | null {
	if (isBrush(tool)) return BRUSHES[tool] as Brush
	if (!isProgramTool(tool)) return null
	const found = programTools.value.find(({ name }) => name === tool)
	return found === undefined ? null : programBrush(found.fn, found.use)
}

function pressBrush(def: Brush, x: number, y: number): void {
	if (brush === null) {
		const base = props.document.root.value
		// All of it, over however many presses, undoes as one. Its seed is chosen here, as an edit
		// is, and is only a number in the program from then on.
		props.document.hold()
		const at = fromScreen(x, y)
		brush = { def, base, state: def.start(Math.floor(Math.random() * BRUSH_SEEDS)), at, wrote: base }
		beginOnto(at)
	}
	brush.state = brush.def.press(brush.state, fromScreen(x, y), brushContext())
	pressed = { kind: 'brush' }
	writeBrush(false)
}

/** How far a press goes and is still a click. */
const CLICK_REACH = 3

/**
 * The artboard is as far as it was drawn, or as large as Tool Options says where it was only
 * clicked, and takes in what is wholly within it of what is not on another.
 */
function finishArtboard({ base, name, at, moved }: { base: Program; name: string; at: Vec; moved: boolean }): void {
	const { env } = props.document
	const shape = props.attributes?.shape ?? SHAPE_ATTRIBUTES
	if (!moved) {
		const [x, y] = fromScreen(at[0], at[1])
		const step = pointerStep()
		const origin: Vec = [roundedTo(x, step), roundedTo(y, step)]
		props.document.setRoot(withArtboardAdded(base, name, origin, sizeOf(presetNamed(shape.artboardPreset), shape.artboardLandscape)))
	}
	const root = props.document.root.value
	const row = `binding:${name}`
	const loose = canvasLayersOf(root, env.value).filter(other => other !== row)
	const takenIn = withLayersTakenIn(root, env.value, loose, row)
	if (isProgram(takenIn)) props.document.setRoot(takenIn)
	props.document.release()
	emit('select', [row])
}

/** The numbers of a guide being put down, to say beside the pointer and to type in once it is let go of, where dimensions are shown. */
function holdGuide(row: string, kind: GuideKind, at: Vec): void {
	if (!props.dimensions) return
	const { dimensions, first } = guideDimensions(props.document.root.value, props.document.env.value, row, kind)
	hold(row, dimensions, at, first, null, true)
}

/** The guide is the line it was dragged out to, or the point where it was only clicked, on the artboard it was begun on. */
function finishGuide(
	{ base, from, valueOnly, row, guide = 'point', axis, before = [] }: { base: Program; from: GuideEnd; valueOnly: boolean; row: string | null; guide?: GuideKind; axis?: RulerAxis; before?: readonly string[] },
	[x, y]: Vec,
	onCanvas: boolean
): void {
	// Out of a ruler, it is only there once it is let go of off of one: back onto one, it is put back.
	if (axis !== undefined) {
		const back = row === null || (onCanvas && props.rulers != null && rulerAt(x, y, props.rulers) !== null)
		if (back) {
			props.document.rewind(base)
			props.document.release()
			held.value = null
			if (row !== null) emit('select', before)
			return
		}
	}
	let drawn = row
	if (drawn === null) {
		const put = guideDrawn(base, props.document.env.value, from, null, { step: pointerStep(), valueOnly })
		props.document.setRoot(put.ast)
		drawn = put.row
	}
	const onto = axis === undefined ? ontoBoardAt(drawn, from.at) : drawn
	props.document.release()
	// Its numbers are those of the row it is now, which going onto an artboard changes.
	holdGuide(onto, guide, [x, y])
	emit('select', [onto])
}

/**
 * The artboard that what is begun at `at` goes onto: the one that is there, or else the one that
 * is being worked on, wherever that is, so that what is begun off it is on it all the same.
 */
function boardToDrawOnto(at: Vec, except: readonly string[] = []): string | null {
	const { root, env } = props.document
	const there = boardAt(root.value, env.value, at, except)?.row
	if (there !== undefined) return there
	const active = activeBoard.value
	const isThere = active !== null && isArtboardRow(root.value, env.value, active)
	return isThere && !except.some(row => active === row || active.startsWith(`${row}/`)) ? active : null
}

/** Says, while drawing, which artboard what is begun at `at` will go onto, which is then the one worked on. */
function beginOnto(at: Vec): void {
	drawingOnto.value = boardToDrawOnto(at)
	drawnBefore = new Set(layersOf(props.document.root.value as Program))
	if (drawingOnto.value !== null) activeBoard.value = drawingOnto.value
}

/** What was just drawn at `row`, on the artboard `at` is on, staying where it is. Its row then. */
function ontoBoardAt(row: string, at: Vec): string {
	drawingOnto.value = null
	const { root, env } = props.document
	const board = boardToDrawOnto(at, [row])
	if (board === null) return row
	const moved = withLayerOnto(root.value, env.value, row, board)
	if (moved === null || !isProgram(moved.ast)) return row
	props.document.setRoot(moved.ast)
	return moved.row
}

/** That is all of it, with nothing left following the pointer, or else it never was. */
function finishBrush(): void {
	if (brush === null) return
	writeBrush(true)
	// What it drew may be gone, and the brush with it.
	if (brush === null) return
	const { base, def, at } = brush
	const drew = props.document.root.value !== base
	if (!drew) props.document.rewind(base)
	// All it drew goes on the artboard it was begun on, a stroke of several rows and all.
	let selected = `binding:${nameOfKind(base, def.kind)}`
	if (drew) {
		const added = layersOf(props.document.root.value as Program).filter(name => !layersOf(base).includes(name))
		for (const name of added) {
			const moved = ontoBoardAt(`binding:${name}`, at)
			if (`binding:${name}` === selected) selected = moved
		}
	}
	drawingOnto.value = null
	brush = null
	brushGuides.value = null
	// What it closed on is no longer something to go to.
	snapMark.value = null
	props.document.release()
	emit('select', drew && def.selectedAfter ? [selected] : [])
}

/** The path the pen has drawn goes on the artboard it was begun on, now that it is done. */
function penOntoBoard(): void {
	if (pen === null || pen.name === '' || pen.anchors.length < 2) return
	const row = `binding:${pen.name}`
	const moved = ontoBoardAt(row, pen.anchors[0]!.at)
	if (moved !== row) emit('select', [moved])
}

/** That is the path, as far as it went. With only one place, it is no path at all. */
function finishPen(): void {
	penPulled.value = null
	extending = null
	if (pen !== null && pen.anchors.length < 2) {
		props.document.setRoot(pen.base)
		emit('select', [])
	} else {
		penOntoBoard()
	}
	drawingOnto.value = null
	pen = null
	penLine.value = null
}

watch(() => props.drawing, finishPen)
watch(
	() => props.drawing,
	() => {
		finishBrush()
		brushPointer.value = null
	}
)
// Going off to something else in the middle of a stroke is leaving it undrawn.
watch(
	() => props.drawing,
	() => {
		if (pressed?.kind !== 'pencil') return
		pressed = null
		pencilStroke.value = null
		if (pencilBase !== null) props.document.rewind(pencilBase)
		pencilBase = null
		props.document.release()
	}
)

// Before it is what it means to a row in the tree.
useEventListener(
	window,
	'keydown',
	(event: KeyboardEvent) => {
		// ESC is the end of what a brush draws, as far as it went, as Enter is.
		const ends = event.key === 'Enter' ? pen !== null || extending !== null || brush !== null : event.key === 'Escape' && brush !== null
		if (!ends || typing(event)) return
		event.stopPropagation()
		event.preventDefault()
		if (event.key === 'Enter') finishPen()
		finishBrush()
	},
	{ capture: true }
)

/** Of those of `kind` that are of `row`, the handle nearest to `to`, or as it was if there are none. */
/** Where a handle like `handle` ends up in `ast`, it having been pulled to `to`: the nearest of its kind there. */
function landedAt(ast: AST | null, row: string, handle: Handle, to: Vec): Vec | null {
	if (ast === null) return null
	let nearest: Vec | null = null
	for (const { kind, name, at } of gripAt(ast, props.document.env.value, row)?.handles ?? []) {
		if (kind !== handle.kind || name !== handle.name || at === undefined) continue
		if (nearest === null || Math.hypot(at[0] - to[0], at[1] - to[1]) < Math.hypot(nearest[0] - to[0], nearest[1] - to[1])) nearest = at
	}
	return nearest
}

function nearestHandleOf(row: string, kind: Handle['kind'], to: Vec): number | null {
	let nearest = draggedHandle.value
	let distance = Infinity
	for (const [i, { kind: other, at }] of grip.value?.handles.entries() ?? []) {
		if (gripped.value?.rowOf[i] !== row || other !== kind || at === undefined) continue
		const away = Math.hypot(at[0] - to[0], at[1] - to[1])
		if (away < distance) [nearest, distance] = [i, away]
	}
	return nearest
}

/** The handle being dragged, to where the pointer has got, with CMD (or CTRL) `held` or not. */
function dragHandle(symmetric: boolean, held: boolean, even: boolean): void {
	if (pressed?.kind !== 'handle' || pressed.at === null) return
	handleHow = { symmetric, smooth: held }
	const valueOnly = valueOnlyBy(held)
	const { row, handle, mat, from, offset, at, base, points, together, siblings } = pressed
	const [px, py] = fromScreen(at[0], at[1], mat)
	const wanted: Vec = [px + offset[0], py + offset[1]]
	// Lined up with where it goes by, or with the other places of what it is a place of, it refers to
	// that for it, as it does to a place it is put on.
	// Only with what of them is in view, as with anything else there is to snap to.
	const isSeen = (by: Vec): boolean => {
		const [sx, sy] = toScreen(by, mat)
		return sx >= 0 && sx <= size.value[0] && sy >= 0 && sy <= size.value[1]
	}
	const linesUpWith = [...(handle.linesUpWith === undefined ? [] : [handle.linesUpWith]), ...siblings].filter(isSeen).map(by => ({
		at: by,
		code: valueOnly ? null : placeOnRow(base, props.document.env.value, row, by),
	}))
	const found = snapNear(
		[
			...points,
			...linesUpWith.flatMap(by => axesThrough(by.at, wanted, by.code)),
			// Where going across from one meets going down from another, which refers to both.
			...linesUpWith.flatMap(across =>
				linesUpWith.filter(down => down !== across && down.at[0] !== across.at[0] && down.at[1] !== across.at[1]).map(down => axesCrossing(across, down))
			),
		],
		wanted
	)

	const finest = handle.fine ? pointerStep() / FINE_BY : pointerStep()
	const pulled = (target: Vec) => {
		// Across, up and down or at 45 degrees from where it was, with SHIFT, as a control has already.
		const pulledTo = even && partOf(handle) !== undefined ? evenFrom(handle.at ?? from, target) : target
		const changes = together
			? together.flatMap(({ row: of, handle: other, parts }) => {
					// How far it has gone from where it was, as each goes from where it is.
					const delta = sub(pulledTo, handle.at ?? from)
					const was = other.at ?? from
					return other.to(add(was, delta), was, { moving: parts }).map(change => ({ ...change, row: of }))
				})
			: handle.to(pulledTo, from, { symmetric, even, smooth: held })
		const rounded = roundedChanges(changes, finest)
		const next = apply(row, rounded, base)
		// As about its middle, without OPT, where that changes fewer of the numbers written: as what
		// is written to be about its middle already is, which keeping a side where it was would undo.
		if (together || symmetric || next.ast === null) return { pulledTo, rounded, next }
		const aboutMiddle = roundedChanges(handle.to(pulledTo, from, { symmetric: true, even, smooth: held }), finest)
		const instead = apply(row, aboutMiddle, base)
		return instead.ast !== null && numbersChanged(base, instead.ast) < numbersChanged(base, next.ast)
			? { pulledTo, rounded: aboutMiddle, next: instead }
			: { pulledTo, rounded, next }
	}
	// What can only go one way does not get to what it snapped to, unless that is along its way:
	// and then it goes to where its way meets the line it snapped to, or else it does not snap.
	let snap = found
	let attempt = pulled(found?.at ?? wanted)
	if (found !== null && !together) {
		const off = (at: Vec | null): boolean => at === null || Math.hypot(at[0] - snap!.at[0], at[1] - snap!.at[1]) > SNAP_MISS / view.value[0]
		let landed = landedAt(attempt.next.ast, row, handle, attempt.pulledTo)
		const met = landed !== null && off(landed) ? alongSnapped(found, landed, SNAP_REACH / view.value[0]) : null
		const onLine = met !== null && (met.beyond !== true || props.snappingBeyond || found.goesOn === true) ? met : null
		if (onLine !== null) {
			snap = onLine
			attempt = pulled(onLine.at)
			landed = landedAt(attempt.next.ast, row, handle, attempt.pulledTo)
		}
		if (off(landed)) {
			snap = null
			attempt = pulled(wanted)
		}
	}
	snapMark.value = snap
	const { pulledTo, rounded, next } = attempt
	if (handle.turnOf) boxTurn.value = pressed.boxTurn + handle.turnOf(snap?.at ?? wanted, { even })
	const { place } = handle
	let link: SnapPoint | null = null
	if (next.ast !== null && snap !== null && !valueOnly && !symmetric && !handle.constrained) {
		// Where it is is said by an argument of its own, or worked out from what it changed, as a corner is.
		const referring =
			isArgumentPlace(place)
				? linked(next.ast, props.document.env.value, row, place, snap)
				: pulledOnto(next.ast, base, props.document.env.value, row, handle, snap)
		if (referring !== null) next.ast = referring
		link = referring === null ? null : snap
	}
	// Places in a box squashed flat are lined up, and referring to the one that stayed, they stay so.
	// So are the points chosen with the tool that goes by them, each by its handle.
	if (next.ast !== null && handle.name === 'box' && handle.across === true && !valueOnly) {
		const env = props.document.env.value
		const aligned =
			props.byPoints && partsChosen.value.length > 0
				? alignedPartsByReference(next.ast, base, env, partsChosen.value)
				: alignedByReference(next.ast, base, env, props.selected)
		if (aligned !== null) next.ast = aligned
	}
	linking.value = link
	commit(next)
	const isSide = handle.name === 'box' && handle.grip === true
	// Whoever's it is, as what a corner is about is where it goes, even of what says its size.
	const isBoxCorner = handle.corner === true && handle.at !== undefined
	// A side or a corner of a box taken past the other is the other one now, wherever it has been
	// let go. Any other handle stays the one taken hold of, however near the pointer comes to another.
	if (isSide || isBoxCorner) draggedHandle.value = nearestHandleOf(row, handle.kind, snap?.at ?? wanted)
	const now = draggedHandle.value === null ? undefined : grip.value?.handles[draggedHandle.value]?.at
	const pivot = symmetric ? (handle.middle ?? handle.pivot) : handle.pivot
	evenLine.value = even && pivot !== undefined && now !== undefined ? [toScreen(pivot), toScreen(now)] : null
	const numbers =
		props.dimensions && next.ast !== null && !handle.across && !pressed.together && !isSide && !isBoxCorner
			? dimensionsHeld(next.ast, props.document.env.value, row, handle, rounded, base, snap?.at ?? wanted, {
					symmetric,
				})
			: []
	// With nothing written for it to say, it is the box that has numbers.
	const measured: Measured | null =
		!props.dimensions || next.ast === null || numbers.length > 0
			? null
			: props.byPoints
				? partsChosen.value.length > 0 ? { parts: partsChosen.value } : null
				: { rows: taken.value }
	if (measured !== null) {
		const wasBox = isBoxCorner ? boxMeasured(base, props.document.env.value, measured) : null
		const cornerPulled: Vec | null =
			wasBox && handle.at
				? [Math.abs(handle.at[0] - wasBox[1][0]) < Math.abs(handle.at[0] - wasBox[0][0]) ? 1 : 0, Math.abs(handle.at[1] - wasBox[1][1]) < Math.abs(handle.at[1] - wasBox[0][1]) ? 1 : 0]
				: null
		holdMeasured(measured, row, at, base, isSide ? 'side' : cornerPulled)
	}
	else hold(row, numbers, at, 0, saysOutside(handle) ? handle.kind : null)
	// Exact numbers are for when they have been asked for.
	readout.value =
		!props.dimensions || next.ast === null || numbers.length > 0 || handle.across || pressed.together || measured !== null
			? null
			: {
					at,
					lines: readoutOf(next.ast, props.document.env.value, row, rounded, base),
					fallback: handle.name ?? '',
					place: snap?.at ?? wanted,
				}
}

/** How the circle tool draws, as its options say. */
const ellipseMode = (): EllipseMode => props.attributes?.shape.ellipseMode ?? 'box'
/** Whether a circle is drawn through places clicked, one at a time, rather than dragged out. */
const drawsThrough = (): boolean => props.drawing === 'ellipse' && ellipseMode() === 'threePoints'

/** A circle being drawn through places clicked, until there are three, and what it is drawn on. */
let circling: { base: Program; name: string; places: readonly PlaceDrawn[] } | null = null

/** The place a circle would go through, here on screen: on something, if it is near. */
function circleAt(x: number, y: number, valueOnly: boolean): PlaceDrawn {
	const snap = snapAt(snapPoints(circling?.base), x, y)
	return { at: snap?.at ?? roundedPlace(x, y), snap: valueOnly ? null : snap }
}

/** The circle through the places so far, and `next` too: through two as either end of it, until there is a third. */
function writeCircling(next: PlaceDrawn | null): void {
	if (circling === null) return
	const places = next === null ? circling.places : [...circling.places, next]
	if (places.length < 2) {
		props.document.setRoot(circling.base)
		return
	}
	const drawnNow = drawnThrough(circling.base, props.document.env.value, circling.name, places.slice(0, 3), pointerStep())
	props.document.setRoot(painted(drawnNow, circling.name))
}

/** One more place for the circle to go through, and with the third, that is the circle, as one step to undo. */
function circleDown(x: number, y: number, valueOnly: boolean): void {
	if (circling === null) {
		const base = props.document.root.value
		props.document.hold()
		circling = { base, name: nameOfKind(base, 'circle'), places: [] }
	}
	circling.places = [...circling.places, circleAt(x, y, valueOnly)]
	writeCircling(null)
	if (circling.places.length < 3) return
	emit('select', [`binding:${circling.name}`])
	circling = null
	props.document.release()
}

/** Leaving a circle that is not through three places yet undrawn. */
function cancelCircling(): void {
	if (circling === null) return
	props.document.setRoot(circling.base)
	circling = null
	props.document.release()
}
watch([() => props.drawing, ellipseMode], cancelCircling)
useEventListener(window, 'keydown', (event: KeyboardEvent) => {
	if (event.key === 'Escape' && circling !== null) cancelCircling()
})

/**
 * A capsule whose ends have been dragged out, which is as wide as reaches the pointer until the next
 * click: the program with it as it was let go, and where it was begun, for the artboard it goes on.
 */
let widening: { row: string; from: Program; begun: Vec } | null = null

/** The capsule as wide as reaches here on screen: on something, if it is near. */
function widenTo(x: number, y: number): void {
	if (widening === null) return
	const snap = snapAt(snapPoints(widening.from, new Set([widening.row])), x, y)
	snapMark.value = snap
	const next = capsuleReaching(widening.from, props.document.env.value, widening.row, snap?.at ?? roundedPlace(x, y), pointerStep())
	if (next !== null && isProgram(next)) props.document.setRoot(next)
}

/** That is how wide it is: as it is now, or as it was let go, if that is not to be kept. */
function finishWidening(keeping: boolean): void {
	if (widening === null) return
	const { row, from, begun } = widening
	widening = null
	snapMark.value = null
	if (!keeping) props.document.setRoot(from)
	// It goes on the artboard it was begun on, as one step to undo with the rest.
	const onto = ontoBoardAt(row, begun)
	props.document.release()
	if (onto !== row) emit('select', [onto])
}
watch(() => props.drawing, () => finishWidening(false))
useEventListener(window, 'keydown', (event: KeyboardEvent) => {
	if (event.key === 'Escape' && widening !== null) finishWidening(false)
})

/** The shape being drawn, as far as the pointer has got, and as even as asked. */
function drawPressed(even: boolean, valueOnly: boolean, fromCenter: boolean): void {
	if (pressed?.kind !== 'draw') return
	const [fromX, fromY] = pressed.at
	const [x, y] = pressed.to
	// What goes through two places is a circle, whatever is held.
	const byDiameter = pressed.tool === 'ellipse' && ellipseMode() === 'diameter'
	// It is named for what it is, which can change as it is drawn.
	const name = byDiameter ? nameOfKind(pressed.base, 'circle') : nameFor(pressed.base, pressed.tool, even)
	const end = snapAt(pressed.points, x, y)
	snapMark.value = end
	linking.value = null
	const to = end?.at ?? fromScreen(x, y)
	const { base, tool, snap } = pressed
	const { env } = props.document
	const start = snap?.at ?? fromScreen(fromX, fromY)
	evenLine.value =
		even && facesWhenDrawn(tool)
			? [toScreen(start, view.value), toScreen(evenlyFrom(start, to), view.value)]
			: null
	const shape = props.attributes?.shape
	// A box drawn back up or left goes from what it ends on that way, as it would drawn forwards.
	const ordered =
		(tool === 'rect' || tool === 'roundRect') && !even && !fromCenter && !valueOnly && (snap !== null || end !== null)
			? cornersInOrder({ at: start, snap }, { at: to, snap: end })
			: null
	const reordered = ordered !== null && (ordered.from.snap !== snap || ordered.to.snap !== end)
	const begun = !reordered
		? null
		: ordered.from.snap === null
			? drawn(base, name, tool, ordered.from.at, ordered.to.at, false, pointerStep(), false, false, shape)
			: drawnFrom(base, env.value, name, tool, ordered.from.snap, ordered.to.at, false, pointerStep(), false, shape)
	// Command has it only be the same value, for now, rather than refer to that.
	const started = begun !== null
		? begun
		: byDiameter
		? drawnThrough(base, env.value, name, [{ at: start, snap: valueOnly ? null : snap }, { at: to, snap: valueOnly ? null : end }], pointerStep())
		: snap === null || valueOnly
			? drawn(base, name, tool, snap?.at ?? fromScreen(fromX, fromY), to, even, pointerStep(), false, fromCenter, shape)
			: drawnFrom(base, env.value, name, tool, snap, to, even, pointerStep(), fromCenter, shape)
	// What it is drawn to, it is drawn to as much as from what it starts at.
	// Its numbers are rounded to the step, which can leave its corner a little short of what it was
	// drawn to, and no further than the step each way.
	const ending = reordered ? ordered.to.snap : end
	const ended = ending === null || valueOnly || byDiameter ? null : drawnOnto(started, env.value, `binding:${name}`, ending, pointerStep() * 1.5)
	// The mark says that it refers to what it was drawn to, when it does, as a handle's does.
	linking.value = isProgram(ended) ? end : null
	props.document.setRoot(painted(isProgram(ended) ? ended : started, name))
	if (name !== pressed.name) emit('select', [`binding:${name}`])
	pressed.name = name
	pressed.drawing = true
	if (props.dimensions) {
		const row = `binding:${name}`
		const { dimensions, first } = dimensionsDrawn(props.document.root.value, env.value, row)
		hold(row, dimensions, [x, y], first, null, true)
	}
}

/**
 * What is being moved goes to where the pointer is, by what is held down: Option for copies of it to
 * go instead, Shift to go by even angles, Command for what it is put on not to be referred to.
 */
function dragMove(x: number, y: number, alt: boolean, held: boolean, shift: boolean): void {
	if (pressed?.kind !== 'move') return
	const [fromX, fromY] = pressed.from
	if (!pressed.moving && Math.hypot(x - fromX, y - fromY) < MOVE_THRESHOLD) return
	// With Option, what was taken stays where it is, and copies of it go instead: held or let go
	// at any time while it is dragged, which is then of the copies or of what they are of.
	if (alt !== (pressed.copying ?? false)) pressed = alt ? copiesToMove(pressed) : withoutCopies(pressed)
	pressed.moving = true
	hovered.value = null
	const { to: snappedTo, by: snappedBy } = snappedMove(pressed.own, pressed.others, pressed.from, [x, y])
	const [toX, toY] = shift ? evenFrom(pressed.from, snappedTo) : snappedTo
	// Going by even angles is going by where it was, and not by what it was near.
	if (shift) snapMark.value = null
	// From where it was taken hold of, each time: what it is now may already refer to where
	// it was put, and working back from that would change what it refers to instead.
	let next: ReturnType<typeof apply> = {
		ast: pressed.base,
		problem: null,
	}
	let moved: { row: string; changes: readonly Change[] } | null = null
	for (const { row, grip: taken } of pressed.rows) {
		if (next.ast === null || taken.move === undefined) continue
		const mat = gripView(taken.transform)
		const [ax, ay] = fromScreen(fromX, fromY, mat)
		const [bx, by] = fromScreen(toX, toY, mat)
		const changes = roundedChanges(taken.move([bx - ax, by - ay]), pointerStep())
		next = apply(row, changes, next.ast)
		// Of several, each has numbers of its own, which are not any one thing to type.
		if (props.dimensions && pressed.rows.length === 1) moved = { row, changes }
	}
	// The place it was taken by, put on another, goes on being there: unless it is only to be as much, with Command.
	let link: SnapPoint | null = null
	if (snappedBy !== null && !shift && !valueOnlyBy(held) && next.ast !== null) {
		const { own } = snappedBy
		// A place that is only a handle says nothing of whose it is, but where it was, and what it is called.
		const [was, rowEnv] = [pressed.base, props.document.env.value]
		const row = pressed.rows.find(({ row }) =>
			canRefer(own)
				? isPlaceOf(own, row)
				: snapPointsOf(was, rowEnv, sceneOf(was, rowEnv).filter(shape => shape.row === row)).some(
						point => point.label === own.label && Math.hypot(point.at[0] - own.at[0], point.at[1] - own.at[1]) < 1e-6
					)
		)?.row
		const onto = row === undefined ? null : movedOnto(next.ast, props.document.env.value, row, snappedBy.own, snappedBy.snap)
		if (onto !== null) {
			next = { ...next, ast: onto }
			link = snappedBy.snap
		}
	}
	linking.value = link
	commit(next)
	// As what it now says, with what it was put on, for a number that refers to something to show that it does.
	const numbers = moved === null || next.ast === null ? [] : dimensionsMoved(next.ast, props.document.env.value, moved.row, moved.changes, pressed.base)
	if (moved !== null && numbers.length > 0) hold(moved.row, numbers, [x, y])
	else if (props.dimensions && next.ast !== null) holdMeasured({ rows: taken.value }, pressed.row, [x, y], pressed.base)
}

function onPointerMove(event: PointerEvent): void {
	const { offsetX: x, offsetY: y } = event
	pointerOnCanvas.value = [x, y]
	// What the pointer goes over while something is drawn or moved is more to go by from then on.
	if (pressed !== null || props.drawing) acquireUnder(x, y)
	if (pressed === null) {
		const ruler = props.rulers ? rulerAt(x, y, props.rulers) : null
		if (ruler !== null) {
			hovered.value = null
			hoveredHandle.value = null
			snapMark.value = null
			penLine.value = null
			cursor.value = ruler === 'horizontal' ? 'row-resize' : 'col-resize'
			return
		}
		const shaping = shapingHandleAt(x, y)
		if (shaping !== null) {
			hovered.value = null
			hoveredHandle.value = shaping
			snapMark.value = null
			penLine.value = null
			cursor.value = cursorOf(grip.value!.handles[shaping]!, x, y)
			return
		}
		if (props.drawing === 'pen') {
			hovered.value = null
			hoveredHandle.value = null
			hoverPen(x, y, event.shiftKey, valueOnlyBy(event.metaKey || event.ctrlKey))
			return
		}
		if (brushFor(props.drawing) !== null) {
			hovered.value = null
			hoveredHandle.value = null
			penLine.value = null
			const at = fromScreen(x, y)
			// On where it began, a press brings it back around to there: that place is lit up, as what
			// a pen closes on is, and it is shown going to it.
			const closes = brush?.def.closing?.(brush.state, at, brushContext()) ?? null
			cursor.value = closes === null ? 'crosshair' : 'pointer'
			snapMark.value = closes === null ? null : closeMark(closes)
			linking.value = null
			brushPointer.value = closes ?? at
			if (brush !== null) {
				brush.state = brush.def.move(brush.state, closes ?? at, brushContext())
				writeBrush(false)
			}
			return
		}
		if (widening !== null) {
			hovered.value = null
			hoveredHandle.value = null
			cursor.value = 'crosshair'
			widenTo(x, y)
			return
		}
		if (drawsThrough() && circling !== null) {
			hovered.value = null
			hoveredHandle.value = null
			cursor.value = 'crosshair'
			const next = circleAt(x, y, valueOnlyBy(event.metaKey || event.ctrlKey))
			snapMark.value = next.snap ?? null
			linking.value = next.snap != null && canRefer(next.snap) ? next.snap : null
			writeCircling(next)
			return
		}
		if (props.drawing === 'text') {
			// What a press would type into is shown: text that is there, or a path to set it inside of.
			const text = textRowAt(x, y)
			hovered.value = textTyping.value !== null ? null : (text ?? textBoxRowAt(x, y))
			hoveredHandle.value = null
			cursor.value = 'text'
			const near = hovered.value === null ? snapAt(snapPoints(), x, y) : null
			linking.value = null
			snapMark.value = near
			penLine.value = null
			return
		}
		if (props.drawing) {
			hovered.value = null
			hoveredHandle.value = null
			cursor.value = 'crosshair'
			const near = snapAt(snapPoints(), x, y)
			linking.value = near !== null && canRefer(near) && !valueOnlyBy(event.metaKey || event.ctrlKey) ? near : null
			snapMark.value = near
			penLine.value = null
			return
		}
		const index = handleAt(x, y)
		const shape = index === null ? rowHeldAt(x, y) : null
		hoveredHandle.value = index
		hovered.value = shape
		peeked.value = index === null ? peekAt(x, y) : null
		cursor.value = props.picking
			? 'crosshair'
			: spaceDown
			? 'grab'
			: index !== null
				? cursorOf(grip.value!.handles[index]!, x, y)
				: baseCursor.value
		return
	}
	switch (pressed.kind) {
		case 'guide': {
			const [fromX, fromY] = pressed.at
			// Only so far is still a click, which puts down a point.
			if (pressed.row === null && Math.hypot(x - fromX, y - fromY) < CLICK_REACH) break
			const near = snapAt(pressed.points, x, y)
			if (pressed.axis !== undefined) {
				const drawn = guideDrawn(pressed.base, props.document.env.value, { at: near?.at ?? fromScreen(x, y), snap: near }, null, {
					step: pointerStep(),
					valueOnly: pressed.valueOnly,
					axis: pressed.axis,
				})
				props.document.setRoot(drawn.ast)
				snapMark.value = near
				linking.value = near !== null && canRefer(near) && !pressed.valueOnly ? near : null
				if (drawn.row !== pressed.row) emit('select', [drawn.row])
				pressed.row = drawn.row
				pressed.guide = drawn.kind
				holdGuide(drawn.row, drawn.kind, [x, y])
				break
			}
			const to: GuideEnd = { at: near?.at ?? fromScreen(x, y), snap: near }
			const drawn = guideDrawn(pressed.base, props.document.env.value, pressed.from, to, {
				step: pointerStep(),
				even: event.shiftKey,
				valueOnly: pressed.valueOnly,
			})
			props.document.setRoot(drawn.ast)
			snapMark.value = drawn.kind === 'line' ? near : null
			linking.value = drawn.kind === 'line' && near !== null && canRefer(near) && !pressed.valueOnly ? near : null
			if (drawn.row !== pressed.row) emit('select', [drawn.row])
			pressed.row = drawn.row
			pressed.guide = drawn.kind
			holdGuide(drawn.row, drawn.kind, [x, y])
			break
		}
		case 'artboard': {
			const [fromX, fromY] = pressed.at
			// Only so far is still a click, which puts one down as large as Tool Options says.
			if (!pressed.moved && Math.hypot(x - fromX, y - fromY) < CLICK_REACH) break
			pressed.moved = true
			const from = fromScreen(fromX, fromY)
			let to = fromScreen(x, y)
			if (event.shiftKey) {
				const side = Math.max(Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1]))
				to = [from[0] + Math.sign(to[0] - from[0] || 1) * side, from[1] + Math.sign(to[1] - from[1] || 1) * side]
			}
			const begin: Vec = event.altKey ? [from[0] * 2 - to[0], from[1] * 2 - to[1]] : from
			props.document.setRoot(artboardDrawn(pressed.base, pressed.name, begin, to, pointerStep()))
			if (taken.value[0] !== `binding:${pressed.name}`) emit('select', [`binding:${pressed.name}`])
			break
		}
		case 'brush': {
			if (brush === null) break
			brushPointer.value = fromScreen(x, y)
			for (const sample of samplesOf(event, $canvas.value!.getBoundingClientRect())) {
				brush.state = brush.def.drag(brush.state, fromScreen(sample.at[0], sample.at[1]), brushContext())
			}
			writeBrush(false)
			break
		}
		case 'pencil': {
			const stroke = [...(pencilStroke.value ?? [])]
			for (const sample of samplesOf(event, $canvas.value!.getBoundingClientRect())) {
				pencilSteady = steadied(pencilSteady, sample.at as Vec, sample.time, pencilSmoothness())
				pencilTip = fromScreen(sample.at[0], sample.at[1])
				const at = fromScreen(pencilSteady.at[0], pencilSteady.at[1])
				const before = stroke.at(-1)
				const far = PENCIL_STEP / view.value[0]
				if (before === undefined || Math.hypot(at[0] - before[0], at[1] - before[1]) >= far) {
					stroke.push(at)
				}
			}
			pencilStroke.value = stroke
			writePencil(stroke, pencilTip ?? undefined)
			snapMark.value = snapAt(pressed.points, x, y)
			linking.value = null
			break
		}
		case 'pen': {
			const [fromX, fromY] = pressed.from
			if (pen === null || Math.hypot(x - fromX, y - fromY) < MOVE_THRESHOLD) break
			pressed.at = [x, y]
			pullPen(x, y, event.altKey, event.metaKey || event.ctrlKey, event.shiftKey)
			break
		}
		case 'extend': {
			const [fromX, fromY] = pressed.from
			if (extending === null || Math.hypot(x - fromX, y - fromY) < MOVE_THRESHOLD) break
			const { env } = props.document
			const next = withAnchorAdded(pressed.base, env.value, pressed.row, pressed.end, pressed.at, fromScreen(x, y), pointerStep())
			if (next !== null) {
				extending = { ...extending, row: next.row }
				setModulated(next)
			}
			break
		}
		case 'closing': {
			const [fromX, fromY] = pressed.from
			if (pen === null || (pressed.at === undefined && Math.hypot(x - fromX, y - fromY) < MOVE_THRESHOLD)) break
			pressed.at = [x, y]
			pullClosing(x, y, event.altKey, event.metaKey || event.ctrlKey, event.shiftKey)
			break
		}
		case 'draw': {
			const [fromX, fromY] = pressed.at
			if (!pressed.drawing && Math.hypot(x - fromX, y - fromY) < MOVE_THRESHOLD) return
			pressed.to = [x, y]
			drawPressed(event.shiftKey, valueOnlyBy(event.metaKey || event.ctrlKey), event.altKey)
			break
		}
		case 'handle': {
			pressed.at = [x, y]
			dragHandle(event.altKey, event.metaKey || event.ctrlKey, event.shiftKey)
			// It goes on showing what it did over the handle, for the pointer to be seen where it is.
			if (pressed.handle.outsideCorner) {
				// As far round as the corner has gone since it was taken, which with SHIFT, or held off
				// the corner, is not where the pointer is.
				const now = draggedHandle.value === null ? undefined : grip.value?.handles[draggedHandle.value]
				cursor.value = turnCursor(now?.outsideCorner ? cornerWay(now) + pressed.turnFrom : pointerWay(pressed.handle, x, y))
			} else cursor.value = pressed.handle.kind === 'direction' ? 'grabbing' : cursorOf(pressed.handle, x, y)
			break
		}
		case 'move': {
			// Over what would take it, as a place that asks for one does, it is being brought there and
			// not moved: it is back where it was for as long as it is over that, and goes on from there off of it.
			const taking = window.document.elementFromPoint(event.clientX, event.clientY)?.closest(TAKES_DROP) != null
			if (taking && pressed.moving) {
				const [fromX, fromY] = pressed.from
				dragMove(fromX, fromY, false, event.metaKey || event.ctrlKey, false)
				snapMark.value = null
				linking.value = null
				break
			}
			dragMove(x, y, event.altKey, event.metaKey || event.ctrlKey, event.shiftKey)
			break
		}
		case 'range': {
			const { from } = range.value!
			range.value = { from, to: [x, y] }
			const within = rowsWithin(
				scene.value.filter(({ row, draw }) => canSelect(draw) && (isolated.value === null || isWithin(row, isolated.value))),
				fromScreen(from[0], from[1]),
				fromScreen(x, y)
			)
			const { root, env } = props.document
			const { base } = pressed
			// What is locked is left out, so that a range over a background takes what is on it.
			const unlocked = (row: string): boolean => !isRowLocked(root.value, env.value, row)
			if (props.byPoints) {
				// What it goes round is the points themselves, of whatever they are of, however far in.
				const found = pointsWithin(root.value, env.value, [...new Set(within.flatMap(pointRowsOf))].filter(unlocked), fromScreen(from[0], from[1]), fromScreen(x, y))
				chosenPoints.value = [
					...new Set([...pressed.chosen, ...found.flatMap(({ row, points }) => points.map(part => chosenKey(row, part)))]),
				]
				// A card has no points, and is taken whole.
				const rows = [...new Set([...base, ...found.map(({ row }) => row), ...(selectsCards.value ? cardsInRange(from, [x, y]) : []).filter(unlocked)])]
				if (rows.join() !== pressed.last.join()) {
					pressed.last = rows
					emit('select', rows)
				}
				break
			}
			const takenWithin = within.filter(unlocked).map(row => rowTakenAt(root.value, env.value, row, base, isolated.value)).filter(unlocked)
			const rows = [...new Set([...base, ...takenWithin, ...(selectsCards.value ? cardsInRange(from, [x, y]) : []).filter(unlocked)])]
			if (rows.join() !== pressed.last.join()) {
				pressed.last = rows
				emit('select', rows)
			}
			break
		}
		case 'pan': {
			const [fromX, fromY] = pressed.from
			stopGliding()
			view.value = mat2d.mul(
				mat2d.fromTranslation([event.clientX - fromX, event.clientY - fromY]),
				view.value
			)
			pressed.from = [event.clientX, event.clientY]
		}
	}
}

useEventListener(window, 'pointerup', event => {
	// Taken by what it was let go of over, it was being brought there, and was never moved.
	if (pressed?.kind === 'move' && pressed.moving && event.defaultPrevented) {
		props.document.rewind(pressed.before ?? pressed.base)
		problem.value = null
		held.value = null
	}
	const wasHandle = pressed?.kind === 'handle'
	// Letting go of a handle, dragged or not, is about the part of the row it is: unless it took others
	// along, or is of a box around several, which is no one part of any.
	const clicked = pressed?.kind === 'handle' && pressed.together === null && pressed.handle.across !== true ? pressed : null
	// A click on one of several, not having moved them, is about that one.
	if (pressed?.kind === 'move' && pressed.collapse && !pressed.moving) {
		emit('select', [pressed.row])
	}
	// The copies and where they went are one thing to undo.
	if (pressed?.kind === 'move' && pressed.before !== undefined) props.document.release()
	if (pressed?.kind === 'pan') cursor.value = spaceDown ? 'grab' : baseCursor.value
	if (pressed?.kind === 'pencil') finishPencil(snapMark.value)
	if (pressed?.kind === 'brush' && brush !== null) {
		brush.state = brush.def.release(brush.state, fromScreen(event.offsetX, event.offsetY))
		if (brush.def.oneStroke || brush.def.done?.(brush.state) === true) finishBrush()
		else writeBrush(false)
	}
	// That is how it comes back, and it is done.
	if (pressed?.kind === 'closing') {
		penPulled.value = null
		penOntoBoard()
		drawingOnto.value = null
		pen = null
		penLine.value = null
	}
	if (pressed?.kind === 'artboard') finishArtboard(pressed)
	if (pressed?.kind === 'guide') finishGuide(pressed, [event.offsetX, event.offsetY], event.target === $canvas.value)
	// What is drawn goes on the artboard it was begun on.
	if (pressed?.kind === 'draw' && pressed.drawing && pressed.tool === 'capsule' && isProgram(props.document.root.value)) {
		// Its ends are where it was dragged from and to, and how wide it is comes next: all of it, from
		// nothing to that, as one step to undo.
		const from = props.document.root.value
		props.document.rewind(pressed.base)
		props.document.hold()
		props.document.setRoot(from)
		widening = { row: `binding:${pressed.name}`, from, begun: pressed.snap?.at ?? fromScreen(pressed.at[0], pressed.at[1]) }
	} else if (pressed?.kind === 'draw' && pressed.drawing) {
		const row = ontoBoardAt(`binding:${pressed.name}`, pressed.snap?.at ?? fromScreen(pressed.at[0], pressed.at[1]))
		if (row !== `binding:${pressed.name}`) emit('select', [row])
	}
	if (pressed?.kind === 'draw') drawingOnto.value = null
	// What is dragged goes on the artboard it is let go over, or off of any: unless an artboard is
	// being worked on, when what is on one stays on it wherever it is dragged to, and what is not, off.
	if (pressed?.kind === 'move' && pressed.moving && !event.defaultPrevented && activeBoard.value === null) {
		const at = fromScreen(event.offsetX, event.offsetY)
		const { root, env } = props.document
		let next: AST = root.value
		const rows = taken.value.map(row => {
			if (isArtboardRow(next, env.value, row)) return row
			const moved = withLayerWhere(next, env.value, row, at)
			next = moved.ast
			return moved.row
		})
		if (next !== root.value && isProgram(next)) {
			props.document.setRoot(next)
			emit('select', rows)
		}
	}
	// Letting go of a drag is being at what it got hold of.
	if (pressed !== null && held.value !== null) {
		const base = props.document.root.value
		typed = base
		held.value = { ...held.value, editing: true, base }
	}
	pressed = null
	range.value = null
	linking.value = null
	evenLine.value = null
	snapMark.value = null
	readout.value = null
	// What was gone over is nothing more to go by, what comes next being something else.
	forgetAcquired()
	if (clicked !== null) {
		const { root, env } = props.document
		const parts = rowsOfHandle(root.value, env.value, clicked.row, clicked.handle)
		if (parts.length > 0) {
			// With Shift and not pulled, it is one more of what is selected, or one less.
			const adding = clicked.at === null ? clicked.adding : null
			const had = parts.every(part => props.selected.includes(part))
			if (adding === null || (adding === 'part' && keptRow.value === null)) keptRow.value = clicked.row
			if (adding === null) emit('select', parts)
			else if (adding === 'part') {
				emit('select', had ? props.selected.filter(row => !parts.includes(row)) : [...props.selected, ...parts.filter(part => !props.selected.includes(part))])
			}
		}
	}
	if (wasHandle) {
		draggedHandle.value = null
		// What is being drawn goes on from what was done to it.
		followPen()
		handleHow = undefined
		// The pointer is back, and is over whatever it has got to.
		if (event.target === $canvas.value) onPointerMove(event)
		else cursor.value = baseCursor.value
	}
})
</script>

<template>
	<div class="CanvasView" data-selects-rows data-tq-takes-drag>
		<canvas
			ref="$canvas"
			:style="{ cursor }"
			@pointerdown="onPointerDown"
			@mousedown="keepKeysWhileTyping"
			@dblclick="onDoubleClick"
			@contextmenu.prevent="onContextMenu"
			@pointermove="onPointerMove"
			@pointerleave="(hovered = null), (hoveredHandle = null), (peeked = null), (penLine = null), (snapMark = null), (brushPointer = null), (pointerOnCanvas = null)"
			@auxclick.prevent
		/>
		<Cards
			v-if="cards.length > 0"
			ref="$cards"
			:class="{ untaken: !selectsCards }"
			:cards="cards"
			:selected="selected"
			:picking="picking"
			:links="cardLinks"
			:batch="write => document.batch(write)"
			:canLink="(row, path) => canLinkCard?.(row, path) ?? false"
			:runsNow="actionRunsNow"
			:firing="firing"
			@ask="emit('askAction', $event)"
			@link="(row, path) => emit('linkCard', row, path)"
			@rename="renameCard"
			@select="selectCard"
			@pick="emit('pick', $event, false)"
			@move="moveCard"
			@resize="resizeCard"
			@set="setCard"
			@menu="(x, y, row) => emit('menu', x, y, row)"
			@hold="document.hold()"
			@release="releaseCards"
		/>
		<Rulers v-if="rulers" :view="view" :place="rulers" :pointer="pointerOnCanvas" />
		<Dimensions
			v-if="held !== null && heldDimensions.length > 0"
			:dimensions="heldDimensions"
			:room="size"
			:editing="held.editing"
			:first="held.first"
			:afterDrawing="held.drawn"
			:expression="typeExpression"
			@set="typeDimension"
			@done="doneTyping"
		/>
		<template v-if="typingMarks !== null">
			<div v-for="(box, i) in typingMarks.selection" :key="i" class="typing-selection" :style="box" />
			<div class="typing-caret" :style="typingMarks.caret" />
			<div
				v-if="typingMarks.kern"
				class="typing-kern"
				:class="{ pulled: kerningPulled !== null, kerned: typingMarks.kern.kerned }"
				:style="typingMarks.kern.style"
				title="Kerning: drag, or OPT with left and right"
				@pointerdown="onKernDown"
				@pointermove="onKernMove"
				@pointerup="onKernUp"
				@pointercancel="onKernUp"
				@mousedown.prevent
				@dblclick="kernBy(null)"
			>
				<!-- How much each is, where they are all the same: or, of several that differ, how much more they have been pulled. -->
				<span v-if="kernDimensions.length === 0 && (kerningPulled !== null || typingMarks.kern.kerned)" class="amount">{{
					typingMarks.kern.amount ?? (kerningPulled === null ? 'mixed' : `${kerningPulled > 0 ? '+' : ''}${kerningPulled}`)
				}}</span>
			</div>
			<textarea
				ref="$typing"
				class="typing-field"
				:style="{ left: typingMarks.caret.left, top: typingMarks.caret.top, fontSize: typingMarks.fontSize }"
				rows="1"
				autocomplete="off"
				autocapitalize="off"
				spellcheck="false"
				@input="onTyped"
				@copy="onTypingCopy"
				@cut="onTypingCopy"
				@paste="onTypingPaste"
				@keydown="onTypingKey"
				@keyup="onCaretMoved"
				@select="onCaretMoved"
			/>
		</template>
		<!-- Inside the app, for what it says of colors to reach it, over what floats over the canvas. -->
		<Teleport to=".TqApp" defer>
		<div v-if="rewriteOffer !== null" class="rewrite-offer" :style="{ left: rewriteOffer.left, top: rewriteOffer.top }">
			<button
				v-tooltip="'It can be written another way'"
				type="button"
				class="rewrite-toggle"
				:class="{ open: rewriteOpen }"
				@pointerdown.stop
				@click="rewriteOpen = !rewriteOpen"
			>
				<Icon icon="mdi:swap-horizontal-variant" />
			</button>
			<div v-if="rewriteOpen" class="rewrite-list">
				<button v-for="(each, i) in rewriteOffer.rewrites" :key="i" type="button" class="rewrite" @pointerdown.stop @click="each.perform()">
					<Icon class="rewrite-icon" :icon="each.icon" />As {{ each.label }}
				</button>
			</div>
		</div>
		</Teleport>
		<div v-if="kernHeld !== null && kernDimensions.length > 0" class="kerning-dimensions">
			<Dimensions
				:dimensions="kernDimensions"
				:room="size"
				:editing="kernHeld.editing"
				:first="0"
				:afterDrawing="false"
				:expression="() => 'This goes by a number.'"
				@set="typeKerning"
				@done="doneKerning"
			/>
		</div>
		<p v-if="problem !== null" class="problem">Cannot do that: {{ problem }}</p>
	</div>
</template>

<style scoped>
/* Cards that selecting is set to leave are there to be read, and not taken hold of. */
.Cards.untaken,
.Cards.untaken :deep(*) {
	pointer-events: none;
}

.CanvasView {
	position: relative;
	width: 100%;
	height: 100%;
	overflow: hidden;
}
/* Beside what is selected, that it can be written another way: over the panels that float over the canvas. */
.rewrite-offer {
	position: fixed;
	z-index: 70;
	display: flex;
	flex-direction: column;
	gap: 4px;
	align-items: flex-start;
}
.rewrite-toggle {
	display: grid;
	place-items: center;
	padding: 0;
	border: none;
	width: 22px;
	height: 22px;
	border-radius: 999px;
	/* Solid, as what floats does not show through it. */
	background: var(--tq-color-background);
	color: var(--tq-color-accent);
	box-shadow: 0 1px 4px var(--tq-color-shadow);
	cursor: pointer;
}
.rewrite-toggle.open,
.rewrite-toggle:hover {
	background: var(--tq-color-accent);
	color: var(--tq-color-on-accent);
}
.rewrite-list {
	display: flex;
	flex-direction: column;
	padding: 4px;
	border-radius: 8px;
	background: var(--tq-color-background);
	box-shadow: 0 2px 8px var(--tq-color-shadow);
}
.rewrite {
	display: flex;
	gap: 6px;
	align-items: center;
	padding: 4px 8px;
	border: none;
	background: none;
	font: inherit;
	border-radius: 4px;
	color: var(--tq-color-text);
	white-space: nowrap;
	cursor: pointer;
}
.rewrite:hover {
	background: var(--tq-color-input-hover);
}
.rewrite-icon {
	width: 16px;
	height: 16px;
}
canvas {
	display: block;
	width: 100%;
	height: 100%;
	touch-action: none;
}
/* The caret and what is selected of text being typed into, over where the canvas draws it. */
.typing-caret {
	position: absolute;
	width: 1px;
	margin-left: -0.5px;
	background: var(--tq-color-accent);
	pointer-events: none;
	animation: typing-caret 1s steps(1) infinite;
}
@keyframes typing-caret {
	50% {
		opacity: 0;
	}
}
.typing-selection {
	position: absolute;
	background: var(--tq-color-accent);
	opacity: 0.25;
	pointer-events: none;
}
/* Only there for what is in it to be told from the rest, and no box of its own. */
.kerning-dimensions {
	display: contents;
}
/* What is pulled to kern, under the caret: a diamond, with how much beside it once there is any. */
.typing-kern {
	position: absolute;
	width: 9px;
	height: 9px;
	margin: 3px 0 0 -4.5px;
	cursor: ew-resize;
	touch-action: none;
}
.typing-kern::before {
	content: '';
	position: absolute;
	inset: 1px;
	transform: rotate(45deg);
	border: 1px solid var(--tq-color-accent);
	background: var(--tq-color-background);
}
.typing-kern.kerned::before,
.typing-kern.pulled::before {
	background: var(--tq-color-accent);
}
.typing-kern .amount {
	position: absolute;
	top: 11px;
	left: 50%;
	transform: translateX(-50%);
	padding: 0 4px;
	border-radius: 3px;
	background: var(--tq-color-accent);
	color: var(--tq-color-on-accent, white);
	font: 10px/14px var(--tq-font-code);
	white-space: nowrap;
	pointer-events: none;
}
/* Not seen, and where the caret is, so that what an input method shows comes up beside it. */
.typing-field {
	position: absolute;
	width: 1px;
	height: 1em;
	padding: 0;
	border: 0;
	outline: 0;
	resize: none;
	overflow: hidden;
	opacity: 0;
	line-height: 1;
	white-space: pre;
	pointer-events: none;
}
.problem {
	position: absolute;
	bottom: var(--tq-pane-padding);
	left: var(--tq-pane-padding);
	font-family: var(--tq-font-code);
	color: var(--tq-color-error);
	pointer-events: none;
}
</style>
