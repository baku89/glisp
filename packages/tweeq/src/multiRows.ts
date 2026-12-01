/**
 * Several places in a program that come to the same kind of value, as one thing to
 * edit: what they come to, how that can be one value, and how that value can be pulled
 * out, as a binding that they all refer to. Calls of the same function have such places
 * in each of their arguments, and inputs selected together are such places as they are.
 */

import {
	type AST,
	type Env,
	evaluate,
	enterNode,
	type FnAST,
	freeRefs,
	infer,
	LetAST,
	lit,
	lookupBareName,
	MetaAST,
	pathTarget,
	print,
	readByName,
	mergeBindingIn,
	promoted,
	solve,
	SymAST,
	toAst,
	typeFits,
	UNSET,
	unwrapLazy,
	isPinned,
	withoutParameter,
	withParameter,
	withParameterRenamed,
	named,
	VecAST,
	isCoerce,
	isTypeValue,
	type TypeValue,
} from '@glisp/lang'

import { iconOf, iconOfType } from './icons'
import { reach, withParent } from './rowsClipboard'
import {
	aboutType,
	BODY,
	elementOptionsOf,
	isExpression,
	layersOf,
	layersVectorOf,
	mentionsTypeVar,
	numberOptionsAt,
	nameOfType,
	type NumberOptions,
	parameterAt,
	problemOf,
	referenceAt,
	referenceTargetOf,
	type Slot,
	writtenAsType,
	textOf,
	titleOf,
	viewOf,
	isProgram,
	saidOf,
} from './structure'

/** Where a value is: a slot, or a number in the vector that the slot comes to. */
export interface Place {
	readonly path: string
	readonly element: number | null
}

/** One number that each of the rows has. */
export interface MultiField {
	/** Where it is in each row, in the order of the rows. */
	readonly places: readonly Place[]
	/** Of the numbers in a vector, what this one is called. */
	readonly label: string | null
	/** What it is, as a row of its own would show: a number, mostly. */
	readonly icon: string | null
	/** What it would be called, as a binding. */
	readonly name: string
	readonly options: NumberOptions
	/** What it comes to in each row, in the order of the rows. */
	readonly values: readonly number[]
	/** Whether it is written where it can be replaced, in each row. */
	readonly canExtract: boolean
	/** In how many of the rows it is worked out, rather than written as a number. */
	readonly workedOut: 'none' | 'some' | 'all'
}

/** An argument that the rows have, and the numbers in it. */
export interface MultiArgument {
	readonly label: string
	/** What the argument is, as a row of one of them shows it: a point, an angle, a number. */
	readonly icon: string | null
	readonly fields: readonly MultiField[]
	/** Where the whole of it is in each row, which is what its row stands for, being selected. */
	readonly places: readonly Place[]
	/** What it is, said in a few words, where it has no numbers to show: what it is a call of. */
	readonly summary: string | null
	/** What all of the rows have written for it, if they all have the same, and it can be pulled out. */
	readonly shared: AST | null
	/** What each of the rows has for it, if it is the same kind of thing in all of them and is no number: one field for them all. */
	readonly alike?: MultiAlike
}

/**
 * What several rows each have written out that is one kind of thing: a color, a text, a truth,
 * or one of some choices. A field for them all shows the one they have, or that they differ,
 * and what is chosen in it is what they all have.
 */
export type MultiAlike =
	| { readonly kind: 'color'; readonly values: readonly string[] }
	| { readonly kind: 'string'; readonly values: readonly string[] }
	| { readonly kind: 'boolean'; readonly values: readonly boolean[] }
	| { readonly kind: 'enum'; readonly values: readonly unknown[]; readonly options: readonly unknown[]; readonly icons?: readonly string[] }

/** A function that some of the rows are calls of, as it is shown. */
export interface MultiHead {
	readonly fn: string
	readonly label: string | null
	readonly icon: string | null
}

export interface MultiInspection {
	/** The function they are all calls of, or nothing where they are calls of several. */
	readonly fn: string
	/** What that function is called on screen, or what each of several is, together. */
	readonly label: string | null
	/** What that function says its icon is. */
	readonly icon: string | null
	readonly doc: string | null
	/** Each function among them, once, in the order of the rows. */
	readonly heads: readonly MultiHead[]
	readonly args: readonly MultiArgument[]
}

export const MERGES = ['first', 'last', 'ave', 'min', 'max'] as const
export type Merge = (typeof MERGES)[number]

const round = (n: number): number => Math.round(n * 1000) / 1000

