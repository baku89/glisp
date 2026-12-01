/**
 * A card: a number, a color, or anything else a program goes by and does not draw, put somewhere
 * on the canvas to be seen and changed there, as a guide is. Where it is put is said of it,
 * `^{canvas-at: [x y]}`, and is nothing to what it comes to: `w = ^{canvas-at: [120 40]} ^StrokeWidth 14` is
 * 14 wherever it is. What says no place is on no canvas, and is only in the list.
 */

import { isEmitter, isIO, type AST, CallAST, coerce, type Env, evaluate, freeRefs, infer, isCoerce, isHidden, isTypeValue, lit, MetaAST, parse, print, readByName, RecordAST, SymAST, type TypeValue, UNIT, VecAST } from '@glisp/lang'
import { callOf, type Filter, nameMadeBy } from '@glisp/tweeq/filters'
import { iconOf, iconOfType } from '@glisp/tweeq/icons'
import { reach, withParent } from '@glisp/tweeq/rowsClipboard'
import { capitalCase, defaultFor, type Editor, isProgram, layersEnvOf, type NumberOptions, numberOptionsOf, type Program, viewOf, withLayerAdded } from '@glisp/tweeq/structure'
import { mat2d, vec2 } from 'linearly'

import type { Vec } from './graphics'
import { actionAsked, actionIcon } from './actionValues'
import { bindWritten } from './emitters'
import { freeName } from './rows'
import { type ElementHeld, elementsHeldIn, isDrawnAt, isGuide, roundedTo, sceneOf } from './scene'

/** The metadata that says where on the canvas something is put that is not drawn. */
export const AT = 'canvas-at'
/** The metadata that says how wide a card is, on screen: which is how much of what it is it shows. */
export const WIDE = 'canvas-width'

/**
 * What a card is of, which is how it is changed where it is: a `point` by a pad to drag, a
 * `choice` from a list, and `other`, which is anything else that is not drawn, as a matrix or a
 * function is, by nothing there. That one is only shown, to be selected and referred to.
 */
export type CardKind = 'number' | 'color' | 'boolean' | 'text' | 'point' | 'choice' | 'action' | 'emitter' | 'other'

export interface Card {
	readonly row: string
	/** What it is called, if it has a name. */
	readonly name: string | null
	/** How wide it is, on screen, if it says: as narrow as it can be if it does not. */
	readonly width: number | null
	/** What it has room to show, being as wide as it is. */
	readonly shows: CardDetail
	/** Where it is, on the canvas. */
	readonly at: Vec
	readonly kind: CardKind
	/**
	 * For something to do that still needs something: which action it is, to be asked for the
	 * rest before it is done. Without it, an action is done as it is.
	 */
	readonly asks?: string
	/** For what says when something happens by a key or a button: which, as a bind is written. */
	readonly bind?: string
	/** The icon of what it is, as its row has in a list. */
	readonly icon: string | null
	readonly value: unknown
	/** What a choice is one of, and an icon for each, if its type says. */
	readonly choices?: readonly unknown[]
	readonly choiceIcons?: readonly string[]
	/** Whether it is written out, so can be changed where it is, and not worked out from something else. */
	readonly written: boolean
	/** What a number can be, by its type. */
	readonly options: NumberOptions
}

const bare = (ast: AST): AST => (ast.kind === 'meta' ? ast.expr : ast)

/** What it is under what it is taken as: `14` of `^StrokeWidth 14`. */
export const underCast = (ast: AST): AST => {
	const inner = bare(ast)
	return isCoerce(inner) ? underCast(inner.args[0]!) : inner
}

export const HEX = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i

/** Where `ast` says it is put, if it says so as two numbers. */
function placeSaid(ast: AST): Vec | null {
	const said = ast.kind === 'meta' ? ast.metadata.get(AT) : undefined
	if (said?.kind !== 'vec' || said.elements.length !== 2) return null
	const [x, y] = said.elements.map(element => (element.kind === 'lit' ? element.value : null))
	return typeof x === 'number' && typeof y === 'number' ? [x, y] : null
}

