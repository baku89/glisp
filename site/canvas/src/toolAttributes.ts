/**
 * What a tool makes things from, which goes for every tool that has a use for it. It is one
 * record, by name, so a color stays when the tool changes, and a tool only says which of its
 * names it shows. It is a let-block of its own, kept with the app and not with the program:
 * choosing a color is not an edit to the drawing, and what is drawn has a copy of the values.
 */

import { type AST, type Env, evaluate, LetAST, lit, parse, print, readByName, VecAST } from '@glisp/lang'
import { layerOf, withLayerAdded, withoutBinding } from '@glisp/tweeq/structure'

import { ARTBOARD_PRESETS } from './artboards'
import { NO_PAINT, type Paint, PathValue } from './graphics'
import { withPaintRecords } from './styleBefore'
import { paintAt, SHAPE_ATTRIBUTES, type ShapeAttributes, valueOfRow, withPaint } from './scene'

/** The row of it that says how what is drawn is painted. */
export const PAINT_ROW = 'binding:paint'

/**
 * How what is drawn is painted at first: a black line around white, as a drawing has always
 * started, so that the first shape is there to see on a light or a dark canvas alike.
 */
export const FIRST_PAINT: Paint = { ...NO_PAINT, fill: '#ffffff', stroke: '#000000' }

const FIRST_PAINT_SOURCE = `(style (path.line [0 0] [1 0]) {fill: ${JSON.stringify(FIRST_PAINT.fill)} stroke: ${JSON.stringify(FIRST_PAINT.stroke)}})`

export const FIRST_SOURCE = `{${Object.entries(SHAPE_ATTRIBUTES)
	.map(([name, value]) => `${name} = ${JSON.stringify(value)}`)
	.join(' ')} [paint = ${FIRST_PAINT_SOURCE}]}`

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

/** What a tool has of its own, besides how what it draws is painted. */
export const ATTRIBUTES_OF_TOOL: Readonly<Record<string, readonly AttributeOfTool[]>> = {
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
		if (isStyle(paint)) return kept
		const at = ast.body.elements.findIndex(element => layerOf(new VecAST([element]), 'paint') !== undefined)
		return print(withLayerAdded(withoutBinding(ast, 'paint'), 'paint', parse(FIRST_PAINT_SOURCE), at))
	} catch {
		return FIRST_SOURCE
	}
}

export const sourceOfAttributes = (root: LetAST): string => print(root)

/** The tool's own numbers, each as it is said, or as it is at first where it does not fit. */
export function shapeAttributesOf(root: LetAST, env: Env): ShapeAttributes {
	const said = new Map(root.bindings)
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

export const paintOfAttributes = (root: LetAST, env: Env): Paint =>
	paintAt(root, env, PAINT_ROW) ?? NO_PAINT

export function withAttribute(root: LetAST, name: keyof ShapeAttributes, value: number | boolean | string): LetAST {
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
export function withPaintTaken(root: LetAST, env: Env, paint: Paint): LetAST {
	const next = withPaint(root, env, PAINT_ROW, paint)
	return next.kind === 'let' ? next : root
}

/** `root`, with the row that was just drawn as `name` having a copy of `paint`. */
export function withPaintDrawn(root: LetAST, env: Env, name: string, paint: Paint): LetAST {
	const next = withPaint(root, env, `binding:${name}`, paint)
	return next.kind === 'let' ? next : root
}

/**
 * `root`, with a shape just added as `row` painted as the tools paint what they draw: a line that
 * is not closed, with no fill, as the pen has it. What is not a shape stays as it is.
 */
export function withPaintAdded(root: LetAST, env: Env, row: string, paint: Paint): LetAST {
	const name = row.startsWith('binding:') && !row.includes('/') ? row.slice('binding:'.length) : null
	const value = valueOfRow(root, env, row)
	if (name === null || !(value instanceof PathValue) || value.path.curves.length === 0) return root
	const closed = value.path.curves.every(curve => curve.closed)
	return withPaintDrawn(root, env, name, paintOfLine(paint, closed))
}