/** What the values come to, as one. Only numbers have more to it than which of them. */
export function merged<T>(values: readonly T[], how: Merge): T
export function merged(values: readonly number[], how: Merge): number {
	if (how === 'first') return values[0]!
	if (how === 'last') return values.at(-1)!
	if (how === 'min') return Math.min(...values)
	if (how === 'max') return Math.max(...values)
	return round(values.reduce((sum, v) => sum + v, 0) / values.length)
}

export const isMixed = (values: readonly unknown[]): boolean =>
	values.some(value => value !== values[0])

const elementExpected = (slot: Slot, element: number) => {
	const shape = slot.expected === null ? null : unwrapLazy(slot.expected).shape
	return shape?.kind === 'tuple' ? (shape.elements[element] ?? null) : null
}

const bare = (ast: AST): AST => (ast.kind === 'meta' ? ast.expr : ast)

/** The slots of a row's arguments, and what it is a call of, if it is a call. */
function argsOf(root: AST, env: Env, path: string) {
	const last = reach(root, env, path)?.chain.at(-1)
	if (last === undefined) return null
	const call = bare(last.ast)
	if (call.kind !== 'call') return null
	const view = viewOf(call, last.env)
	return {
		fn: print(call.head),
		label: view.head?.label ?? null,
		icon: view.head?.icon ?? null,
		doc: view.head?.doc ?? null,
		slots: view.slots.filter(slot => slot.key.startsWith('arg')),
	}
}

const isNumbers = (value: unknown): value is number[] =>
	Array.isArray(value) && value.length > 0 && value.every(v => typeof v === 'number')

/** Whether what is at a slot, or at the number `element` of it, is worked out. */
function isWorkedOut(slot: Slot, element: number | null): boolean {
	const ast = bare(slot.ast)
	const written = element !== null && ast.kind === 'vec' ? ast.elements[element] : undefined
	return isExpression(written ?? ast)
}

const howWorkedOut = (slots: readonly Slot[], element: number | null): MultiField['workedOut'] => {
	const count = slots.filter(slot => isWorkedOut(slot, element)).length
	return count === 0 ? 'none' : count === slots.length ? 'all' : 'some'
}

/** What is said of the argument by any of the rows, the first that says each thing having it. */
const optionsAcross = (options: readonly NumberOptions[]): NumberOptions =>
	options.reduceRight((all, each) => ({ ...all, ...each }), {} as NumberOptions)

/**
 * What all of the rows say alike of what a number can be. Rows that are not the same argument of
 * the same function can each be a number of another kind, as one is a percentage and another is
 * not: the range or the look of one is nothing to the rest, and a field that kept to it would
 * change them by only showing them.
 */
function optionsShared(options: readonly NumberOptions[]): NumberOptions {
	const [first, ...rest] = options
	if (first === undefined) return {}
	return Object.fromEntries(
		Object.entries(first).filter(([key, value]) => rest.every(each => each[key as keyof NumberOptions] === value))
	) as NumberOptions
}

/**
 * The numbers that `slots`, one to each of the rows at `paths`, have as one argument: a number
 * each, or vectors of as many numbers each. Nothing, if they are neither. What is said of it,
 * its limits, icons and what its numbers are called, comes from whichever of the rows says it,
 * the first of them first: a circle's center says it is a point, which a function of its own
 * taking any vector need not.
 */
/** A color as it is written out, which is what a field for several of them can show and set. */
const HEX_COLOR = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i

/** What each kind of thing that rows can be alike as is called, one of them and several. */
const ALIKE_LABELS: Readonly<Record<MultiAlike['kind'], readonly [string, string]>> = {
	color: ['Color', 'Colors'],
	string: ['Text', 'Texts'],
	boolean: ['Value', 'Booleans'],
	enum: ['Value', 'Choices'],
}

/** Whether `ast` is written out, under whatever it is taken as: `"#f00"` of `^color "#f00"`. */
const isWrittenUnderCast = (ast: AST): boolean => {
	const inner = bare(ast)
	return isCoerce(inner) ? isWrittenUnderCast(inner.args[0]!) : inner.kind === 'lit'
}

/** What it is written as, under whatever it is taken as, and what that is wanted as there. */
function underCast(slot: Slot): { readonly ast: AST; readonly expected: TypeValue | null } {
	const inner = bare(slot.ast)
	if (!isCoerce(inner)) return { ast: inner, expected: slot.expected }
	const type = evaluate(inner.args[1]!, slot.env).value
	return underCast({ ...slot, ast: inner.args[0]!, expected: isTypeValue(type) ? type : slot.expected })
}