/** How what `ast` is written as would be changed by itself, under whatever it is taken as, which says what it is wanted as. */
function editorOf(ast: AST, env: Env): Editor | null {
	let inner = bare(ast)
	let expected: TypeValue | null = null
	while (isCoerce(inner)) {
		const type = evaluate(inner.args[1]!, env).value
		if (expected === null && isTypeValue(type)) expected = type
		inner = bare(inner.args[0]!)
	}
	return viewOf(inner, env, expected).editor ?? null
}

const isPoint = (value: unknown): value is readonly [number, number] =>
	Array.isArray(value) && value.length === 2 && value.every(n => typeof n === 'number' && Number.isFinite(n))

interface KindOf {
	readonly kind: CardKind
	readonly asks?: string
	readonly bind?: string
	readonly choices?: readonly unknown[]
	readonly choiceIcons?: readonly string[]
}

/**
 * What a card of the row would be of, or null if it can have none: nothing at all, or something
 * that is drawn, which is on the canvas as itself. A place is the one thing that is both, as it
 * is marked where it is and can be taken by a card from somewhere else.
 */
function kindOf(root: AST, held: ElementHeld, value: unknown): KindOf | null {
	const { ast, env, row } = held
	if (value === null || value === undefined || value === UNIT) return null
	// Something to do, which is done from its card: an action that is kept at hand. One that
	// still needs something is the function itself, which is asked for the rest when it is pressed.
	if (isIO(value)) return { kind: 'action' }
	const asks = actionAsked(value)
	if (asks !== null) return { kind: 'action', asks }
	// When something happens: a key or a button that is written out is pressed again to change it.
	if (isEmitter(value)) {
		const bind = bindWritten(underCast(ast))
		return bind === null ? { kind: 'other' } : { kind: 'emitter', bind }
	}
	if (typeof value === 'number') return Number.isFinite(value) ? { kind: 'number' } : null
	if (typeof value === 'boolean') return { kind: 'boolean' }
	if (typeof value === 'string') {
		const editor = editorOf(ast, env)
		if (editor?.kind === 'enum') return { kind: 'choice', choices: editor.options, ...(editor.icons ? { choiceIcons: editor.icons } : {}) }
		const input = infer(readByName(ast), env)?.meta?.get('input')
		const asColor = editor?.kind === 'color' || (input?.kind === 'lit' && input.value === 'color')
		return { kind: asColor || HEX.test(value) ? 'color' : 'text' }
	}
	if (isPoint(value)) return { kind: 'point' }
	// A guide, as a matrix or a line is, is marked on the canvas and is nothing that is drawn of
	// it: it can be taken by a card as well, as a place can.
	const drawn = isDrawnAt(root, env, row) && !sceneOf(root, env).some(shape => (shape.row === row || shape.row.startsWith(`${row}/`)) && isGuide(shape.draw))
	return drawn ? null : { kind: 'other' }
}

/** Whether the row at `row` is something a card can be of: anything that is not drawn, or a place. */
export function canBeCard(root: AST, env: Env, row: string): boolean {
	const held = elementsHeldIn(root, env).find(each => each.row === row)
	return held !== undefined && kindOf(root, held, evaluate(readByName(held.ast), held.env).value) !== null
}

/** A disc that fills an icon, as a path is drawn in one. */
const DISC = 'M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16z'

/**
 * A color as an icon: a disc of it, with a faint line around it for one that is as light as
 * what it is on. Null for what is not a color written as one is.
 */
export function iconOfColor(value: unknown): string | null {
	return typeof value === 'string' && HEX.test(value) ? `paint:${value}|none|${DISC}` : null
}

