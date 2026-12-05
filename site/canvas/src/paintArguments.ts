/**
 * What a style says, as the arguments they are. A field for one is a way of getting at
 * that argument, which can be referred to, can refer to something else, and when it does,
 * has what it refers to change along with it.
 */

import { type AST, enterNode, type Env, evaluate, isHidden, isPinned, parse, print, RecordAST, solve, SpreadAST, toAst } from '@glisp/lang'
import { extractedAt, nameFor, sharedWrittenAt } from '@glisp/tweeq/multiRows'
import { reach, withParent } from '@glisp/tweeq/rowsClipboard'
import { actionsOf, isExpression, kindIconOf, referenceAt, viewOf, writtenAsType } from '@glisp/tweeq/structure'

import { flatFill } from './gradient'
import { NO_PAINT, type Paint, PAINT_PARAMETER, PAINT_TYPES } from './graphics'
import { paintAt, withPaint } from './scene'

const bare = (ast: AST): AST => (ast.kind === 'meta' ? ast.expr : ast)

/** The call to `style` at `row`, and the row of what it is given as how to draw, if it is one and is given it. */
function paintOfRow(root: AST, env: Env, row: string): { readonly at: string; readonly ast: AST; readonly env: Env } | null {
	const last = reach(root, env, row)?.chain.at(-1)
	if (last === undefined) return null
	const node = bare(last.ast)
	if (node.kind !== 'call' || print(node.head) !== 'style') return null
	const { slots } = viewOf(last.ast, last.env)
	const slot = slots.find(s => s.key === `kw:${PAINT_PARAMETER}`) ?? slots.find(s => s.key === 'arg1')
	return slot === undefined || slot.absent ? null : { at: `${row}/${slot.key}`, ast: slot.ast, env: slot.env }
}

/** The row of what `row` says of `key` itself, in the record it is given, or null if it does not say. */
export function paintArgument(
	root: AST,
	env: Env,
	row: string,
	key: keyof Paint
): string | null {
	const paint = paintOfRow(root, env, row)
	if (paint === null || bare(paint.ast).kind !== 'record') return null
	const field = viewOf(paint.ast, paint.env).slots.find(s => s.key === `field:${key}` && !s.absent)
	return field === undefined ? null : `${paint.at}/${field.key}`
}

const isRecordValue = (value: unknown): value is Record<string, unknown> =>
	value !== null && typeof value === 'object' && !Array.isArray(value)

/**
 * `root`, with what `row` takes of `key` from elsewhere being `value` there: where its paint is
 * one that is referred to, or has one spread into it that says `key`. Null if it takes it from
 * nowhere, or from where it cannot be changed.
 */
function withPaintAtSource(root: AST, env: Env, row: string, key: keyof Paint, value: unknown): AST | null {
	const paint = paintOfRow(root, env, row)
	if (paint === null) return null
	const record = bare(paint.ast)
	const through = (source: AST, at: Env): AST | null => {
		const now = evaluate(source, at).value
		return isRecordValue(now) && key in now ? solve(root, env, source, { ...now, [key]: value }).ast : null
	}
	if (record.kind !== 'record') return isExpression(paint.ast) ? through(paint.ast, paint.env) : null
	// What is spread in last is what it has, unless it says otherwise itself after that.
	const inside = enterNode(record, paint.env)
	for (const field of [...record.fields].reverse()) {
		if (!(field instanceof SpreadAST)) {
			if (field[0] === key) return null
			continue
		}
		const now = evaluate(field.expr, inside).value
		if (isRecordValue(now) && key in now) return through(field.expr, inside)
	}
	return null
}

/**
 * `root`, with `row` drawn with `part`: where it says so by way of something else, that
 * something else comes to it, if it can.
 */
export function withPaintThrough(root: AST, env: Env, row: string, part: Partial<Paint>): AST {
	let program = root
	for (const [key, value] of Object.entries(part)) {
		const at = paintArgument(program, env, row, key as keyof Paint)
		const argument = at === null ? undefined : reach(program, env, at)?.chain.at(-1)?.ast
		const solved =
			argument !== undefined
				? isExpression(argument)
					? solve(program, env, argument, value).ast
					: null
				: withPaintAtSource(program, env, row, key as keyof Paint, value)
		program = solved ?? withPaint(program, env, row, { [key]: value })
	}
	return program
}

const DEFAULT_WIDTH = 1

/** What a color to a line comes with: a line of no width is not there to see. */
export const strokeWithWidth = (stroke: string, width: number): Partial<Paint> =>
	stroke === 'none' || width > 0 ? { stroke } : { stroke, width: DEFAULT_WIDTH }