/**
 * What `values` are alike as, if each is written out and they are one kind of thing that is no
 * number: the first of the rows that says what it can be says so for all of them, as what one of
 * some choices can be is said where it is asked for.
 */
function alikeOf(values: readonly unknown[], slots: readonly Slot[]): MultiAlike | null {
	if (values.length === 0 || !slots.every(slot => isWrittenUnderCast(slot.ast))) return null
	if (values.every(value => typeof value === 'boolean')) return { kind: 'boolean', values: values as boolean[] }
	if (!values.every(value => typeof value === 'string')) return null
	const texts = values as string[]
	const editors = slots.map(slot => {
		const { ast, expected } = underCast(slot)
		return viewOf(ast, slot.env, expected).editor
	})
	const choice = editors.find(editor => editor?.kind === 'enum')
	if (choice?.kind === 'enum' && texts.every(text => choice.options.includes(text))) {
		return { kind: 'enum', values: texts, options: choice.options, ...(choice.icons ? { icons: choice.icons } : {}) }
	}
	const isColor = editors.some(editor => editor?.kind === 'color') || texts.every(text => HEX_COLOR.test(text))
	return { kind: isColor ? 'color' : 'string', values: texts }
}

function argumentOf(paths: readonly string[], slots: readonly Slot[], isExtractableIn: (slot: Slot) => boolean): MultiArgument | null {
	const [slot] = slots
	if (slot === undefined) return null
	const results = slots.map(s => evaluate(s.ast, s.env).value)
	const placesOf = (element: number | null): Place[] =>
		paths.map((path, i) => ({ path: `${path}/${slots[i]!.key}`, element }))
	const icon = slots.map(s => s.icon ?? iconOf(s.ast, s.env, s.expected)).find(each => each != null) ?? null
	const places = placesOf(null)
	const written = slots.map(s => bare(s.ast))
	const isShared = written.every(each => print(each) === print(written[0]!))
	const shared = isShared && slots.every(s => isExtractableIn(s)) ? written[0]! : null
	const whole = { places, shared }

	if (results.every(value => typeof value === 'number')) {
		return {
			...whole,
			summary: null,
			label: titleOf(slot),
			icon,
			fields: [
				{
					places: placesOf(null),
					label: null,
					icon,
					name: slot.label,
					options: optionsAcross(slots.map(numberOptionsAt)),
					values: results as number[],
					canExtract: true,
					workedOut: howWorkedOut(slots, null),
				},
			],
		}
	}
	const length = isNumbers(results[0]) ? results[0].length : 0
	if (length === 0 || !results.every(r => isNumbers(r) && r.length === length)) {
		// What has no numbers to show is a row of its own still, to be selected and pulled out as a whole.
		const summary = !isShared ? 'Mixed' : saidOf(written[0]!, slots[0]!.env)
		const alike = alikeOf(results, slots)
		return { ...whole, summary, label: titleOf(slot), icon, fields: [], ...(alike === null ? {} : { alike }) }
	}
	const areWritten = slots.every(s => bare(s.ast).kind === 'vec')
	return {
		...whole,
		summary: null,
		label: titleOf(slot),
		icon,
		fields: Array.from({ length }, (_, element): MultiField => {
			const titled = slots.map(s => elementTitle(s, element)).find(title => title !== null) ?? null
			const expected = slots.map(s => elementExpected(s, element)).find(type => type !== null) ?? null
			return {
				places: placesOf(element),
				label: titled,
				icon: expected === null ? null : iconOfType(expected, slot.env),
				name: (titled ?? `${slot.label}${element}`).toLowerCase(),
				options: optionsAcross(slots.map(s => elementOptionsOf(s.expected, element))),
				values: (results as number[][]).map(r => r[element]!),
				canExtract: areWritten,
				workedOut: howWorkedOut(slots, element),
			}
		}),
	}
}

/**
 * What the rows at `paths` have in common: each argument, if they are calls of the same, or
 * else the arguments called the same thing, as a polygon and a circle both have a radius. Null
 * if they are not calls, or have nothing in common but what they come to.
 */