/** The cards of a program, in the order it holds them. */
export function cardsOf(root: AST, env: Env): Card[] {
	return elementsHeldIn(root, env).flatMap((held): Card[] => {
		const { row, ast, env: at, within } = held
		const place = placeSaid(ast)
		if (place === null || isHidden(ast)) return []
		const value = evaluate(readByName(ast), at).value
		const of = kindOf(root, held, value)
		if (of === null) return []
		const { kind } = of
		const written = underCast(ast)
		const key = row.split('/').at(-1)!
		return [
			{
				row,
				name: key.startsWith('binding:') ? key.slice('binding:'.length) : null,
				width: widthSaid(ast),
				shows: detailOf(kind, widthSaid(ast)),
				at: vec2.transformMat2d(place, within) as unknown as Vec,
				...of,
				// An action has its own, as the application shows it, rather than that of a function.
				icon: actionIcon(value) ?? iconOf(ast, at),
				value,
				written:
					kind === 'other' || kind === 'action'
						? false
						: kind === 'point'
							? written.kind === 'vec' && written.elements.every(element => element.kind === 'lit')
							: kind === 'emitter' || written.kind === 'lit',
				options: kind === 'number' ? numberOptionsOf(infer(readByName(ast), at)?.meta) : {},
			},
		]
	})
}

/**
 * The rows that go by the one at `row`, by its name: each the innermost of what a program holds
 * that refers to it, as a shape on an artboard is and not the artboard as well.
 */
export function rowsReferringTo(root: AST, env: Env, row: string): string[] {
	const key = row.split('/').at(-1)!
	if (!key.startsWith('binding:')) return []
	const name = key.slice('binding:'.length)
	const referring = elementsHeldIn(root, env)
		.filter(held => {
			if (held.row === row) return false
			const { names, paths } = freeRefs(held.ast)
			return names.has(name) || paths.some(({ path }) => path.segments.at(-1) === name)
		})
		.map(held => held.row)
	return referring.filter(outer => !referring.some(inner => inner.startsWith(`${outer}/`)))
}

/** `ast`, saying `value` of itself as `key`, in the place it said it before, or saying nothing of it, with `null`. */
function withSaid(ast: AST, key: string, value: AST | null): AST {
	const fields = ast.kind === 'meta' ? ast.metadata.fields : []
	const optional = ast.kind === 'meta' ? ast.metadata.optional : undefined
	const isOf = (field: (typeof fields)[number]): boolean => Array.isArray(field) && field[0] === key
	const said = fields.some(isOf)
	const all =
		value === null
			? fields.filter(field => !isOf(field))
			: said
				? fields.map(field => (isOf(field) ? ([key, value] as const) : field))
				: key === AT
					? [[key, value] as const, ...fields]
					: [...fields, [key, value] as const]
	return all.length === 0 ? bare(ast) : new MetaAST(new RecordAST(all as typeof fields, optional), bare(ast))
}

/** `ast`, saying it is put at `place`, or saying nothing of where, with `null`. */
const withPlaceSaid = (ast: AST, place: Vec | null): AST =>
	// What says no place is no card, and has no name to show as one.
	place === null ? withSaid(withSaid(ast, WIDE, null), AT, null) : withSaid(ast, AT, new VecAST([lit(place[0]), lit(place[1])]))

/**
 * How much of what it is a card shows, which is as much as it has room for: what it is called,
 * and past that `more`, which is the numbers of a place beside its pad, and a color as it is
 * written beside its swatch.
 */
export interface CardDetail {
	readonly name: boolean
	readonly more: boolean
}

/**
 * How wide a card of each kind is, on screen: at `least`, with only what changes it, from `named`
 * on with what it is called, and from `full` on with the rest of what there is to show of it.
 */
export const CARD_WIDTHS: Readonly<Record<CardKind, { readonly least: number; readonly named: number; readonly full?: number }>> = {
	number: { least: 100, named: 160 },
	text: { least: 100, named: 160 },
	choice: { least: 100, named: 160 },
	boolean: { least: 48, named: 110 },
	color: { least: 48, named: 110, full: 190 },
	point: { least: 48, named: 110, full: 240 },
	action: { least: 100, named: 180 },
	emitter: { least: 100, named: 180 },
	other: { least: 40, named: 110 },
}

