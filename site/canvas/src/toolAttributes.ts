/**
 * What a tool makes things from, which goes for every tool that has a use for it. It is one
 * record, by name, so a color stays when the tool changes, and a tool only says which of its
 * names it shows. It is a let-block of its own, kept with the app and not with the program:
 * choosing a color is not an edit to the drawing, and what is drawn has a copy of the values.
 */

import { isProgram, type Program } from '@glisp/tweeq/structure'
import { type AST, type Env, evaluate, LetAST, lit, parse, print, readByName, toAst, VecAST } from '@glisp/lang'
import { reach } from '@glisp/tweeq/rowsClipboard'
import { layerOf, withLayerAdded, withoutBinding } from '@glisp/tweeq/structure'

import { ARTBOARD_PRESETS } from './artboards'
import { NO_PAINT, type Paint, PathValue } from './graphics'
import { withPaintRecords } from './styleBefore'
import { paintAt, SHAPE_ATTRIBUTES, type ShapeAttributes, TEXT_STYLE_SOURCE, valueOfRow, withPaint } from './scene'

/** The row of it that says how what is drawn is painted. */
export const PAINT_ROW = 'binding:paint'

/**
 * How what is drawn is painted at first: a black line around white, as a drawing has always
 * started, so that the first shape is there to see on a light or a dark canvas alike.
 */
export const FIRST_PAINT: Paint = { ...NO_PAINT, fill: '#ffffff', stroke: '#000000' }

const FIRST_PAINT_SOURCE = `(style (path.line [0 0] [1 0]) {fill: ${JSON.stringify(FIRST_PAINT.fill)} stroke: ${JSON.stringify(FIRST_PAINT.stroke)}})`

/** What says how text is set, among what the tools make things from, and the row of it. */
export const TEXT_STYLE = 'textStyle'
export const TEXT_STYLE_ROW = `binding:${TEXT_STYLE}`

/** How text is set at first, as a style of text, for it to be shown and edited as one. */
const FIRST_TEXT_STYLE_SOURCE = `^TextStyle ${TEXT_STYLE_SOURCE}`

export const FIRST_SOURCE = `{${Object.entries(SHAPE_ATTRIBUTES)
	.map(([name, value]) => `${name} = ${JSON.stringify(value)}`)
	.join(' ')} ${TEXT_STYLE} = ${FIRST_TEXT_STYLE_SOURCE} [paint = ${FIRST_PAINT_SOURCE}]}`

/** `ast`, saying how text is set, as it does at first, if it says nothing of it. */
const withTextStyle = (ast: LetAST): LetAST =>
	ast.bindings.some(([name]) => name === TEXT_STYLE)
		? ast
		: new LetAST([...ast.bindings, [TEXT_STYLE, parse(FIRST_TEXT_STYLE_SOURCE)]], ast.body)

const isStyle = (ast: AST): boolean => {
	const bare = ast.kind === 'meta' ? ast.expr : ast
	return bare.kind === 'call' && print(bare.head) === 'style'
}

/** One of a tool's own, for what edits it. */
export interface AttributeOfTool {
	readonly name: keyof ShapeAttributes
	readonly label: string
	readonly min?: number
	readonly max?: number
	readonly step?: number
	/** What it can be, of which one is chosen, each with what it is called and its icon. */
	readonly options?: readonly { readonly value: string; readonly label: string; readonly icon: string }[]
}

const SIDES: AttributeOfTool = { name: 'sides', label: 'Sides', min: 3, step: 1 }

/**
 * How many sides `tool` draws after `key` is pressed while it is being drawn, as the arrow keys
 * change it in Illustrator: one more for Up, one fewer for Down, and never fewer than a triangle.
 * It is `null` for a key that is not that, or a tool that has no sides to change.
 */