export function inspectRows(
	root: AST,
	env: Env,
	paths: readonly string[]
): MultiInspection | null {
	const rows = paths.map(path => argsOf(root, env, path))
	const [first] = rows
	if (!first || rows.some(row => row === null)) return inspectValues(root, env, paths)
	const others = rows as NonNullable<(typeof rows)[number]>[]
	const same = others.every(row => row.fn === first.fn)

	const args = first.slots.flatMap((slot, arg): MultiArgument[] => {
		// Of one function, an argument is the same by where it is, whatever each is called.
		const slots = others.map(row => (same ? row.slots[arg] : row.slots.find(other => titleOf(other) === titleOf(slot))))
		if (slots.some(s => s === undefined)) return []
		const argument = argumentOf(paths, slots as Slot[], slot => isExtractableAt(root, env, slot))
		return argument === null ? [] : [argument]
	})
	const heads: MultiHead[] = [...new Map(others.map(row => [row.fn, { fn: row.fn, label: row.label, icon: row.icon }])).values()]
	if (same) return { fn: first.fn, label: first.label, icon: first.icon, doc: first.doc, heads, args }
	if (args.length === 0) return inspectValues(root, env, paths)
	// Of several functions, there is no one of them to say what they are, only what each is called.
	const labels = [...new Set(heads.map(head => head.label ?? head.fn))]
	return { fn: '', label: labels.join(', '), icon: null, doc: null, heads, args }
}

/**
 * What the rows at `paths` have in common as what they come to, where they are not calls of one
 * thing: numbers, or vectors of as many numbers, however each is written. Null if they are not.
 */
function inspectValues(root: AST, env: Env, paths: readonly string[]): MultiInspection | null {
	const slots = paths.map(path => reach(root, env, path)?.chain.at(-1))
	if (slots.length < 2 || slots.some(slot => slot === undefined)) return null
	const all = slots as Slot[]
	const values = all.map(slot => evaluate(readByName(slot.ast), slot.env).value)
	const placesOf = (element: number | null): Place[] => paths.map(path => ({ path, element }))
	const written = all.every(slot => !isWorkedOut(slot, null))
	// What they are all wanted as, if they are all wanted as one thing, as the corners of a polygon are points.
	const types = all.map(slot => aboutType(slot.expected, slot.env))
	const one = types.every(type => type !== null && type.label === types[0]!.label) ? types[0]! : null
	const named = (fallback: string): { label: string; arg: string } =>
		one === null ? { label: fallback, arg: 'Value' } : { label: one.label.endsWith('s') ? one.label : `${one.label}s`, arg: one.label }
	if (values.every(value => typeof value === 'number')) {
		const field: MultiField = {
			places: placesOf(null),
			label: null,
			icon: iconOf(all[0]!.ast, all[0]!.env, all[0]!.expected),
			name: 'value',
			options: optionsShared(all.map(numberOptionsAt)),
			values: values as number[],
			canExtract: written,
			workedOut: howWorkedOut(all, null),
		}
		const { label, arg } = named('Numbers')
		return { fn: '', label, icon: null, doc: one?.doc ?? null, heads: [], args: [{ label: arg, icon: iconOf(all[0]!.ast, all[0]!.env, all[0]!.expected), fields: [field], places: placesOf(null), summary: null, shared: null }] }
	}
	const alike = alikeOf(values, all)
	if (alike !== null) {
		const { label, arg } = named(ALIKE_LABELS[alike.kind][1])
		return { fn: '', label, icon: null, doc: one?.doc ?? null, heads: [], args: [{ label: arg === 'Value' ? ALIKE_LABELS[alike.kind][0] : arg, icon: iconOf(all[0]!.ast, all[0]!.env, all[0]!.expected), fields: [], places: placesOf(null), summary: null, shared: null, alike }] }
	}
	const length = isNumbers(values[0]) ? values[0].length : 0
	if (length === 0 || !values.every(value => isNumbers(value) && value.length === length)) return null
	const areWritten = all.every(slot => bare(slot.ast).kind === 'vec')
	const fields = Array.from({ length }, (_, element): MultiField => ({
		places: placesOf(element),
		label: null,
		icon: (() => { const expected = elementExpected(all[0]!, element); return expected === null ? null : iconOfType(expected, all[0]!.env) })(),
		name: `value${element}`,
		options: optionsShared(all.map(slot => elementOptionsOf(slot.expected, element))),
		values: (values as number[][]).map(value => value[element]!),
		canExtract: areWritten,
		workedOut: howWorkedOut(all, element),
	}))
	const { label, arg } = named('Vectors')
	return { fn: '', label, icon: null, doc: one?.doc ?? null, heads: [], args: [{ label: arg, icon: iconOf(all[0]!.ast, all[0]!.env, all[0]!.expected), fields, places: placesOf(null), summary: null, shared: null }] }
}