/** No card is wider than this. */
export const CARD_WIDEST = 480

/** What a card of `kind` that is `width` wide shows. One that says no width is as narrow as it can be. */
export function detailOf(kind: CardKind, width: number | null): CardDetail {
	const { named, full } = CARD_WIDTHS[kind]
	return { name: width !== null && width >= named, more: width !== null && full !== undefined && width >= full }
}

const widthSaid = (ast: AST): number | null => {
	const said = ast.kind === 'meta' ? ast.metadata.get(WIDE) : undefined
	return said?.kind === 'lit' && typeof said.value === 'number' && Number.isFinite(said.value) && said.value > 0 ? said.value : null
}

/**
 * `root`, with the card at `row` as wide as `width`, on screen, within what a card of its kind can
 * be: one as narrow as it can be says nothing of it. Null if it is no card.
 */
export function withCardWidth(root: AST, env: Env, row: string, width: number): AST | null {
	const card = cardsOf(root, env).find(each => each.row === row)
	const held = elementsHeldIn(root, env).find(each => each.row === row)
	if (card === undefined || held === undefined) return null
	const { least } = CARD_WIDTHS[card.kind]
	const wide = Math.min(CARD_WIDEST, Math.round(width))
	return replacedAt(root, env, row, withSaid(held.ast, WIDE, wide <= least ? null : lit(wide)))
}

/** `root`, with the card at `row` wide enough to show what it is called, as one just put there is. */
export function withCardNamed(root: AST, env: Env, row: string): AST | null {
	const card = cardsOf(root, env).find(each => each.row === row)
	return card === undefined || card.name === null ? null : withCardWidth(root, env, row, CARD_WIDTHS[card.kind].named)
}

function replacedAt(root: AST, env: Env, row: string, next: AST): AST | null {
	const reached = reach(root, env, row)
	const last = reached?.chain.at(-1)
	return reached && last ? withParent(reached.chain, last.replace(next)) : null
}

/**
 * `root`, with the row at `row` put at `at` on the canvas, to the nearest `step`: it is written
 * in the coordinates that row is in, as what is on an artboard is from its corner.
 */
export function withCardAt(root: AST, env: Env, row: string, at: Vec, step = 1): AST | null {
	const held = elementsHeldIn(root, env).find(each => each.row === row)
	if (held === undefined) return null
	const inverse = mat2d.invert(held.within)
	if (inverse === null) return null
	const [x, y] = vec2.transformMat2d(at, inverse)
	return replacedAt(root, env, row, withPlaceSaid(held.ast, [roundedTo(x, step), roundedTo(y, step)]))
}

/**
 * `root`, with each of `rows` that is a card as far off of where it is as `by`, on the canvas, and
 * which of them those were: the rest are not put anywhere, and are moved as what is drawn is.
 */
export function withCardsMoved(root: AST, env: Env, rows: readonly string[], by: Vec): { readonly ast: AST; readonly moved: readonly string[] } {
	const cards = cardsOf(root, env).filter(card => rows.includes(card.row))
	const ast = cards.reduce<AST>((next, { row, at }) => withCardAt(next, env, row, [at[0] + by[0], at[1] + by[1]], 1e-6) ?? next, root)
	return { ast, moved: cards.map(({ row }) => row) }
}

/** `root`, with the row at `row` on no canvas: it stays what it is, in the list. */
export function withoutCard(root: AST, env: Env, row: string): AST | null {
	const held = elementsHeldIn(root, env).find(each => each.row === row)
	return held === undefined || placeSaid(held.ast) === null ? null : replacedAt(root, env, row, withPlaceSaid(held.ast, null))
}