/**
 * `root`, with each of `rows` having the color of its fill as its line and the other way, as they
 * are, none included. What there is comes first, for there never to be neither, which is no style
 * at all, and would be the end of what else it says.
 */
export function withPaintsSwapped(root: AST, env: Env, rows: readonly string[]): AST {
	return [...new Set(rows)].reduce((program, row) => {
		const { fill, stroke, width } = paintAt(program, env, row) ?? NO_PAINT
		if (fill === stroke) return program
		// A line has one color: that of a gradient is its first.
		const line = strokeWithWidth(flatFill(fill), width)
		return withPaintThrough(program, env, row, fill === 'none' ? { fill: stroke, ...line } : { ...line, fill: stroke })
	}, root)
}

/** What `row` says of `key` as code, which is what it comes to if it does not say. */
export function paintSource(root: AST, env: Env, row: string, key: keyof Paint): string | null {
	const at = paintArgument(root, env, row, key)
	const said = at === null ? undefined : reach(root, env, at)?.chain.at(-1)?.ast
	if (said !== undefined) return print(said)
	const paint = paintAt(root, env, row)
	return paint === null ? null : print(toAst(paint[key], null))
}

/** Only for it to be there to replace. It is never what a style would say anyway. */
const SAID = 'said'

/** `root`, with `row` saying something of `key` for sure, and where that is. */
function sayingPaint(
	root: AST,
	env: Env,
	row: string,
	key: keyof Paint
): { program: AST; at: string } | null {
	const program =
		paintArgument(root, env, row, key) === null
			? withPaint(root, env, row, { [key]: SAID })
			: root
	const at = paintArgument(program, env, row, key)
	return at === null ? null : { program, at }
}

/**
 * How `row` says `key`, as a row of its own would: whether it is locked, so that nothing changes
 * it, or hidden, so that it is as if it were not said, and what kind of expression it is, if it is
 * worked out and not written as it is. Nothing of that, where it does not say.
 */
export function paintSaid(root: AST, env: Env, row: string, key: keyof Paint): { pinned: boolean; hidden: boolean; kind: string | null } {
	const at = paintArgument(root, env, row, key)
	const ast = at === null ? undefined : reach(root, env, at)?.chain.at(-1)?.ast
	return ast === undefined ? { pinned: false, hidden: false, kind: null } : { pinned: isPinned(ast), hidden: isHidden(ast), kind: kindIconOf(ast) }
}

/**
 * `root`, with what `row` says of `key` locked or hidden, or no longer so if it was: what it does
 * not say yet is said first, as what it is, for there to be something to say it of.
 */
export function paintMarked(root: AST, env: Env, row: string, key: keyof Paint, mark: 'pin' | 'hide'): AST | null {
	const said = paintArgument(root, env, row, key) !== null
	const program = said ? root : paintWritten(root, env, row, key, toAst((paintAt(root, env, row) ?? NO_PAINT)[key], null))
	const at = program === null ? null : paintArgument(program, env, row, key)
	const chain = at === null || program === null ? undefined : reach(program, env, at)?.chain
	const last = chain?.at(-1)
	const action = last && actionsOf(last).find(({ id }) => id === mark)
	return chain && action && 'apply' in action ? withParent(chain, action.apply()) : null
}

/**
 * Where `row` says `key`, for something else to go there: in `root` where it says it, and otherwise
 * in `root` with it said first, as what it is, so that there is somewhere for that to go.
 */
export function paintPlace(root: AST, env: Env, row: string, key: keyof Paint): { program: AST; at: string; said: boolean } | null {
	const at = paintArgument(root, env, row, key)
	if (at !== null) return { program: root, at, said: true }
	const program = paintWritten(root, env, row, key, toAst((paintAt(root, env, row) ?? NO_PAINT)[key], null))
	const there = program === null ? null : paintArgument(program, env, row, key)
	return program === null || there === null ? null : { program, at: there, said: false }
}

/** `root`, with what `row` says of `key` referring to the row at `target`, said or not. */
export function paintReferringTo(
	root: AST,
	env: Env,
	row: string,
	key: keyof Paint,
	target: string
): AST | null {
	const saying = sayingPaint(root, env, row, key)
	return saying && referenceAt(saying.program, env, saying.at, target)
}