function elementTitle(slot: Slot, element: number): string | null {
	const shape = slot.expected?.shape
	return shape?.kind === 'tuple' ? textOf(shape.elements[element]?.meta?.get('title')) : null
}

const slotAt = (root: AST, env: Env, { path }: Place): Slot | undefined =>
	reach(root, env, path)?.chain.at(-1)

/** What each of the places comes to, if each of them is there. */
export function valuesAt(
	root: AST,
	env: Env,
	places: readonly Place[]
): readonly unknown[] | null {
	const values: unknown[] = []
	for (const place of places) {
		const slot = slotAt(root, env, place)
		if (slot === undefined) return null
		const { value } = evaluate(slot.ast, slot.env)
		values.push(place.element === null ? value : (value as unknown[])[place.element])
	}
	return values
}

/** What a name or a path comes to from `env`, or null if it is neither or comes to nothing. */
function landingOf(ast: AST, env: Env): AST | null {
	const written = bare(ast)
	if (written.kind === 'sym') return lookupBareName(written.name, env)?.ast ?? null
	if (written.kind !== 'path') return null
	const landed = pathTarget(written.segments, env)
	return 'message' in landed ? null : landed.ast
}

/**
 * Whether what is at each of the places is the same thing to each, as what is written can only
 * be moved between them as such: null if any of them is a value, written out or not there.
 */
export function differingExpressionsAt(
	root: AST,
	env: Env,
	places: readonly Place[]
): boolean | null {
	const seen = new Set<AST | string>()
	for (const place of places) {
		const slot = place.element === null ? slotAt(root, env, place) : undefined
		if (slot === undefined || !isExpression(slot.ast)) return null
		seen.add(landingOf(slot.ast, slot.env) ?? print(bare(slot.ast)))
	}
	return seen.size > 1
}

/**
 * Whether anything different is written at the places, whatever it is: a vector written out
 * as well as a name, as anything can trade places with what it fits. Null if one is not there,
 * or is a part of what is written.
 */
export function differingWrittenAt(root: AST, env: Env, places: readonly Place[]): boolean | null {
	const seen = new Set<AST | string>()
	for (const place of places) {
		const slot = place.element === null ? slotAt(root, env, place) : undefined
		if (slot === undefined) return null
		seen.add(landingOf(slot.ast, slot.env) ?? print(bare(slot.ast)))
	}
	return seen.size > 1
}

/**
 * The program with each of the places having what `from` at the same index has, all as they are
 * in `root`, as one change. A name that does not mean the same from there is written so that it
 * does, and if that cannot be, goes around in a circle or does not fit, nothing changes.
 */
export function withReferencesFrom(
	root: AST,
	env: Env,
	places: readonly Place[],
	from: readonly Place[]
): { ast: AST | null; problem: string | null } {
	const gone = { ast: null, problem: 'that is no longer there' }
	const written: AST[] = []
	for (const [i, place] of places.entries()) {
		const slot = slotAt(root, env, place)
		const source = slotAt(root, env, from[i]!)
		if (slot === undefined || source === undefined) return gone
		const landing = landingOf(source.ast, source.env)
		const kind = bare(source.ast).kind
		if (kind !== 'sym' && kind !== 'path') {
			const names = freeRefs(bare(source.ast)).names
			const same = [...names].every(name => lookupBareName(name, slot.env)?.ast === lookupBareName(name, source.env)?.ast)
			if (!same) return { ast: null, problem: `${print(bare(source.ast))} does not mean the same from there` }
			written.push(bare(source.ast))
			continue
		}
		if (landing !== null && landingOf(source.ast, slot.env) === landing) {
			written.push(bare(source.ast))
			continue
		}
		const target = referenceTargetOf(root, env, from[i]!.path)
		const moved = target === null ? null : referenceAt(root, env, place.path, target)
		const reference = moved && slotAt(moved, env, place)
		if (!reference) return { ast: null, problem: `${print(bare(source.ast))} cannot be reached from there` }
		written.push(bare(reference.ast))
	}
	let next = root
	for (const [i, place] of places.entries()) {
		const reached = reach(next, env, place.path)
		const slot = reached?.chain.at(-1)
		if (!reached || !slot) return gone
		const { ast } = slot
		next = withParent(reached.chain, slot.replace(ast.kind === 'meta' ? new MetaAST(ast.metadata, written[i]!) : written[i]!))
	}
	for (const place of places) {
		const slot = slotAt(next, env, place)
		const problem = slot ? problemOf(slot.ast, slot.env, slot.expected, evaluate) : gone.problem
		if (problem !== null) return { ast: null, problem }
	}
	return { ast: next, problem: null }
}