/** `ast`, with what is written under what it is taken as being `value`. */
export function withWritten(ast: AST, value: number | string | boolean | readonly number[]): AST | null {
	if (ast.kind === 'meta') {
		const inner = withWritten(ast.expr, value)
		return inner && new MetaAST(ast.metadata, inner)
	}
	// What a key or a button fires is the same emitter, of another one.
	if (ast.kind === 'call' && typeof value === 'string' && bindWritten(ast) !== null) return new CallAST(ast.head, [lit(value)])
	if (isCoerce(ast)) {
		const inner = withWritten(ast.args[0]!, value)
		return inner && new CallAST(ast.head, [inner, ast.args[1]!])
	}
	if (typeof value === 'object') {
		// A place, written out as its numbers, is as many numbers again.
		const fits = ast.kind === 'vec' && ast.elements.length === value.length && ast.elements.every(element => element.kind === 'lit')
		return fits ? new VecAST(value.map(n => lit(n))) : null
	}
	return ast.kind === 'lit' ? lit(value) : null
}

/** `root`, with the card at `row` being `value`, if it is written out to be changed. */
export function withCardValue(root: AST, env: Env, row: string, value: number | string | boolean | readonly number[]): AST | null {
	const held = elementsHeldIn(root, env).find(each => each.row === row)
	const next = held && withWritten(held.ast, value)
	return next ? replacedAt(root, env, row, next) : null
}

/** A kind of value that can be added to a program by itself, to be gone by: a type, by its name. */
export interface ValueType {
	/** As it is written, like `StrokeWidth`. */
	readonly name: string
	readonly label: string
	readonly icon: string | null
	/** It is one of the few that everything else is made of, or a color, which are listed without being asked for. */
	readonly common: boolean
}

/** What every other kind of value is one of, and so what there is to add where nothing more is known. */
const COMMON: ReadonlySet<string> = new Set(['number', 'string', 'boolean', 'color'])

/** What a type is at first, written out, if it is a number, a text, a truth, or a vector of those. */
function writtenAtFirst(type: TypeValue, env: Env): AST | null {
	const written = defaultFor(type, env)
	const isPlain = (ast: AST): boolean => ast.kind === 'lit' || (ast.kind === 'vec' && ast.elements.length > 0 && ast.elements.every(isPlain))
	if (!isPlain(written)) return null
	// `()` is written out too, and is nothing to change on a canvas.
	return evaluate(written, env).value == null || print(written) === '()' ? null : written
}

/**
 * The types that `env` has by name whose values can be written out: each can be added to a
 * program as something of its own, nearest first, and only once by a name.
 */
export function valueTypesIn(env: Env): ValueType[] {
	const found = new Map<string, ValueType>()
	for (let frame = env; frame !== null; frame = frame.parent) {
		for (const [name, { ast, env: bound }] of frame.bindings ?? []) {
			if (found.has(name)) continue
			const { value } = evaluate(ast.kind === 'meta' ? ast.expr : ast, bound)
			if (!isTypeValue(value) || writtenAtFirst(value, env) === null) continue
			const title = value.meta?.get('title')
			found.set(name, {
				name,
				label: title?.kind === 'lit' && typeof title.value === 'string' ? title.value : capitalCase(name),
				icon: iconOfType(value, env),
				common: COMMON.has(name),
			})
		}
	}
	return [...found.values()].sort((a, b) => Number(b.common) - Number(a.common))
}

/**
 * `root`, with a value of the type called `type` added in front of all that is there, as what
 * that type is at first, and put on the canvas at `at` as a card. A place, which is somewhere
 * by what it is, is `at` itself. It is said to be of its type, unless that goes without saying.
 */