export function sidesAfterKey(tool: string, shape: ShapeAttributes, key: string): number | null {
	if (!(ATTRIBUTES_OF_TOOL[tool] ?? []).includes(SIDES)) return null
	const step = key === 'ArrowUp' ? 1 : key === 'ArrowDown' ? -1 : 0
	if (step === 0) return null
	return Math.max(SIDES.min!, Math.round(shape.sides) + step)
}

/** What selecting takes hold of, kind by kind, which the tools that select share. */
const SELECTS: readonly AttributeOfTool[] = [
	{ name: 'selectShapes', label: 'Select Shapes' },
	{ name: 'selectGuides', label: 'Select Guides' },
	{ name: 'selectCards', label: 'Select Cards' },
	{ name: 'selectArtboards', label: 'Select Artboards' },
]

/** What a tool has of its own, besides how what it draws is painted. */
export const ATTRIBUTES_OF_TOOL: Readonly<Record<string, readonly AttributeOfTool[]>> = {
	select: SELECTS,
	points: SELECTS,
	spray: [
		{ name: 'sprayMinRadius', label: 'Smallest', min: 0, step: 0.5 },
		{ name: 'sprayMaxRadius', label: 'Largest', min: 0, step: 0.5 },
		{ name: 'sprayJitter', label: 'Scatter', min: 0, step: 1 },
		{ name: 'fill2', label: 'Second Color' },
	],
	triangleStrip: [{ name: 'fill2', label: 'Second Color' }],
	dubins: [{ name: 'dubinsRadius', label: 'Turning Radius', min: 0.1, step: 1 }],
	pencil: [
		{ name: 'smoothness', label: 'Smoothness', min: 0.1, step: 0.1 },
		{ name: 'pencilFill', label: 'Fill' },
	],
	ellipse: [
		{
			name: 'ellipseMode',
			label: 'Draw By',
			options: [
				{ value: 'box', label: 'Box', icon: 'ph:bounding-box' },
				{ value: 'diameter', label: 'Two Points', icon: 'ph:circle-half' },
				{ value: 'threePoints', label: 'Three Points', icon: 'ph:dots-three-circle' },
			],
		},
	],
	ngon: [SIDES],
	star: [SIDES, { name: 'starInner', label: 'Inner', min: 0, max: 1, step: 0.01 }],
	roundRect: [{ name: 'corner', label: 'Corner', min: 0, max: 0.5, step: 0.01 }],
	grid: [
		{ name: 'gridColumns', label: 'Columns', min: 1, step: 1 },
		{ name: 'gridRows', label: 'Rows', min: 1, step: 1 },
	],
	superellipse: [{ name: 'exponent', label: 'Exponent', min: 0.1, step: 0.1 }],
	capsule: [{ name: 'capsuleRadius', label: 'Radius', min: 0, step: 0.01 }],
	fan: [
		{ name: 'fanInner', label: 'Inner', min: 0, max: 1, step: 0.01 },
		{ name: 'fanSpread', label: 'Spread', min: 0, max: 180, step: 1 },
	],
	spiral: [{ name: 'spiralTurns', label: 'Turns', min: 0, step: 0.1 }],
	clothoid: [{ name: 'clothoidTurn', label: 'Turn', step: 0.1 }],
	artboard: [
		{
			name: 'artboardPreset',
			label: 'Size',
			options: ARTBOARD_PRESETS.map(({ name, label, size, icon }) => ({ value: name, label: `${label}  ${size[0]}×${size[1]}`, icon })),
		},
		{ name: 'artboardLandscape', label: 'Landscape' },
	],
}

/**
 * What was kept, if it can still be what this is, or else what it is at first. A paint that had
 * gone to none of either, which draws nothing, is not kept over a start: it is the first again.
 */