/** The program with each of the places coming to its value in `values`. */
export function withValuesAt(
	root: AST,
	env: Env,
	places: readonly Place[],
	values: readonly unknown[]
): { ast: AST | null; problem: string | null } {
	let next = root
	for (const [i, place] of places.entries()) {
		const slot = slotAt(next, env, place)
		if (slot === undefined) return { ast: null, problem: 'that is no longer there' }
		const { element } = place
		const current = evaluate(slot.ast, slot.env).value
		const wanted =
			element === null || !Array.isArray(current)
				? values[i]
				: current.map((_, j) => (j === element ? values[i] : UNSET))
		const { ast, diagnostics } = solve(next, env, slot.ast, wanted)
		if (ast === null) {
			return { ast: null, problem: diagnostics[0]?.message ?? 'cannot be changed' }
		}
		next = ast
	}
	return { ast: next, problem: null }
}

/** Whether one of the places is, or is inside of, another. */
function overlap(places: readonly Place[]): boolean {
	return places.some((a, i) =>
		places.some(
			(b, j) =>
				i !== j &&
				(b.path.startsWith(`${a.path}/`) ||
					(a.path === b.path && (a.element === b.element || a.element === null)))
		)
	)
}

/** Whether each of the places is written where a name can be put in its place. */
export function canExtractAt(root: AST, env: Env, places: readonly Place[]): boolean {
	if (!isProgram(root) || places.length === 0 || overlap(places)) return false
	return places.every(place => {
		const slot = slotAt(root, env, place)
		if (slot === undefined) return false
		return place.element === null || bare(slot.ast).kind === 'vec'
	})
}

/** Whether `name` means anything already, where any of `envs` can see it. */
function isBound(name: string, envs: readonly Env[]): boolean {
	return envs.some(env => {
		for (let e = env; e !== null; e = e.parent) {
			if (e.bindings?.has(name)) return true
		}
		return false
	})
}

/** What a binding of what is at the places could be called, going by what they are. */
export function nameFor(root: AST, env: Env, places: readonly Place[]): string {
	const names = new Set(
		places.map(place => {
			const slot = slotAt(root, env, place)
			if (slot === undefined) return ''
			return place.element === null
				? slot.label
				: `${slot.label}${place.element}`
		})
	)
	const [name] = names
	return names.size === 1 && name !== undefined && /^[a-zA-Z_]/.test(name)
		? name.toLowerCase()
		: 'value'
}

/**
 * The program with a new binding of `value`, ahead of what the first of the places is
 * in, that each of them refers to. It is called `name`, or something near it if that
 * would mean something else to any of them. Null if they cannot all be replaced.
 */
export function extractedAt(
	root: AST,
	env: Env,
	places: readonly Place[],
	value: number | string | boolean | AST,
	name: string
): { ast: AST; name: string } | null {
	if (!isProgram(root) || !canExtractAt(root, env, places)) return null
	// What is drawn has what it refers to bound ahead of all it draws, where it can see it.
	const layered = layersVectorOf(root)
	// In a vector there is no before or after to what is named: it goes ahead of all of it.
	const bindings = root.kind === 'let' ? root.bindings : []
	const drawnAt = layered === null ? -1 : layered.name === null ? bindings.length : bindings.findIndex(([bound]) => bound === layered.name)
	const at = places.map(({ path }) => {
		const [key] = path.split('/')
		const bound = bindings.findIndex(([name]) => `binding:${name}` === key && name !== layered?.name)
		return bound >= 0 ? bound : layersOf(root).some(name => `binding:${name}` === key) ? drawnAt : -1
	})
	if (at.some(i => i < 0)) return null

	const envs = places.flatMap(place => {
		const slot = slotAt(root, env, place)
		return slot === undefined ? [] : [slot.env]
	})
	let free = name
	for (let n = 2; isBound(free, envs); n++) free = `${name}${n}`
	// With no parameter around it any more, it says for itself what it was to all of them.
	const written = typeof value === 'object' ? value : lit(value)
	const whole = places.flatMap(place => {
		const slot = place.element === null ? slotAt(root, env, place) : undefined
		return slot === undefined ? [] : [slot]
	})
	const typed =
		whole.length === places.length &&
		new Set(whole.map(slot => nameOfType(slot.expected, slot.env))).size === 1
			? writtenAsType(written, whole[0]!.expected, whole[0]!.env)
			: written

	let next: AST = root
	for (const { path, element } of places) {
		const suffix = element === null ? '' : `/${element}`
		const reached = reach(next, env, `${path}${suffix}`)
		const last = reached?.chain.at(-1)
		if (!reached || !last) return null
		next = withParent(reached.chain, last.replace(new SymAST(free)))
	}
	if (next.kind === 'vec') return { ast: new VecAST([named(free, typed), ...next.elements]), name: free }
	if (next.kind !== 'let') return null
	const first = Math.min(...at)
	const placed = [
		...next.bindings.slice(0, first),
		[free, typed] as const,
		...next.bindings.slice(first),
	]
	return { ast: new LetAST(placed, next.body), name: free }
}