/** `root`, with what `row` says of `key` being `code`, said or not. */
export function paintWritten(
	root: AST,
	env: Env,
	row: string,
	key: keyof Paint,
	code: AST
): AST | null {
	const saying = sayingPaint(root, env, row, key)
	const chain = saying && reach(saying.program, env, saying.at)?.chain
	const last = chain?.at(-1)
	return chain && last ? withParent(chain, last.replace(code)) : null
}

/** `root`, with what is at the row `at` being `code`. */
export function writtenAt(root: AST, env: Env, at: string, code: AST): AST | null {
	const chain = reach(root, env, at)?.chain
	const last = chain?.at(-1)
	return chain && last ? withParent(chain, last.replace(code)) : null
}

/**
 * `root`, with `row` drawn as `paint`, all of it said there: a copy, which takes nothing from
 * anywhere else any more, and stays as it is when what it was taken from changes.
 */
export function withPaintCopied(root: AST, env: Env, row: string, paint: Paint): AST {
	const given = paintOfRow(root, env, row)
	const cleared = given === null ? root : (writtenAt(root, env, given.at, new RecordAST([])) ?? root)
	return withPaint(cleared, env, row, paint)
}

/**
 * `root`, with `row` drawn as the row at `from` is, by referring to how that says it is: by the
 * name that says it, where it is by a name that means the same from here, or else to where it is
 * said. They go on being drawn alike. Null if `from` is not given how to draw as one thing.
 */
export function withPaintReferred(root: AST, env: Env, row: string, from: string): AST | null {
	if (row === from || paintOfRow(root, env, from) === null) return null
	// It is given something for sure, for that to be replaced.
	const program = paintOfRow(root, env, row) === null ? withPaint(root, env, row, { fill: SAID }) : root
	const source = paintOfRow(program, env, from)
	const target = paintOfRow(program, env, row)
	if (source === null || target === null) return null
	const name = bare(source.ast)
	const sameFromHere =
		name.kind === 'sym' && evaluate(name, target.env).value === evaluate(name, source.env).value
	return sameFromHere ? writtenAt(program, env, target.at, name) : referenceAt(program, env, target.at, source.at)
}

/**
 * What a number of a line can be, which goes with it when it is given a name: there is then no
 * field of a style around it to keep it there. The same as its field here keeps it to.
 */
const PAINT_LIMITS: Partial<Record<keyof Paint, string>> = {
	miterLimit: '{min: 1}',
}

/**
 * `root`, with what `rows` say of `key` given a name of its own in the program, which all of them
 * refer to from then on. Null where any does not say it, they say different things, or what they
 * say cannot be moved from where it is, as a name already cannot.
 */
export function paintExtracted(
	root: AST,
	env: Env,
	rows: readonly string[],
	key: keyof Paint
): { ast: AST; name: string } | null {
	const places = [...new Set(rows)].flatMap(row => {
		const path = paintArgument(root, env, row, key)
		return path === null ? [] : [{ path, element: null }]
	})
	if (places.length === 0 || places.length < new Set(rows).size) return null
	const written = sharedWrittenAt(root, env, places)
	if (written === null) return null
	// A record does not say what its fields are, so what it is goes with it: a color, and not any text.
	const limits = PAINT_LIMITS[key]
	const typed =
		limits !== undefined && bare(written).kind === 'lit'
			? parse(`^${limits} ${print(bare(written))}`)
			: writtenAsType(written, PAINT_TYPES[key], env)
	return extractedAt(root, env, places, typed, nameFor(root, env, places))
}

/** What a style as a whole is called, for one given a name to go on being taken for that. */
const PAINT_TYPE_NAME = 'Paint'

/**
 * `root`, with how `rows` are drawn, all that they say of it, given a name of its own in the
 * program, which all of them refer to from then on. Null where any is not given how to draw, they
 * are given different things, or what they are given cannot be moved from where it is, as a name
 * already cannot.
 */
export function paintWholeExtracted(root: AST, env: Env, rows: readonly string[]): { ast: AST; name: string } | null {
	const places = [...new Set(rows)].flatMap(row => {
		const paint = paintOfRow(root, env, row)
		return paint === null ? [] : [{ path: paint.at, element: null }]
	})
	if (places.length === 0 || places.length < new Set(rows).size) return null
	const written = sharedWrittenAt(root, env, places)
	if (written === null) return null
	// A record does not say what it is a record of, so that goes with it: its colors stay colors.
	const typed = written.kind === 'record' ? parse(`^${PAINT_TYPE_NAME} ${print(written)}`) : written
	return extractedAt(root, env, places, typed, nameFor(root, env, places))
}