export function loadedSource(before: string | null | undefined): string {
	if (!before) return FIRST_SOURCE
	// How it paints was said to `style` itself, and is a record it is given.
	const kept = withPaintRecords(before)
	try {
		const ast = parse(kept)
		if (ast.kind !== 'let' || ast.body?.kind !== 'vec') return FIRST_SOURCE
		const paint = layerOf(ast, 'paint')
		if (paint === undefined) return FIRST_SOURCE
		if (isStyle(paint)) return print(withTextStyle(ast))
		const at = ast.body.elements.findIndex(element => layerOf(new VecAST([element]), 'paint') !== undefined)
		const painted = withLayerAdded(withoutBinding(ast, 'paint'), 'paint', parse(FIRST_PAINT_SOURCE), at)
		return print(painted.kind === 'let' ? withTextStyle(painted) : painted)
	} catch {
		return FIRST_SOURCE
	}
}

export const sourceOfAttributes = (root: Program): string => print(root)

/** The tool's own numbers, each as it is said, or as it is at first where it does not fit. */
export function shapeAttributesOf(root: Program, env: Env): ShapeAttributes {
	const said = new Map(root.kind === 'let' ? root.bindings : [])
	return Object.fromEntries(
		Object.entries(SHAPE_ATTRIBUTES).map(([name, first]) => {
			const ast = said.get(name)
			const value = ast && evaluate(readByName(ast), env).value
			const options = Object.values(ATTRIBUTES_OF_TOOL).flat().find(attribute => attribute.name === name)?.options
			const fits =
				typeof value === typeof first &&
				(typeof value !== 'number' || Number.isFinite(value)) &&
				(options === undefined || options.some(option => option.value === value))
			return [name, fits ? value : first]
		})
	) as ShapeAttributes
}

/**
 * How text is set by the tool that types it, as a record written out: what it says, whatever it
 * says it by, and nothing of what it leaves unsaid.
 */
export function textStyleOf(root: Program, env: Env): string {
	// Read where it is, for what it says by the other names there.
	const said = reach(root, env, TEXT_STYLE_ROW)?.chain.at(-1)
	const value = said && evaluate(readByName(said.ast), said.env).value
	const isRecord = value !== null && typeof value === 'object' && !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype
	return isRecord ? print(toAst(value, null)) : TEXT_STYLE_SOURCE
}

export const paintOfAttributes = (root: Program, env: Env): Paint =>
	paintAt(root, env, PAINT_ROW) ?? NO_PAINT

export function withAttribute(root: Program, name: keyof ShapeAttributes, value: number | boolean | string): Program {
	// What a tool is told is a block of its own, and never what is drawn.
	if (root.kind !== 'let') return root
	const has = root.bindings.some(([other]) => other === name)
	return new LetAST(
		has
			? root.bindings.map(([other, ast]): [string, AST] => [other, other === name ? lit(value) : ast])
			: [...root.bindings, [name, lit(value)]],
		root.body
	)
}

/** How a line is painted as it is drawn, which only has a fill if it is to be filled. */
export const paintOfLine = (paint: Paint, filled: boolean): Paint =>
	filled ? paint : { ...paint, fill: NO_PAINT.fill }

/** With what is drawn from here on painted as `paint`, all of it. */
export function withPaintTaken(root: Program, env: Env, paint: Paint): Program {
	const next = withPaint(root, env, PAINT_ROW, paint)
	return isProgram(next) ? next : root
}

/** `root`, with the row that was just drawn as `name` having a copy of `paint`. */
export function withPaintDrawn(root: Program, env: Env, name: string, paint: Paint): Program {
	const next = withPaint(root, env, `binding:${name}`, paint)
	return isProgram(next) ? next : root
}

/**
 * `root`, with a shape just added as `row` painted as the tools paint what they draw: a line that
 * is not closed, with no fill, as the pen has it. What is not a shape stays as it is.
 */
export function withPaintAdded(root: Program, env: Env, row: string, paint: Paint): Program {
	const name = row.startsWith('binding:') && !row.includes('/') ? row.slice('binding:'.length) : null
	const value = valueOfRow(root, env, row)
	if (name === null || !(value instanceof PathValue) || value.path.curves.length === 0) return root
	const closed = value.path.curves.every(curve => curve.closed)
	return withPaintDrawn(root, env, name, paintOfLine(paint, closed))
}