/**
 * Whether what is at `slot` can be given a name of its own at the top of `root`: anything written
 * or worked out there, unless it is only a name already, is locked, or goes by where it is, as a
 * relative path does, or a name that means something else, or nothing, from the top.
 */
export function isExtractableAt(root: AST, env: Env, slot: Slot): boolean {
	const it = bare(slot.ast)
	if (it.kind === 'sym' || it.kind === 'path' || isPinned(slot.ast)) return false
	const { names, paths } = freeRefs(it)
	if ([...paths].length > 0) return false
	const top = enterNode(root, env)
	return [...names].every(name => lookupBareName(name, slot.env)?.ast === lookupBareName(name, top)?.ast)
}

/**
 * `root` with what is at `path` given a name of its own in the program, which is what is there
 * from then on. Null if it has one already, or cannot be moved from where it is.
 */
export function extractedValueAt(root: AST, env: Env, path: string): { ast: AST; name: string } | null {
	if (!path.includes('/')) return null
	const place: Place = { path, element: null }
	const slot = slotAt(root, env, place)
	if (slot === undefined || !isExtractableAt(root, env, slot)) return null
	return extractedAt(root, env, [place], bare(slot.ast), nameFor(root, env, [place]))
}

/** The one thing written at all of the places, if they all have the same, and it can be given a name. */
export function sharedWrittenAt(root: AST, env: Env, places: readonly Place[]): AST | null {
	if (places.length === 0 || places.some(({ element }) => element !== null)) return null
	const slots = places.map(place => slotAt(root, env, place))
	const [first] = slots
	if (first === undefined || slots.some(slot => slot === undefined || !isExtractableAt(root, env, slot))) return null
	const written = bare(first.ast)
	return slots.every(slot => print(bare(slot!.ast)) === print(written)) ? written : null
}

/** Why `value` cannot be what is at the places, if there is a reason. */
export function misfitAt(
	root: AST,
	env: Env,
	places: readonly Place[],
	value: number | string | boolean
): string | null {
	for (const place of places) {
		const slot = slotAt(root, env, place)
		const expected =
			place.element === null ? slot?.expected : (slot && elementExpected(slot, place.element))
		if (slot === undefined || expected === null || expected === undefined) continue
		const type = infer(lit(value), slot.env)
		if (type !== null && !mentionsTypeVar(expected) && !typeFits(type, expected)) {
			return `${print(lit(value))} does not fit ${expected.typeName}`
		}
	}
	return null
}

/** The names of the bindings at `places`, and the path of the block they are all in, if they are that. */
export function bindingsAt(places: readonly Place[]): { readonly block: string; readonly names: readonly string[] } | null {
	const split = places.map(({ path, element }) => (element === null ? /^(?:(.*)\/)?binding:([^/]+)$/.exec(path) : null))
	if (split.length < 2 || split.some(found => found === null)) return null
	const block = split[0]![1] ?? ''
	if (split.some(found => (found![1] ?? '') !== block)) return null
	const names = split.map(found => found![2]!)
	return new Set(names).size === names.length ? { block, names } : null
}

/**
 * `root`, with the bindings `names` of the block at `block` made one: the one at `keep`, where it
 * is, as `value` if that is given, and what referred to any of the others referring to it. A name
 * that would come to mean something else where it is referred to stops it, and says why.
 */