export function withValueAdded(root: Program, env: Env, type: string, at: Vec): { ast: Program; row: string } | null {
	const { value } = evaluate(new SymAST(type), env)
	const first = isTypeValue(value) ? writtenAtFirst(value, env) : null
	if (first === null) return null
	const isPlace = first.kind === 'vec' && first.elements.length === 2 && first.elements.every(e => e.kind === 'lit' && typeof e.value === 'number')
	const written = isPlace ? new VecAST([lit(roundedTo(at[0], 1)), lit(roundedTo(at[1], 1))]) : first
	const said = print(infer(written, env) === value ? written : coerce(written, new SymAST(type)))
	const name = freeName(root, type.slice(type.lastIndexOf('.') + 1).replace(/^[A-Z]/, initial => initial.toLowerCase()))
	const added = withLayerAdded(root, name, parse(BASE.has(type) ? print(written) : said))
	const row = `binding:${name}`
	const placed = isPlace ? added : withCardAt(added, env, row, at)
	return isProgram(placed) ? { ast: placed, row } : null
}

/**
 * `root`, with `call`, which comes to something to do, added in front of all that is there and
 * put on the canvas at `at` as a card: an action kept in the program, to be done from there as
 * often as it is wanted, with what it is given written where it can be changed. It is called
 * after `stem`. Null if it does not come to something to do, as what it is given may not fit.
 */
export function withActionAdded(root: Program, env: Env, call: AST, stem: string, at: Vec): { ast: Program; row: string } | null {
	const name = freeName(root, stem)
	const added = withLayerAdded(root, name, call)
	const row = `binding:${name}`
	const placed = withCardAt(added, env, row, [roundedTo(at[0], 1), roundedTo(at[1], 1)])
	if (!isProgram(placed)) return null
	return cardsOf(placed, env).some(card => card.row === row && card.kind === 'action') ? { ast: placed, row } : null
}

/**
 * `root`, with an emitter written as `call` added in front of all that is there and put on the
 * canvas at `at` as a card, called after `stem`: something for what there is to do to go by,
 * which shows each time it fires. Null if `call` comes to no emitter.
 */
export function withEmitterAdded(root: Program, env: Env, call: AST, stem: string, at: Vec): { ast: Program; row: string } | null {
	const name = freeName(root, stem)
	const placed = withCardAt(withLayerAdded(root, name, call), env, `binding:${name}`, [roundedTo(at[0], 1), roundedTo(at[1], 1)])
	if (!isProgram(placed)) return null
	const row = `binding:${name}`
	return cardsOf(placed, env).some(card => card.row === row && (card.kind === 'emitter' || card.kind === 'other')) ? { ast: placed, row } : null
}

/** The types whose values say what they are by how they are written, with nothing said of it. */
const BASE: ReadonlySet<string> = new Set(['number', 'string', 'boolean'])

/**
 * `root`, with what `filter` makes of the rows at `rows` added as a row of its own, which refers
 * to each of them by name: they stay as they are, to go on being changed, and this follows them.
 * It is a card `below` the lowest of those that are cards, if it is something a card can be of.
 * Null if one of them has no name of its own to be referred to by.
 */
export function withCallOver(
	root: Program,
	env: Env,
	filter: Filter,
	rows: readonly string[],
	below: number
): { ast: Program; row: string } | null {
	const names = rows.map(row => (/^binding:[^/]+$/.test(row) ? row.slice('binding:'.length) : null))
	if (names.length === 0 || names.some(name => name === null)) return null
	const call = callOf(filter, names.map(name => new SymAST(name!)), layersEnvOf(root, env))
	const name = nameMadeBy(root, filter)
	const added = withLayerAdded(root, name, call)
	const row = `binding:${name}`
	const from = cardsOf(root, env).filter(card => rows.includes(card.row))
	const at: Vec | null =
		from.length === 0 ? null : [Math.min(...from.map(card => card.at[0])), Math.max(...from.map(card => card.at[1])) + below]
	const placed = at !== null && canBeCard(added, env, row) ? withCardAt(added, env, row, at) : added
	return isProgram(placed) ? { ast: placed, row } : null
}