export function withBindingsMerged(
	root: AST,
	env: Env,
	block: string,
	names: readonly string[],
	keep: number,
	value?: AST
): { ast: AST | null; problem: string | null } {
	const blockAt = (ast: AST): LetAST | null => {
		const found = block === '' ? ast : reach(ast, env, block)?.chain.at(-1)?.ast
		const bare = found?.kind === 'meta' ? found.expr : found
		return bare instanceof LetAST ? bare : null
	}
	const withBlock = (ast: AST, next: LetAST): AST | null => {
		if (block === '') return next
		const reached = reach(ast, env, block)
		const last = reached?.chain.at(-1)
		return reached && last ? withParent(reached.chain, last.replace(last.ast.kind === 'meta' ? new MetaAST(last.ast.metadata, next) : next)) : null
	}
	const kept = names[keep]!
	let next: AST | null = root
	for (const other of names.filter((_, i) => i !== keep)) {
		const into = blockAt(next!)
		const joined: AST | null = into === null ? null : mergeBindingIn(next!, into, other, kept)
		if (!joined) return { ast: null, problem: `${other} cannot be ${kept} everywhere it is referred to` }
		next = joined
	}
	if (value !== undefined) {
		const into = blockAt(next!)!
		next = withBlock(next!, new LetAST(into.bindings.map(([name, was]) => [name, name === kept ? value : was] as const), into.body))
		if (next === null) return { ast: null, problem: 'they are not where they were' }
	}
	return { ast: next, problem: null }
}

/** The function that the row at `path` is, or is a call to by name, with the names on the way to it. */
function functionAt(root: AST, env: Env, path: string): FnAST | null {
	const slot = slotAt(root, env, { path, element: null })
	if (slot === undefined) return null
	const node = bare(slot.ast)
	if (node.kind === 'fn') return node
	if (node.kind !== 'call') return null
	const head = bare(node.head)
	const target = head.kind === 'sym' ? lookupBareName(head.name, enterNode(node, slot.env)) : null
	const fn = target === null ? null : bare(target.ast)
	return fn?.kind === 'fn' ? fn : null
}

/** A name near `stem` that `made` can use, with what it makes of it. */
function firstNamed<T>(stem: string, made: (name: string) => T | null): { ast: T; name: string } | null {
	for (let n = 1; n <= 32; n++) {
		const name = n === 1 ? stem : `${stem}${n}`
		const ast = made(name)
		if (ast !== null) return { ast, name }
	}
	return null
}

/**
 * `root` with what is written at `path`, somewhere in the body of a function, promoted to a
 * parameter of it: the body refers to the parameter there, and each call gives what was written.
 * It is called what the row is. Null if it is not in a body, or cannot be given from outside:
 * see `promoted` in `@glisp/lang`.
 */
export function promotedAt(root: AST, env: Env, path: string): { ast: AST; name: string } | null {
	const keys = path.split('/')
	const at = keys.lastIndexOf(BODY)
	if (at <= 0 || at === keys.length - 1) return null
	const fn = functionAt(root, env, keys.slice(0, at).join('/'))
	const slot = slotAt(root, env, { path, element: null })
	if (fn === null || slot === undefined) return null
	// What its place wants is what it is, where that has a name: a size, rather than two numbers.
	const expected = slot.expected === null ? undefined : toAst(slot.expected, slot.env)
	return firstNamed(nameFor(root, env, [{ path, element: null }]), name => promoted(root, env, fn, slot.ast, name, expected))
}

/** `root` with one more parameter for the function at `path`, a number that each call gives as 0. */
export function parameterAddedAt(root: AST, env: Env, path: string): { ast: AST; name: string } | null {
	const slot = slotAt(root, env, { path, element: null })
	const fn = slot === undefined ? null : bare(slot.ast)
	if (fn?.kind !== 'fn' || fn.body === null) return null
	return firstNamed('value', name => withParameter(root, env, fn, name, new SymAST('number'), lit(0)))
}

/** The function and which of its parameters the row at `path` is, if it is one. */
function parameterOf(root: AST, env: Env, path: string): { fn: FnAST; index: number } | null {
	const keys = path.split('/')
	const index = parameterAt(keys.at(-1) ?? '')
	if (index === null || keys.length < 2) return null
	const slot = slotAt(root, env, { path: keys.slice(0, -1).join('/'), element: null })
	const fn = slot === undefined ? null : bare(slot.ast)
	return fn?.kind === 'fn' ? { fn, index } : null
}

/** `root` without the parameter that the row at `path` is, which no call gives any more. Null if the body refers to it. */
export function parameterRemovedAt(root: AST, env: Env, path: string): AST | null {
	const found = parameterOf(root, env, path)
	return found === null ? null : withoutParameter(root, env, found.fn, found.index)
}

/** `root` with the parameter that the row at `path` is called `name`, in the body and in each call. Null if it is not one, or cannot be called that. */
export function parameterRenamedAt(root: AST, env: Env, path: string, name: string): AST | null {
	const found = parameterOf(root, env, path)
	return found === null ? null : withParameterRenamed(root, env, found.fn, found.index, name)
}
